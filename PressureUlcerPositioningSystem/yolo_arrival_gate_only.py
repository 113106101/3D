# yolo_arrival_gate_only.py
# Gate：偵測「床內=1、外環>=1」→ 記錄到 /gate-events（欄位化），並觸發模型（subprocess）
# 依賴：pip install ultralytics opencv-python opencv-contrib-python numpy pyrealsense2 requests pyttsx3 pillow

import os
import sys
import json
import time
import tempfile
import collections
import subprocess
import shlex
import threading
from datetime import datetime
from typing import Dict, Tuple, Optional, Deque, List

import numpy as np
import cv2
import requests
import math

#  環境/常數
API_BASE_URL = os.getenv('API_BASE_URL', 'http://127.0.0.1:8000').rstrip('/')
API_KEY = os.getenv('API_KEY', '可自行設定一組API_KEY以加強安全性')  # 可自行設定一組API_KEY以加強安全性
API_TIMEOUT = float(os.getenv('API_TIMEOUT', '5'))

BED_ROI_CONFIG = os.getenv('BED_ROI_CONFIG', 'bed_roi.json')
YOLO_WEIGHTS = os.getenv('YOLO_WEIGHTS', 'yolov8n.pt')
YOLO_PERSON_CONF = float(os.getenv('YOLO_PERSON_CONF', '0.40'))

ARRIVAL_STREAK_FRAMES = int(os.getenv('ARRIVAL_STREAK_FRAMES', '8'))  # 連續命中幀數
BED_PATIENT_REQUIRED = 1
NURSE_RING_REQUIRED = 1

# ROI 額外擴張
BED_EXTRA_PAD_PCT_X = float(os.getenv('BED_EXTRA_PAD_PCT_X', '0.02'))
BED_EXTRA_PAD_PCT_Y = float(os.getenv('BED_EXTRA_PAD_PCT_Y', '0.02'))
RING_PAD_PCT_X = float(os.getenv('RING_PAD_PCT_X', '0.15'))
RING_PAD_PCT_Y = float(os.getenv('RING_PAD_PCT_Y', '0.15'))

# 開場倒數逾時（秒）
START_TIMEOUT_SECONDS = float(os.getenv('START_TIMEOUT_SECONDS', '20'))

# UI
RING_UI_UP_FRAMES   = int(os.getenv('RING_UI_UP_FRAMES', '3'))
RING_UI_DOWN_FRAMES = int(os.getenv('RING_UI_DOWN_FRAMES', '5'))
BED_UI_UP_FRAMES    = int(os.getenv('BED_UI_UP_FRAMES', '2'))
BED_UI_DOWN_FRAMES  = int(os.getenv('BED_UI_DOWN_FRAMES', '3'))

# 早退條件
EARLY_NO_PATIENT_FRAMES = int(os.getenv('EARLY_NO_PATIENT_FRAMES', '6'))

# 模型腳本命令
DEFAULT_MODEL_PY = os.path.join(os.path.dirname(__file__), 'realtime_9_API.py')
_env_cmd = os.getenv('TRIGGER_SUBPROCESS_CMD', '')
TRIGGER_CMD_LIST: List[str] = shlex.split(_env_cmd) if _env_cmd.strip() else [sys.executable, DEFAULT_MODEL_PY]

# 視窗名稱 + Gate 快照存放路徑
UI_TITLE = os.getenv('UI_TITLE', 'CareVision')
SNAPSHOT_PATH = os.path.join(tempfile.gettempdir(), 'carevision_gate_snapshot.jpg')
GATE_WIN = f'{UI_TITLE} - Gate'


UI_FULLSCREEN = os.getenv('UI_FULLSCREEN', '1') not in ('0','false','False')
UI_FONT_TTF = os.getenv('UI_FONT_TTF', '').strip()   

def get_screen_size():
    try:
        import tkinter as tk
        root = tk.Tk(); root.withdraw()
        return root.winfo_screenwidth(), root.winfo_screenheight()
    except Exception:
        return 1920, 1080

def scale_to_screen(w, h, frac=0.92):
    sw, sh = get_screen_size()
    k = min((sw*frac)/w, (sh*frac)/h)
    return max(400, int(w*k)), max(300, int(h*k))

def setup_window(win_name, target_w, target_h, fullscreen=False, topmost=True):
    try:
        cv2.namedWindow(win_name, cv2.WINDOW_NORMAL | cv2.WINDOW_GUI_EXPANDED)
    except Exception:
        cv2.namedWindow(win_name, cv2.WINDOW_NORMAL)
    try:
        if fullscreen:
            cv2.setWindowProperty(win_name, cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_FULLSCREEN)
        else:
            cv2.resizeWindow(win_name, target_w, target_h)
            cv2.setWindowProperty(win_name, cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_NORMAL)
        if topmost:
            cv2.setWindowProperty(win_name, cv2.WND_PROP_TOPMOST, 1)
    except Exception:
        pass
    try: cv2.moveWindow(win_name, 20, 20)
    except Exception: pass

def toggle_fullscreen(win_name):
    try:
        cur = cv2.getWindowProperty(win_name, cv2.WND_PROP_FULLSCREEN)
        cv2.setWindowProperty(win_name, cv2.WND_PROP_FULLSCREEN,
                              cv2.WINDOW_NORMAL if cur == cv2.WINDOW_FULLSCREEN else cv2.WINDOW_FULLSCREEN)
    except Exception:
        pass

# Unicode 文字渲染
class TextRenderer:
    def __init__(self, ttf_path: str = ''):
        self.ttf = ttf_path if (ttf_path and os.path.exists(ttf_path)) else ''
        self.ft = None
        self.use_pil = False
        
        if self.ttf:
            try:
                self.ft = cv2.freetype.createFreeType2()
                self.ft.loadFontData(self.ttf, 0)
            except Exception:
                self.ft = None
        
        if (self.ft is None) and self.ttf:
            try:
                from PIL import Image, ImageDraw, ImageFont
                self.use_pil = True
                self.PIL_Image = Image
                self.PIL_Draw = ImageDraw
                self.PIL_Font = ImageFont.truetype(self.ttf, 20)
            except Exception:
                self.use_pil = False

    def put(self, img, text, org, size=20, color=(255,255,255), thickness=2):
        if not text:
            return img
        
        if self.ft is not None:
            try:
                self.ft.setSplitNumber(0)
                self.ft.putText(img, text, org, size, color, thickness, cv2.LINE_AA, True)
                return img
            except Exception:
                pass
        
        if self.use_pil:
            try:
                font = self.PIL_Font.font_variant(size=size)
            except Exception:
                font = self.PIL_Font
            im = self.PIL_Image.fromarray(img)
            dr = self.PIL_Draw.Draw(im)
            dr.text(org, text, font=font, fill=color)
            return np.array(im)
        
        safe = ''.join(ch if ord(ch) < 128 else ' ' for ch in text)
        cv2.putText(img, safe, org, cv2.FONT_HERSHEY_SIMPLEX, 0.7, color, thickness, cv2.LINE_AA)
        return img

TXT = TextRenderer(UI_FONT_TTF)

def put_text_shadow(img, text, org, size=22, color=(255,255,255), shadow=(0,0,0)):
    x, y = org
    for dx, dy in ((1,1),(2,2),(1,2),(2,1)):
        img = TXT.put(img, text, (x+dx, y+dy), size=size, color=shadow, thickness=2)
    img = TXT.put(img, text, org, size=size, color=color, thickness=2)
    return img

def webframe_wrap_with_footer(content_bgr, page_bg=(245,248,250), max_frac=0.92, pad=18, footer_h=54, footer_gap=16):
 
    sw, sh = get_screen_size()
    page = np.full((sh, sw, 3), page_bg, dtype=np.uint8)

    ch, cw = content_bgr.shape[:2]

    # 內容縮放比：同時考慮螢幕寬度限制、以及「底部需要 footer 空間」
    usable_h = max(200, sh * max_frac - (footer_h + footer_gap + pad*2))
    k = min((sw*max_frac)/cw, usable_h/ch)
    k = max(0.1, min(1.5, k))  # 安全界線

    tw, th = int(cw*k), int(ch*k)
    content_rs = cv2.resize(content_bgr, (tw, th), interpolation=cv2.INTER_AREA)

    card_w, card_h = tw + pad*2, th + pad*2
    x0 = (sw - card_w)//2

    # 垂直置中但要預留 footer
    total_need_h = card_h + footer_gap + footer_h
    if total_need_h <= sh:
        y0 = (sh - total_need_h)//2
    else:
        y0 = 8  
    x1, y1 = x0 + card_w, y0 + card_h

    # 陰影
    shadow = page.copy()
    cv2.rectangle(shadow, (x0+6, y0+10), (x1+10, y1+14), (170,170,170), -1, cv2.LINE_AA)
    page = cv2.addWeighted(shadow, 0.25, page, 0.75, 0)
    # 本體
    cv2.rectangle(page, (x0, y0), (x1, y1), (255,255,255), -1, cv2.LINE_AA)
    # 內容
    page[y0+pad:y0+pad+th, x0+pad:x0+pad+tw] = content_rs

    return page, (x0+pad, y0+pad, tw, th), (y0 + card_h + footer_gap, footer_h)

def draw_footer_row(page, card_rect, footer_rect, labels: List[Tuple[str, Tuple[int,int,int]]]):

    x, y, tw, th = card_rect
    top, bar_h = footer_rect
    left = x
    right = x + tw

    # 半透明底
    overlay = page.copy()
    cv2.rectangle(overlay, (left, top), (right, top+bar_h), (30, 30, 36), -1, cv2.LINE_AA)
    page[:] = cv2.addWeighted(overlay, 0.78, page, 0.22, 0)

    # 字體大小（依卡片寬度）
    font_size = int(max(18, min(28, tw / 24)))
    cur_x = left + 14
    for t, color in labels:
        page = TXT.put(page, t, (cur_x, top + int(bar_h*0.68)), size=font_size, color=color)
        # 估計字寬：字數 * 0.55 * 字高，並留間距
        approx_w = int(len(t) * font_size * 0.55)
        cur_x += approx_w + int(font_size * 1.6)
    return page

def iso_now() -> str:
    return datetime.now().astimezone().isoformat(timespec='seconds')

def api_headers() -> Dict[str, str]:
    h = {'Content-Type': 'application/json'}
    if API_KEY: h['x-api-key'] = API_KEY
    return h

def estimate_speech_secs(text: str) -> float:
    return min(8.0, max(2.0, len(text) / 6.5 + 1.2))

#  Gate -> API（欄位化）
def post_gate_event(event: str, **kwargs) -> None:
    url = f"{API_BASE_URL}/gate-events"
    payload = {'event': event, 'timestamp_iso': iso_now()}
    payload.update(**kwargs)
    try:
        r = requests.post(url, headers=api_headers(), json=payload, timeout=API_TIMEOUT)
        if r.status_code >= 300:
            print(f"[WARN] POST {url} status={r.status_code} resp={r.text[:200]}")
    except Exception as e:
        print("[WARN] gate-events post failed:", e)

# 語音
try:
    import pyttsx3, queue
    class Speech:
        def __init__(self):
            self.enabled = True
            self.q = queue.Queue(maxsize=1)
            self._stop = False
            self._busy = threading.Event()
            self._t = threading.Thread(target=self._worker, daemon=True)
            self._t.start()
        def _init_engine(self):
            eng = pyttsx3.init()
            eng.setProperty('rate', 165)
            eng.setProperty('volume', 1.0)
            return eng
        def _worker(self):
            engine = None
            while not self._stop:
                text = self.q.get()
                if text is None: break
                try:
                    if engine is None: engine = self._init_engine()
                    self._busy.set(); engine.say(text); engine.runAndWait()
                except Exception:
                    try:
                        if engine: engine.stop()
                    except Exception: pass
                    engine = None
                finally:
                    self._busy.clear()
                    try: self.q.task_done()
                    except Exception: pass
            try:
                if engine: engine.stop()
            except Exception: pass
        def say(self, text: str):
            if not self.enabled or not text: return
            if self.q.full():
                try: self.q.get_nowait(); self.q.task_done()
                except Exception: pass
            try: self.q.put_nowait(text)
            except Exception: pass
        def wait_done(self, timeout: Optional[float] = None) -> bool:
            start = time.time()
            while True:
                idle = self.q.empty() and (not self._busy.is_set())
                if idle: return True
                if timeout is not None and (time.time() - start) >= timeout: return False
                time.sleep(0.05)
        def stop(self):
            self._stop = True
            try: self.q.put_nowait(None)
            except Exception: pass
    speech = Speech()
except Exception:
    class _Dummy:
        enabled=False
        def say(self,*a,**k): pass
        def wait_done(self,*a,**k): return True
        def stop(self): pass
    speech = _Dummy()

SPEECH_LINES = {
    'opening': '壓瘡擺位辨識系統即將啟動。請護理人員至床邊，家屬請先離開偵測範圍',
    'arrival': '到場條件成立，系統即將啟動分析。',
    'timeout_no_nurse': '時間內未偵測到護理人員，流程結束。',
    'timeout_no_patient': '時間內未偵測到床上患者，流程結束。',
    'timeout_none': '時間內未偵測到患者與護理人員，流程結束。',
    'early_no_patient': '偵測到護理人員已到位，但床位上未見患者，流程結束。',
}

#ROI / 幾何
def clamp01(x: float) -> float:
    return max(0.0, min(1.0, float(x)))

def expand_norm_roi(norm_roi, pad_x, pad_y):
    x1,y1,x2,y2 = norm_roi
    return (clamp01(x1 - pad_x), clamp01(y1 - pad_y),
            clamp01(x2 + pad_x), clamp01(y2 + pad_y))

def denorm_roi(roi_norm, w, h) -> Tuple[int,int,int,int]:
    x1 = int(clamp01(roi_norm[0]) * w)
    y1 = int(clamp01(roi_norm[1]) * h)
    x2 = int(clamp01(roi_norm[2]) * w)
    y2 = int(clamp01(roi_norm[3]) * h)
    if x2 <= x1: x2 = min(w-1, x1+1)
    if y2 <= y1: y2 = min(h-1, y1+1)
    return x1,y1,x2,y2

def make_ring_from_bed(bed_norm_for_ring, pad_x, pad_y):
    bx1,by1,bx2,by2 = bed_norm_for_ring
    return (clamp01(bx1 - pad_x), clamp01(by1 - pad_y),
            clamp01(bx2 + pad_x), clamp01(by2 + pad_y))

def load_bed_roi() -> Tuple[float,float,float,float]:
    if not os.path.exists(BED_ROI_CONFIG):
        raise FileNotFoundError(f'找不到 {BED_ROI_CONFIG}，請先執行 bed_roi_calibrate.py 進行人工標定')
    with open(BED_ROI_CONFIG, 'r', encoding='utf-8') as f:
        o = json.load(f)
    r = o.get('bed_roi_norm')
    if not r or len(r) != 4:
        raise ValueError(f'{BED_ROI_CONFIG} 格式不對，應有 "bed_roi_norm": [x1,y1,x2,y2]')
    return tuple(map(float, r))

# UI 
def hysteresis_update(state: bool, score: int, raw_present: bool, up_frames: int, down_frames: int):
    if raw_present:
        score = min(up_frames, score + 1)
    else:
        score = max(-down_frames, score - 1)
    if not state and score >= up_frames:
        state = True
    elif state and score <= -down_frames:
        state = False
    return state, score

# YOLO 工具
def people_centers_from_yolo(yolo_model, bgr, conf=0.4):
    res = yolo_model.predict(bgr, imgsz=640, conf=conf, classes=[0], verbose=False)[0]
    centers = []
    if res.boxes is not None and res.boxes.xyxy is not None:
        xyxy = res.boxes.xyxy.cpu().numpy()
        confs = res.boxes.conf.cpu().numpy()
        for (x1,y1,x2,y2),cf in zip(xyxy,confs):
            cx = (x1+x2)/2.0; cy=(y1+y2)/2.0
            centers.append(((cx,cy), cf, (x1,y1,x2,y2)))
    return centers

def count_bed_and_ring(centers, bed_px, ring_px):
    def in_rect(pt, rect):
        (x,y) = pt; (x1,y1,x2,y2) = rect
        return (x1 <= x <= x2) and (y1 <= y <= y2)
    bed_cnt = 0; ring_cnt = 0
    for (cx,cy),_,_ in centers:
        if in_rect((cx,cy), bed_px): bed_cnt += 1
        elif in_rect((cx,cy), ring_px): ring_cnt += 1
    bed_cnt = 1 if bed_cnt >= 1 else 0
    return bed_cnt, ring_cnt

# 主程式
def main():
    # 讀 ROI
    bed_roi_norm = load_bed_roi()
    bed_norm_expanded = expand_norm_roi(bed_roi_norm, BED_EXTRA_PAD_PCT_X, BED_EXTRA_PAD_PCT_Y)
    outer_norm = make_ring_from_bed(bed_norm_expanded, RING_PAD_PCT_X, RING_PAD_PCT_Y)
    print('[INIT] 讀到床位 ROI (norm)=', bed_roi_norm, '| 擴張後=', bed_norm_expanded)

    # YOLO
    from ultralytics import YOLO
    yolo_person = YOLO(YOLO_WEIGHTS)
    print('[INIT] YOLO ready =>', YOLO_WEIGHTS)

    # RealSense（彩色）
    import pyrealsense2 as rs
    pipeline = rs.pipeline()
    config = rs.config()
    config.enable_stream(rs.stream.color, 848, 480, rs.format.bgr8, 30)
    profile = pipeline.start(config)
    print('[INIT] RealSense color stream started')

    # 相機資訊
    try:
        dev = profile.get_device()
        camera_name = dev.get_info(rs.camera_info.name)
        camera_serial = dev.get_info(rs.camera_info.serial_number)
    except Exception:
        camera_name, camera_serial = 'Unknown RealSense', None

    # 視窗
    first_show = True
    try:
        cv2.namedWindow(GATE_WIN, cv2.WINDOW_NORMAL)
        cv2.moveWindow(GATE_WIN, 20, 20)
    except Exception:
        pass

    # 開場
    speech.say(SPEECH_LINES['opening'])
    post_gate_event('gate_opening',
                    camera_name=camera_name, camera_serial=camera_serial,
                    bed_roi_norm=bed_roi_norm,
                    bed_roi_norm_expanded=bed_norm_expanded,
                    ring_from_bed_pad=[RING_PAD_PCT_X, RING_PAD_PCT_Y],
                    trigger_mode='subprocess',
                    trigger_cmd=' '.join(TRIGGER_CMD_LIST))
    speech.wait_done(timeout=estimate_speech_secs(SPEECH_LINES['opening']))

    hits: Deque[int] = collections.deque(maxlen=ARRIVAL_STREAK_FRAMES)
    start_ts = time.time()

    bed_seen_once = False
    nurse_seen_once = False

    ring_ui_state, ring_ui_score = False, 0
    bed_ui_state,  bed_ui_score  = False, 0

    early_no_patient_streak = 0

    try:
        while True:
            frames = pipeline.wait_for_frames()
            color_frame = frames.get_color_frame()
            if not color_frame:
                continue

            bgr = np.asanyarray(color_frame.get_data())
            h, w = bgr.shape[:2]

            bx1,by1,bx2,by2 = denorm_roi(bed_norm_expanded, w, h)
            ox1,oy1,ox2,oy2 = denorm_roi(outer_norm, w, h)

            centers = people_centers_from_yolo(yolo_person, bgr, conf=YOLO_PERSON_CONF)
            bed_cnt, ring_cnt = count_bed_and_ring(centers, (bx1,by1,bx2,by2), (ox1,oy1,ox2,oy2))

            nurse_present = 1 if (ring_cnt >= NURSE_RING_REQUIRED) else 0
            bed_present   = 1 if (bed_cnt == BED_PATIENT_REQUIRED) else 0

            if bed_present: bed_seen_once = True
            if nurse_present: nurse_seen_once = True

            hit = int(bed_present and nurse_present)
            hits.append(hit)

            # 早退
            if nurse_present == 1 and bed_present == 0:
                early_no_patient_streak += 1
            else:
                early_no_patient_streak = 0

            if EARLY_NO_PATIENT_FRAMES > 0 and early_no_patient_streak >= EARLY_NO_PATIENT_FRAMES:
                speech.say(SPEECH_LINES['early_no_patient'])
                elapsed = time.time() - start_ts
                post_gate_event(
                    'timeout_no_patient',
                    camera_name=camera_name, camera_serial=camera_serial,
                    elapsed=float(elapsed),
                    bed_count=0, ring_count=1,
                    bed_present=0, nurse_present=1,
                    streak_need=ARRIVAL_STREAK_FRAMES,
                    reason='no_pation',
                    info={
                        "early_abort": True,
                        "early_no_patient_frames": int(early_no_patient_streak),
                        "hits_sum": int(sum(hits)), "hits_len": int(len(hits))
                    }
                )
                speech.wait_done(timeout=estimate_speech_secs(SPEECH_LINES['early_no_patient']))
                break

        
            ring_ui_state, ring_ui_score = hysteresis_update(
                ring_ui_state, ring_ui_score, bool(nurse_present),
                RING_UI_UP_FRAMES, RING_UI_DOWN_FRAMES
            )
            bed_ui_state, bed_ui_score = hysteresis_update(
                bed_ui_state, bed_ui_score, bool(bed_present),
                BED_UI_UP_FRAMES, BED_UI_DOWN_FRAMES
            )
            ring_ui_disp = 1 if ring_ui_state else 0
            bed_ui_disp  = 1 if bed_ui_state else 0

            # 視覺化
            vis = bgr.copy()
            # 外環與床位框
            cv2.rectangle(vis,(ox1,oy1),(ox2,oy2),(0,160,255),1)      # 橘色系
            cv2.rectangle(vis,(bx1,by1),(bx2,by2),(0,220,255),2)      # 亮黃
            # 人員框
            for (_, _), _, (x1,y1,x2,y2) in centers:
                cv2.rectangle(vis,(int(x1),int(y1)),(int(x2),int(y2)),(200,200,200),1)

            # 導覽列（半透明）
            bar_h = 44
            overlay = vis.copy()
            cv2.rectangle(overlay, (0,0), (vis.shape[1], bar_h), (22,22,26), -1)
            cv2.addWeighted(overlay, 0.55, vis, 0.45, 0, vis)
            put_text_shadow(vis, f'{UI_TITLE}  |  Gate', (12, 30), size=22, color=(255,255,255))

            # 右上角圓環倒數
            elapsed = time.time() - start_ts
            remain  = max(0.0, START_TIMEOUT_SECONDS - elapsed)
            cx, cy, R = vis.shape[1]-70, 70, 34
            cv2.circle(vis, (cx,cy), R, (90,90,95), 6, cv2.LINE_AA)
            ratio = 0.0 if START_TIMEOUT_SECONDS <= 0 else max(0.0, min(1.0, remain/START_TIMEOUT_SECONDS))
            angle = int(360 * ratio)
            cv2.ellipse(vis, (cx,cy), (R,R), -90, 0, angle, (0,200,255), 8, cv2.LINE_AA)
            put_text_shadow(vis, str(int(math.ceil(max(0.0, remain)))), (cx-12, cy+8), size=22, color=(255,255,255))

            # 包成「網頁卡片」，自動預留 footer 空間
            page, rect, footer_rect = webframe_wrap_with_footer(
                vis, page_bg=(245,248,250), max_frac=0.92, pad=18, footer_h=54, footer_gap=16
            )

            # 底部資訊列（顏色依你的規則）
            lab_bed   = '床位' if (TXT.ft or TXT.use_pil) else 'BED'
            lab_ring  = '護理師(床外)' if (TXT.ft or TXT.use_pil) else 'NURSE(OUTER)'
            lab_need  = '需' if (TXT.ft or TXT.use_pil) else 'need'
            labels = [
                (f'{lab_bed} {bed_ui_disp}',  (0,220,255)),  # 亮黃（與床框一致）
                (f'{lab_ring} {ring_ui_disp}',(0,165,255)),  # 橘色
                (f'Streak {sum(hits)}/{len(hits)}  {lab_need} {ARRIVAL_STREAK_FRAMES}', (255,255,255))
            ]
            page = draw_footer_row(page, rect, footer_rect, labels)

            #  到場成立（連續命中）觸發 
            if len(hits) == ARRIVAL_STREAK_FRAMES and sum(hits) == ARRIVAL_STREAK_FRAMES:
                print('[ARRIVAL] 成立（床內=1、外環>=1 且連續命中）')
                speech.say(SPEECH_LINES['arrival'])

                post_gate_event('arrival_confirmed',
                                camera_name=camera_name, camera_serial=camera_serial,
                                bed_count=1, ring_count=1,
                                bed_present=1, nurse_present=1,
                                streak=int(sum(hits)), streak_need=ARRIVAL_STREAK_FRAMES)

                try: cv2.imwrite(SNAPSHOT_PATH, vis)
                except Exception as e: print('[WARN] snapshot save failed:', e)

                try: pipeline.stop()
                except Exception: pass
                del pipeline
                time.sleep(0.4)

                speech.enabled = False

                cmd = TRIGGER_CMD_LIST + ['--gate_snapshot', SNAPSHOT_PATH, '--ui_title', UI_TITLE]
                post_gate_event('trigger_start',
                                camera_name=camera_name, camera_serial=camera_serial,
                                trigger_mode='subprocess',
                                trigger_cmd=' '.join(cmd),
                                gate_snapshot=SNAPSHOT_PATH)
                print('[TRIGGER] Popen:', cmd)
                try:
                    proc = subprocess.Popen(cmd, shell=False)
                except Exception as e:
                    print('[TRIGGER] launch failed:', e)
                    post_gate_event('trigger_done',
                                    camera_name=camera_name, camera_serial=camera_serial,
                                    trigger_mode='subprocess',
                                    trigger_cmd=' '.join(cmd),
                                    return_code=-1)
                    return

                while proc.poll() is None:
                    cv2.imshow(GATE_WIN, page)
                    if (cv2.waitKey(100) & 0xff) in (27, ord('q'), ord('Q')):
                        pass

                rc = proc.poll()
                post_gate_event('trigger_done',
                                camera_name=camera_name, camera_serial=camera_serial,
                                trigger_mode='subprocess',
                                trigger_cmd=' '.join(cmd),
                                return_code=rc)
                return

            # 倒數逾時 
            if elapsed >= START_TIMEOUT_SECONDS:
                agg_bed_present   = 1 if bed_seen_once else 0
                agg_nurse_present = 1 if nurse_seen_once else 0
                agg_bed_count     = agg_bed_present
                agg_ring_count    = agg_nurse_present

                if bed_seen_once and (not nurse_seen_once):
                    msg = SPEECH_LINES['timeout_no_nurse']; event_name = 'timeout_no_nurse'; reason = 'no_nurse'
                elif (not bed_seen_once) and nurse_seen_once:
                    msg = SPEECH_LINES['timeout_no_patient']; event_name = 'timeout_no_patient'; reason = 'no_pation'
                elif (not bed_seen_once) and (not nurse_seen_once):
                    msg = SPEECH_LINES['timeout_none']; event_name = 'timeout_none'; reason = 'none'
                else:
                    msg = SPEECH_LINES['timeout_none']; event_name = 'timeout_none'; reason = 'not_together'

                speech.say(msg)
                post_gate_event(
                    event_name,
                    camera_name=camera_name, camera_serial=camera_serial,
                    elapsed=float(elapsed),
                    bed_count=agg_bed_count, ring_count=agg_ring_count,
                    bed_present=agg_bed_present, nurse_present=agg_nurse_present,
                    streak_need=ARRIVAL_STREAK_FRAMES, reason=reason,
                    info={
                        "bed_present_last": int(bed_present),
                        "nurse_present_last": int(nurse_present),
                        "bed_seen_once": bool(bed_seen_once),
                        "nurse_seen_once": bool(nurse_seen_once),
                        "hits_sum": int(sum(hits)), "hits_len": int(len(hits))
                    }
                )
                speech.wait_done(timeout=estimate_speech_secs(msg))
                return

            
            cv2.imshow(GATE_WIN, page)
            if first_show:
                tw, th = scale_to_screen(page.shape[1], page.shape[0], frac=0.92)
                setup_window(GATE_WIN, tw, th, fullscreen=UI_FULLSCREEN, topmost=True)
                first_show = False

            key = cv2.waitKey(1) & 0xFF
            if key in (ord('f'), ord('F')):
                toggle_fullscreen(GATE_WIN)
            elif key in (ord('q'), ord('Q'), 27):
                break

    finally:
        try:
            import pyrealsense2 as rs  
            pipeline.stop()
        except Exception:
            pass
        try: cv2.destroyWindow(GATE_WIN)
        except Exception: pass
        try: speech.wait_done(timeout=2.0)
        except Exception: pass
        try: speech.stop()
        except Exception: pass
        post_gate_event('gate_quit', camera_name=camera_name, camera_serial=camera_serial)
        print('[CLEAN] Gate stopped.')

if __name__ == '__main__':
    main()

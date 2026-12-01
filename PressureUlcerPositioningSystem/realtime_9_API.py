# realtime_9_API.py
import os
import cv2
import time
import math
import json
import torch
import argparse
import warnings
import threading
import queue
import numpy as np
import mediapipe as mp
import pyrealsense2 as rs
import requests
from datetime import datetime
from collections import deque
from typing import Dict, Optional, Tuple, List, Union
from torchvision import transforms
from efficientnet_pytorch import EfficientNet

# 通用加速 
warnings.filterwarnings("ignore", category=UserWarning)
try:
    torch.backends.cudnn.benchmark = True
except Exception:
    pass

#  參數 
parser = argparse.ArgumentParser()
parser.add_argument('--gate_snapshot', type=str, default='', help='Path to gate snapshot image (optional)')
parser.add_argument('--ui_title', type=str, default='CareVision', help='Base window title')
args, _ = parser.parse_known_args()
GATE_SNAPSHOT_PATH = args.gate_snapshot.strip()
UI_TITLE = args.ui_title.strip() or 'CareVision'

#  可調參 / 環境 
MODEL_PATH = os.getenv('MODEL_PATH', r'放入模型的路徑\efficientnet_depth_model.pth')
IMG_SIZE = int(os.getenv('IMG_SIZE', '224'))

API_BASE = os.getenv('API_BASE_URL', 'http://127.0.0.1:8000').rstrip('/')
POSTURE_API_URL = os.getenv('POSTURE_API_URL', f'{API_BASE}/records')
API_KEY = os.getenv('API_KEY', '可設定一組API_KEY以加強安全性')# 可自行設定一組API_KEY以加強安全性
API_TIMEOUT = float(os.getenv('API_TIMEOUT', '5'))

CAPTURE_ROOT = os.getenv('CAPTURE_ROOT', 'captures'); os.makedirs(CAPTURE_ROOT, exist_ok=True)

STABLE_HOLD_SECONDS = float(os.getenv('STABLE_HOLD_SECONDS', '2.0')) # 穩定持續時間
ANALYSIS_WINDOW_SECONDS = float(os.getenv('ANALYSIS_WINDOW_SECONDS', '8.0'))
TAIL_COUNTDOWN_SECONDS = int(os.getenv('TAIL_COUNTDOWN_SECONDS', '5'))  

FPS_ESTIMATE = float(os.getenv('FPS_ESTIMATE', '30'))
WINDOW_SIZE = int(os.getenv('WINDOW_SIZE', '30'))
STABLE_THRESH = {'avg_vel':0.004,'max_vel':0.010,'spatial_std':0.005}
UNSTABLE_CANCEL = {'avg_vel':0.008,'max_vel':0.020,'spatial_std':0.009}

AUTO_SAVE_ON_POSE_CHANGE = False

CLASS_NAMES = [
    'heel_correct', 'heel_wrong',
    'left_sacrum_correct', 'left_sacrum_wrong',
    'right_sacrum_correct', 'right_sacrum_wrong',
    'supine'
]
HEEL_ALLOWED = ['heel_correct', 'heel_wrong']
SACRUM_ALLOWED = ['left_sacrum_correct','left_sacrum_wrong','right_sacrum_correct','right_sacrum_wrong','supine']

# 顏色
SACRUM_COLOR = (0, 220, 0)
HEEL_COLOR   = (255, 100, 0)

#  嗶聲 / 倒數 
BEEP_ENABLED     = os.getenv('BEEP_ENABLED', '1') not in ('0','false','False')
BEEP_LEAD        = float(os.getenv('BEEP_LEAD', '0.08')) 
BEEP_MS          = int(os.getenv('BEEP_MS', '90'))
BEEP_MS_FINAL    = int(os.getenv('BEEP_MS_FINAL', '130'))
BEEP_FREQ        = int(os.getenv('BEEP_FREQ', '1100'))
BEEP_FREQ_FINAL  = int(os.getenv('BEEP_FREQ_FINAL', '1600'))
RETEST_ON_WRONG  = os.getenv('RETEST_ON_WRONG', '1') not in ('0','false','False')
RETEST_DELAY_SECONDS = int(os.getenv('RETEST_DELAY_SECONDS', '30'))
RETEST_REQUIRE_STABLE = os.getenv('RETEST_REQUIRE_STABLE', '1') not in ('0','false','False')
RETEST_LEAVE_NOTICE_SEC = int(os.getenv('RETEST_LEAVE_NOTICE_SEC', '5'))

#  重新擺位倒數時的「節奏雙響提醒」 
PACE_BEEP_ENABLED   = os.getenv('PACE_BEEP_ENABLED', '1') not in ('0','false','False')
PACE_BEEP_INTERVAL  = int(os.getenv('PACE_BEEP_INTERVAL', '10'))  # 每隔幾秒雙響一次（只在 >5 秒時）
PACE_BEEP_FREQ      = int(os.getenv('PACE_BEEP_FREQ', '900'))     # 雙響音調
PACE_BEEP_MS        = int(os.getenv('PACE_BEEP_MS', '70'))        # 每聲持續
PACE_BEEP_GAP_MS    = int(os.getenv('PACE_BEEP_GAP_MS', '120'))   # 兩聲間隔

#  高精度時鐘 
_now = time.perf_counter
def _seconds_left(start_t: float, total: float) -> float: return max(0.0, total - (_now() - start_t))
def _next_tick_sleep(start_t: float, total: float, showing_n: int, safety_ms: float = 2.0):
    next_change_at = start_t + (total - (showing_n - 1))
    remain = next_change_at - _now()
    time.sleep(max(0.0, remain - safety_ms/1000.0))

#  視覺外觀
UI_FULLSCREEN = os.getenv('UI_FULLSCREEN', '1') not in ('0','false','False')
UI_FONT_TTF = os.getenv('UI_FONT_TTF', '').strip()   

def get_screen_size():
    try:
        import tkinter as tk
        root = tk.Tk(); root.withdraw()
        return root.winfo_screenwidth(), root.winfo_screenheight()
    except Exception:
        return 1920, 1080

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
        if not text: return img
        if self.ft is not None:
            try:
                self.ft.setSplitNumber(0)
                self.ft.putText(img, text, org, size, color, thickness, cv2.LINE_AA, True)
                return img
            except Exception:
                pass
        if self.use_pil:
            try: font = self.PIL_Font.font_variant(size=size)
            except Exception: font = self.PIL_Font
            im = self.PIL_Image.fromarray(img); dr = self.PIL_Draw.Draw(im)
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

def draw_badge(img, text, org, bg=(28,28,34), fg=(255,255,255), alpha=0.55):
    (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.7, 2)
    x, y = org; pad = 8
    w, h = tw + pad*2, th + pad*2
    y_top = y - h
    overlay = img.copy()
    cv2.rectangle(overlay, (x, y_top), (x+w, y), bg, -1, cv2.LINE_AA)
    cv2.addWeighted(overlay, alpha, img, 1-alpha, 0, img)
    put_text_shadow(img, text, (x+pad, y- pad//2), size=18, color=fg)

def webframe_wrap_with_footer(content_bgr, page_bg=(245,248,250), max_frac=0.92, pad=18, footer_h=58, footer_gap=16):
    sw, sh = get_screen_size()
    page = np.full((sh, sw, 3), page_bg, dtype=np.uint8)
    ch, cw = content_bgr.shape[:2]
    usable_h = max(200, sh * max_frac - (footer_h + footer_gap + pad*2))
    k = min((sw*max_frac)/cw, usable_h/ch)
    k = max(0.1, min(1.8, k))
    tw, th = int(cw*k), int(ch*k)
    content_rs = cv2.resize(content_bgr, (tw, th), interpolation=cv2.INTER_AREA)
    card_w, card_h = tw + pad*2, th + pad*2
    x0 = (sw - card_w)//2
    total_need_h = card_h + footer_gap + footer_h
    y0 = (sh - total_need_h)//2 if total_need_h <= sh else 8
    x1, y1 = x0 + card_w, y0 + card_h
    shadow = page.copy()
    cv2.rectangle(shadow, (x0+6, y0+10), (x1+10, y1+14), (170,170,170), -1, cv2.LINE_AA)
    page = cv2.addWeighted(shadow, 0.25, page, 0.75, 0)
    cv2.rectangle(page, (x0, y0), (x1, y1), (255,255,255), -1, cv2.LINE_AA)
    page[y0+pad:y0+pad+th, x0+pad:x0+pad+tw] = content_rs
    return page, (x0+pad, y0+pad, tw, th), (y0 + card_h + footer_gap, footer_h)

def draw_footer_row(page, card_rect, footer_rect, items: List[Tuple[str, Tuple[int,int,int]]]):
    x, y, tw, th = card_rect
    top, bar_h = footer_rect
    left, right = x, x+tw
    overlay = page.copy()
    cv2.rectangle(overlay, (left, top), (right, top+bar_h), (30, 30, 36), -1, cv2.LINE_AA)
    page[:] = cv2.addWeighted(overlay, 0.78, page, 0.22, 0)
    font_size = int(max(18, min(28, tw / 24)))
    cur_x = left + 14
    for text, color in items:
        page = TXT.put(page, text, (cur_x, top + int(bar_h*0.68)), size=font_size, color=color)
        approx_w = int(len(text) * font_size * 0.55)
        cur_x += approx_w + int(font_size * 1.6)
    return page

#  嗶聲器 
class Beeper:
    def __init__(self):
        self._mode = None
        try:
            import winsound  
            self._winsound = winsound; self._sa = None; self._mode = 'winsound'
        except Exception:
            self._winsound = None
            try:
                import importlib.util, importlib
                if importlib.util.find_spec("simpleaudio") is not None:
                    self._sa = importlib.import_module("simpleaudio"); self._mode = 'simpleaudio'
                else:
                    self._sa = None; self._mode = 'print'
            except Exception:
                self._sa = None; self._mode = 'print'
    def beep(self, freq: int = 1000, ms: int = 100):
        if not BEEP_ENABLED: return
        if self._mode == 'winsound':
            try: self._winsound.Beep(int(freq), int(ms))
            except Exception: pass
        elif self._mode == 'simpleaudio':
            try:
                fs = 44100
                t = np.linspace(0, ms/1000.0, int(fs*ms/1000.0), False, dtype=np.float32)
                tone = 0.5*np.sin(2*np.pi*freq*t)
                audio = (tone * 32767).astype(np.int16).tobytes()
                _ = self._sa.play_buffer(audio, 1, 2, fs)
            except Exception: pass
        else:
            print(f"[BEEP] freq={freq} dur={ms}ms")

beeper = Beeper()

#  語音 
SPEECH_EVENTS_COOLDOWN = {'start_analysis': 3, 'movement_detected': 3, 'movement_idle': 4}
class SpeechQueue:
    def __init__(self, rate=150, volume=1.0, qmax=64):
        self.enabled = True
        self._q: "queue.Queue[Union[str,Tuple[str,Optional[int]]]]" = queue.Queue(maxsize=qmax)
        self._busy = threading.Event(); self._stop = threading.Event(); self._cool = {}
        self._default_rate = rate; self._volume = volume
        threading.Thread(target=self._worker, daemon=True).start()
    def _init_engine(self):
        import pyttsx3
        e = pyttsx3.init(); e.setProperty('rate', self._default_rate); e.setProperty('volume', self._volume); return e
    def _worker(self):
        engine = None
        while not self._stop.is_set():
            try: item = self._q.get(timeout=0.1)
            except queue.Empty: continue
            if item is None: break
            try:
                if engine is None: engine = self._init_engine()
                text, rate = (item if isinstance(item, tuple) else (item, None))
                if rate is not None:
                    try: engine.setProperty('rate', int(rate))
                    except Exception: pass
                else:
                    try: engine.setProperty('rate', int(self._default_rate))
                    except Exception: pass
                self._busy.set(); engine.say(text); engine.runAndWait()
            except Exception:
                try:
                    if engine: engine.stop()
                except Exception: pass
                engine = None
            finally:
                self._busy.clear()
                try: self._q.task_done()
                except Exception: pass
        try:
            if engine: engine.stop()
        except Exception: pass
    def say(self, text: str, rate: Optional[int] = None):
        if not self.enabled or not text: return
        try: self._q.put_nowait((text, rate) if rate is not None else text)
        except queue.Full:
            try: _ = self._q.get_nowait(); self._q.task_done()
            except Exception: pass
            try: self._q.put_nowait((text, rate) if rate is not None else text)
            except Exception: pass
    def say_priority(self, text: str, rate: Optional[int] = None):
        self.flush(); self.say(text, rate=rate)
    def event(self, tag: str, text: str):
        if not self.enabled or not text: return
        now = time.time(); cool = SPEECH_EVENTS_COOLDOWN.get(tag, 3); last = self._cool.get(tag, 0)
        if now - last >= cool: self._cool[tag] = now; self.say(text)
    def flush(self):
        try:
            while True: self._q.get_nowait(); self._q.task_done()
        except queue.Empty: pass
    def wait_done(self, timeout: Optional[float] = None):
        start = time.time()
        while True:
            if self._q.empty() and (not self._busy.is_set()): return True
            if timeout is not None and (time.time() - start) >= timeout: return False
            time.sleep(0.05)
    def stop(self):
        self.wait_done(timeout=2.0); self._stop.set()
        try: self._q.put_nowait(None)
        except Exception: pass

speech = SpeechQueue(rate=150, volume=1.0, qmax=64)


def api_headers() -> Dict[str, str]:
    h = {'Content-Type': 'application/json'}
    if API_KEY: h['x-api-key'] = API_KEY
    return h

def round2(x):
    try: return None if x is None else float(f"{float(x):.2f}")
    except Exception: return None

def fmt2(x) -> str:
    try: return f"{float(x):.2f}"
    except Exception: return "--"

def to_posix(p: str) -> str: return p.replace('\\', '/')
def timestamp_iso() -> str: return datetime.now().astimezone().isoformat(timespec='seconds')

def parse_sacrum_label(label: str) -> Tuple[str, str]:
    if not label: return '', ''
    if label.startswith('left_sacrum_'):  return 'left',  ('correct' if label.endswith('_correct') else 'wrong')
    if label.startswith('right_sacrum_'): return 'right', ('correct' if label.endswith('_correct') else 'wrong')
    if label == 'supine':                 return 'supine','neutral'
    return '', ''

#  模型 
_TFM = transforms.Compose([
    transforms.ToPILImage(), transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(), transforms.Normalize(mean=[0.485,0.456,0.406], std=[0.229,0.224,0.225])
])

def load_model_and_classes(model_path, class_names, img_size):
    device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
    inferred_names = class_names[:]
    if model_path.lower().endswith('.ckpt'):
        ckpt = torch.load(model_path, map_location=device)
        state = ckpt.get('model_state_dict', ckpt)
        if 'class_names' in ckpt and isinstance(ckpt['class_names'], (list, tuple)):
            inferred_names = list(ckpt['class_names'])
        num_classes = len(inferred_names)
        model = EfficientNet.from_name('efficientnet-b0', num_classes=num_classes)
        model.load_state_dict(state, strict=True)
    else:
        num_classes = len(inferred_names)
        model = EfficientNet.from_name('efficientnet-b0', num_classes=num_classes)
        state = torch.load(model_path, map_location=device)
        model.load_state_dict(state, strict=True)
    model.to(device); model.eval()
    try:
        dummy = torch.zeros((1,3,img_size,img_size), device=device)
        with torch.no_grad(): _ = model(dummy)
        del dummy
    except Exception: pass
    return model, inferred_names, device

def prepare_tensor(depth_roi: Optional[np.ndarray], device) -> Optional[torch.Tensor]:
    if depth_roi is None: return None
    depth_3ch = np.stack([depth_roi]*3, axis=2)
    return _TFM(depth_3ch).unsqueeze(0).to(device)

@torch.no_grad()
def predict_subset(model, tensor, class_names: List[str], allowed: List[str], device) -> Tuple[Optional[int], Optional[float], Optional[np.ndarray]]:
    if tensor is None: return None, None, None
    logits = model(tensor)
    allowed_idx = [class_names.index(n) for n in allowed if n in class_names]
    mask = torch.full_like(logits, float('-inf')); mask[:, allowed_idx] = logits[:, allowed_idx]
    probs = torch.softmax(mask, dim=1).cpu().numpy()[0]
    idx = int(np.argmax(probs))
    return idx, float(probs[idx]), probs

#  Mediapipe / ROI 
mp_pose = mp.solutions.pose
SELECTED_IDS = [
    mp_pose.PoseLandmark.LEFT_SHOULDER.value,
    mp_pose.PoseLandmark.RIGHT_SHOULDER.value,
    mp_pose.PoseLandmark.LEFT_HIP.value,
    mp_pose.PoseLandmark.RIGHT_HIP.value,
    mp_pose.PoseLandmark.LEFT_HEEL.value,
    mp_pose.PoseLandmark.RIGHT_HEEL.value
]

def anonymize_face_with_box(color_img_bgr, results):
    img = color_img_bgr.copy(); face_box = None
    h,w = img.shape[:2]
    if results is not None and results.pose_landmarks:
        lm = results.pose_landmarks.landmark
        face_ids = [mp_pose.PoseLandmark.NOSE.value,
                    mp_pose.PoseLandmark.LEFT_EYE.value, mp_pose.PoseLandmark.RIGHT_EYE.value,
                    mp_pose.PoseLandmark.LEFT_EAR.value, mp_pose.PoseLandmark.RIGHT_EAR.value]
        xs,ys=[],[]
        for idx in face_ids:
            x=int(lm[idx].x*w); y=int(lm[idx].y*h)
            if 0<=x<w and 0<=y<h: xs.append(x); ys.append(y)
        if xs and ys:
            x_min = max(min(xs)-20,0); x_max = min(max(xs)+20,w)
            y_min = max(min(ys)-30,0); y_max = min(max(ys)+30,h)
            roi = img[y_min:y_max, x_min:x_max]
            if roi.size>0:
                small = cv2.resize(roi,(max(1,roi.shape[1]//12), max(1,roi.shape[0]//12)))
                mosaic = cv2.resize(small,(roi.shape[1],roi.shape[0]), interpolation=cv2.INTER_NEAREST)
                img[y_min:y_max, x_min:x_max] = mosaic; face_box = (x_min,y_min,x_max,y_max)
    return img, face_box

def get_roi_bounds(points, margin=30, img_w=848, img_h=480):
    if not points: return 0,0,0,0
    xs = [p[0] for p in points]; ys = [p[1] for p in points]
    x_min = max(min(xs)-margin, 0); x_max = min(max(xs)+margin, img_w)
    y_min = max(min(ys)-margin, 0); y_max = min(max(ys)+margin, img_h)
    return int(x_min), int(x_max), int(y_max - (y_max - y_min)), int(y_max)

def preprocess_depth_roi(roi_depth):
    if roi_depth.size == 0: return None
    depth_filtered = cv2.medianBlur(roi_depth, 5)
    mask_zero = (depth_filtered == 0)
    if np.any(~mask_zero):
        depth_filtered[mask_zero] = np.median(depth_filtered[ ~mask_zero ])
    else:
        depth_filtered[:] = 0
    valid = depth_filtered[depth_filtered > 0]
    if valid.size>0:
        p5,p95 = np.percentile(valid,5), np.percentile(valid,95)
        clipped = np.clip(depth_filtered, p5, p95)
        inverted = p95 - clipped
        depth_norm = cv2.normalize(inverted, None, 0,255, cv2.NORM_MINMAX).astype(np.uint8)
    else:
        depth_norm = np.zeros_like(depth_filtered, dtype=np.uint8)
    return cv2.resize(depth_norm, (IMG_SIZE,IMG_SIZE), interpolation=cv2.INTER_AREA)


def compute_stability_metrics(history):
    if len(history) < 2: return None
    arr = np.array(history); coords = arr[..., :2]
    diffs = coords[1:] - coords[:-1]; dist = np.linalg.norm(diffs, axis=2)
    return {'avg_vel': float(dist.mean()), 'max_vel': float(dist.max()), 'spatial_std': float(coords.std(axis=0).mean())}

def calc_frame_score(sacrum_prob, heel_prob, metrics):
    if sacrum_prob is None or heel_prob is None or metrics is None: return -1.0
    mean_prob = (sacrum_prob + heel_prob) / 2.0
    penalty = 4.0 * metrics['avg_vel'] + 2.0 * metrics['spatial_std'] + 1.5 * metrics['max_vel']
    return mean_prob - penalty

#  API 
def post_record_to_api(metadata: Dict[str, any], folder_rel: str, rel_paths: Dict[str, str]):
    payload = {
        "data": metadata, "folder": folder_rel,
        "image_paths": {"rgb_masked_annotated": rel_paths.get("rgb_masked_annotated"),
                        "depth_panel": rel_paths.get("depth_panel"),
                        "rgb_masked_raw": rel_paths.get("rgb_masked_raw")}
    }
    try:
        r = requests.post(POSTURE_API_URL, headers=api_headers(), json=payload, timeout=API_TIMEOUT)
        r.raise_for_status(); j = r.json()
        print(f"[API] /records ok id={j.get('id')}")
    except Exception as e:
        print("[API] /records failed:", e)

#  中文語音敘述 
def format_posture_zh(sacrum_idx: Optional[int], heel_idx: Optional[int], class_names: List[str]) -> str:
    posture = '未知'; sacrum_status = '未知'; heel_status = '未知'
    if sacrum_idx is not None:
        lab = class_names[sacrum_idx]
        if lab.startswith('left_sacrum_'):  posture, sacrum_status = '左側躺', ('正確' if lab.endswith('_correct') else '錯誤')
        elif lab.startswith('right_sacrum_'): posture, sacrum_status = '右側躺', ('正確' if lab.endswith('_correct') else '錯誤')
        elif lab == 'supine': posture, sacrum_status = '平躺', '一般'
    if heel_idx is not None:
        hlab = class_names[heel_idx]
        heel_status = '正確' if hlab == 'heel_correct' else ('錯誤' if hlab == 'heel_wrong' else '未知')
    return f"目前患者姿勢：{posture}，薦骨：{sacrum_status}，足跟：{heel_status}。"

def speak_final_result(best: Dict[str, any], class_names: List[str]):
    speech.say(format_posture_zh(best.get('sacrum_pred'), best.get('heel_pred'), class_names))

def is_all_correct(sacrum_idx: Optional[int], heel_idx: Optional[int], class_names: List[str]) -> bool:
    sac_ok = False
    if sacrum_idx is not None:
        lab = class_names[sacrum_idx]
        sac_ok = (lab == 'supine') or lab.endswith('_correct')
    heel_ok = (heel_idx is not None and class_names[heel_idx] == 'heel_correct')
    return sac_ok and heel_ok

def is_wrong_labels(sacrum_idx: Optional[int], heel_idx: Optional[int], class_names: List[str]) -> bool:
    heel_wrong = (heel_idx is not None and class_names[heel_idx] == 'heel_wrong')
    sacrum_wrong = (sacrum_idx is not None and class_names[sacrum_idx].endswith('_wrong'))
    return heel_wrong or sacrum_wrong

def wrong_components_text(sacrum_idx: Optional[int], heel_idx: Optional[int], class_names: List[str]) -> str:
    parts = []
    if sacrum_idx is not None and class_names[sacrum_idx].endswith('_wrong'):
        parts.append('左側薦骨' if class_names[sacrum_idx].startswith('left_') else
                     ('右側薦骨' if class_names[sacrum_idx].startswith('right_') else '薦骨'))
    if heel_idx is not None and class_names[heel_idx] == 'heel_wrong':
        parts.append('足跟')
    return '與'.join(parts) if parts else '姿勢'

#  儲存 
def ensure_day_folder() -> Tuple[str, str]:
    day = datetime.now().astimezone().strftime('%Y%m%d')
    root_day = os.path.join(CAPTURE_ROOT, day); os.makedirs(root_day, exist_ok=True)
    ts  = datetime.now().astimezone().strftime('%H%M%S_%f')[:-3]
    folder_abs = os.path.join(root_day, ts); os.makedirs(folder_abs, exist_ok=True)
    folder_rel = to_posix(os.path.relpath(folder_abs, CAPTURE_ROOT))
    return folder_abs, folder_rel

def build_metadata_for_api(best: Dict[str, any], class_names: List[str], camera_meta: Dict[str, str]) -> Dict[str, any]:
    sacrum_label = class_names[best['sacrum_pred']] if best.get('sacrum_pred') is not None else ""
    heel_label   = class_names[best['heel_pred']]   if best.get('heel_pred') is not None else ""
    sacrum_side, sacrum_protection = parse_sacrum_label(sacrum_label)
    return {
        "timestamp_iso": timestamp_iso(),
        "sacrum_class": sacrum_label, "sacrum_side": sacrum_side, "sacrum_protection": sacrum_protection,
        "sacrum_confidence": round2(best.get('sacrum_prob')), "heel_class": heel_label,
        "heel_confidence": round2(best.get('heel_prob')),
        "camera_serial": camera_meta.get("camera_serial"), "camera_name": camera_meta.get("camera_name"),
    }

def save_three_images_and_meta(best: Dict[str, any], class_names: List[str], camera_meta: Dict[str, str]) -> Tuple[str, Dict[str, str]]:
    folder_abs, folder_rel = ensure_day_folder()
    rgb_raw = best['rgb_masked_clean']
    cv2.imwrite(os.path.join(folder_abs, 'rgb_masked_raw.jpg'), rgb_raw, [int(cv2.IMWRITE_JPEG_QUALITY), 90])

    annotated = rgb_raw.copy()
    if best.get('sacrum_pred') is not None and best.get('sacrum_bbox')!=(0,0,0,0):
        sb = best['sacrum_bbox']
        cv2.rectangle(annotated,(sb[0],sb[1]),(sb[2],sb[3]),SACRUM_COLOR,2)
        stext = f"Sacrum:{class_names[best['sacrum_pred']]} {fmt2(best.get('sacrum_prob'))}"
        cv2.putText(annotated, stext, (max(6,sb[0]+6), max(22,sb[1]-6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0,0,0), 3, cv2.LINE_AA)
        cv2.putText(annotated, stext, (max(6,sb[0]+6), max(22,sb[1]-6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255,255,255), 1, cv2.LINE_AA)
    if best.get('heel_pred') is not None and best.get('heel_bbox')!=(0,0,0,0):
        hb = best['heel_bbox']
        cv2.rectangle(annotated,(hb[0],hb[1]),(hb[2],hb[3]),HEEL_COLOR,2)
        htext = f"Heel:{class_names[best['heel_pred']]} {fmt2(best.get('heel_prob'))}"
        cv2.putText(annotated, htext, (max(6,hb[0]+6), max(22,hb[1]-6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0,0,0), 3, cv2.LINE_AA)
        cv2.putText(annotated, htext, (max(6,hb[0]+6), max(22,hb[1]-6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255,255,255), 1, cv2.LINE_AA)
    cv2.imwrite(os.path.join(folder_abs, 'rgb_masked_annotated.jpg'), annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 88])

    sac = best.get('sacrum_proc'); heel = best.get('heel_proc')
    left  = sac  if sac  is not None else np.zeros((IMG_SIZE,IMG_SIZE), dtype=np.uint8)
    right = heel if heel is not None else np.zeros((IMG_SIZE,IMG_SIZE), dtype=np.uint8)
    bw_panel = np.hstack([left, right])
    cv2.putText(bw_panel, 'Sacrum' if sac is not None else 'Sacrum : NO DATA', (8,20), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255), 1, cv2.LINE_AA)
    cv2.putText(bw_panel, 'Heel'   if heel is not None else 'Heel : NO DATA', (IMG_SIZE+8,20), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255), 1, cv2.LINE_AA)
    cv2.imwrite(os.path.join(folder_abs, 'depth_panel.jpg'), bw_panel, [int(cv2.IMWRITE_JPEG_QUALITY), 92])

    with open(os.path.join(folder_abs, 'metadata.json'), 'w', encoding='utf-8') as f:
        json.dump(build_metadata_for_api(best, class_names, camera_meta), f, ensure_ascii=False, indent=2)

    rel_paths = {
        "rgb_masked_raw": to_posix(f"{folder_rel}/rgb_masked_raw.jpg"),
        "rgb_masked_annotated": to_posix(f"{folder_rel}/rgb_masked_annotated.jpg"),
        "depth_panel": to_posix(f"{folder_rel}/depth_panel.jpg"),
    }
    return folder_rel, rel_paths

#  視覺合成
def make_model_canvas(display_img_bgr: np.ndarray,
                      sac_gray: Optional[np.ndarray],
                      heel_gray: Optional[np.ndarray],
                      show_colormap: bool = True) -> np.ndarray:
    IMG_SZ = sac_gray.shape[0] if sac_gray is not None else 224
    empty = np.zeros((IMG_SZ, IMG_SZ), dtype=np.uint8)
    lg = sac_gray if sac_gray is not None else empty
    rg = heel_gray if heel_gray is not None else empty
    gray_panel = np.hstack([cv2.cvtColor(lg, cv2.COLOR_GRAY2BGR), cv2.cvtColor(rg, cv2.COLOR_GRAY2BGR)])
    cv2.putText(gray_panel, 'Sacrum ROI' if sac_gray is not None else 'Sacrum ROI : NO DATA', (8,20), cv2.FONT_HERSHEY_SIMPLEX,0.55,(255,255,255),2)
    cv2.putText(gray_panel, 'Heel ROI'   if heel_gray is not None else 'Heel ROI : NO DATA', (IMG_SIZE+8,20), cv2.FONT_HERSHEY_SIMPLEX,0.55,(255,255,255),2)
    if show_colormap:
        lc = cv2.applyColorMap(lg, cv2.COLORMAP_JET); rc = cv2.applyColorMap(rg, cv2.COLORMAP_JET)
        color_panel = np.hstack([lc, rc])
        bottom = np.hstack([gray_panel, color_panel])
    else:
        bottom = gray_panel
    top = display_img_bgr
    if bottom.shape[1] != top.shape[1]:
        bottom = cv2.resize(bottom, (top.shape[1], bottom.shape[0]), interpolation=cv2.INTER_AREA)
    return np.vstack([top, bottom])


STICKY_UPDATE_MIN_DELTA = float(os.getenv('STICKY_UPDATE_MIN_DELTA', '0.05'))
STICKY_RESET_AFTER_S    = float(os.getenv('STICKY_RESET_AFTER_S', '1.8'))
class _StickyBox:
    def __init__(self):
        self.pred: Optional[int] = None; self.prob: float = -1.0
        self.bbox: Tuple[int,int,int,int] = (0,0,0,0); self.proc: Optional[np.ndarray] = None
        self.t_last_update: Optional[float] = None
    def maybe_update(self, pred: Optional[int], prob: Optional[float], bbox: Tuple[int,int,int,int], proc: Optional[np.ndarray], now: float, min_delta: float, reset_after: float) -> bool:
        if pred is None or prob is None: return False
        allow = (prob > (self.prob + min_delta))
        if (not allow) and (self.t_last_update is not None) and (now - self.t_last_update >= reset_after):
            allow = (prob >= self.prob)
        if allow:
            self.pred = pred; self.prob = float(prob); self.bbox = bbox; self.proc = proc; self.t_last_update = now
            return True
        return False


def _draw_centered_text(img, text, center_xy, scale=0.85, thick=3, color=(255,255,255)):
    (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, scale, thick)
    cx, cy = center_xy
    x = int(cx - tw/2); y = int(cy + th/2)  # baseline 下移
    cv2.putText(img, text, (x, y), cv2.FONT_HERSHEY_SIMPLEX, scale, (0,0,0), thick+3, cv2.LINE_AA)
    cv2.putText(img, text, (x, y), cv2.FONT_HERSHEY_SIMPLEX, scale, color, thick, cv2.LINE_AA)

def draw_ring_countdown(img_bgr,
                        remain_exact: float,
                        total_window: float,
                        center_xy=(70, 80),
                        radius=34,
                        ring_color=(0,200,255),
                        show_number=True):
    h, w = img_bgr.shape[:2]
    cx, cy = w - center_xy[0], center_xy[1]
    cv2.circle(img_bgr, (cx,cy), radius, (90,90,95), 6, cv2.LINE_AA)
    ratio = 0.0 if total_window <= 0 else max(0.0, min(1.0, remain_exact/total_window))
    cv2.ellipse(img_bgr, (cx,cy), (radius,radius), -90, 0, int(360*ratio), ring_color, 8, cv2.LINE_AA)
    if show_number and remain_exact > 0:
        n = max(1, math.ceil(remain_exact))
        _draw_centered_text(img_bgr, str(n), (cx, cy+2), scale=0.9, thick=3, color=(255,255,255))

def maybe_beep_on_tick(remain_exact: float, last_beeped: Optional[int]) -> Optional[int]:
    if remain_exact <= 0:
        return last_beeped
    n = math.ceil(remain_exact)
    if 1 <= n <= 5 and n != last_beeped and remain_exact <= (n - BEEP_LEAD + 1e-3):
        beeper.beep(BEEP_FREQ_FINAL if n == 1 else BEEP_FREQ, BEEP_MS_FINAL if n == 1 else BEEP_MS)
        return n
    return last_beeped

#  單輪分析 
def run_single_analysis(pipeline, pose, class_names, device) -> Tuple[Optional[Dict[str, any]], bool, Optional[np.ndarray]]:
    mode = 'WAIT_STABLE'
    joint_history = deque(maxlen=WINDOW_SIZE); stable_frames = 0
    best_sample = None; fps_start = time.time(); fps_n = 0; fps = 0.0
    analysis_canceled = False; last_sacrum_proc = None; last_heel_proc = None
    sticky_sacrum = _StickyBox(); sticky_heel = _StickyBox()
    speech.event('start_analysis', '開始姿勢分析。請先保持穩定。')

    MODEL_WIN = f'{UI_TITLE} - Model'; first_show = True; last_canvas = None
    analysis_perf_base = None   # 用於尾段倒數
    last_beeped = None          # 5..1 嗶聲控制

    try:
        while True:
            frames = pipeline.wait_for_frames()
            depth_frame = frames.get_depth_frame(); color_frame = frames.get_color_frame()
            if not depth_frame or not color_frame: continue

            depth_img = np.asanyarray(depth_frame.get_data())
            color_img = np.asanyarray(color_frame.get_data())
            img_h, img_w = color_img.shape[:2]

            rgb_img = cv2.cvtColor(color_img, cv2.COLOR_BGR2RGB)
            results = pose.process(rgb_img)

            masked_clean, _ = anonymize_face_with_box(color_img, results)
            display_img = masked_clean.copy()
            has_person = bool(results.pose_landmarks)

            metrics = None
            if has_person:
                lm = results.pose_landmarks.landmark
                pts = [(lm[i].x, lm[i].y, lm[i].visibility) for i in SELECTED_IDS]
                joint_history.append(pts)
                metrics = compute_stability_metrics(joint_history)

            # 狀態機 
            if mode == 'WAIT_STABLE':
                if has_person and metrics:
                    is_stable = (metrics['avg_vel'] < STABLE_THRESH['avg_vel'] and
                                 metrics['max_vel'] < STABLE_THRESH['max_vel'] and
                                 metrics['spatial_std'] < STABLE_THRESH['spatial_std'])
                    stable_frames = stable_frames + 1 if is_stable else 0
                    stable_sec = stable_frames / FPS_ESTIMATE
                    put_text_shadow(display_img, f'等待穩定：{stable_sec:.1f}/{STABLE_HOLD_SECONDS:.1f}s', (10, img_h-18), size=20, color=(255,255,0))
                    if stable_sec >= STABLE_HOLD_SECONDS:
                        mode = 'ANALYSIS'; analysis_perf_base = _now(); best_sample = {'score': -1.0}; last_beeped = None
                        speech.event('start_analysis', '開始分析。')
                else:
                    stable_frames = 0
                    put_text_shadow(display_img, '未偵測到患者骨架...', (10, img_h-18), size=20, color=(0,180,255))

            elif mode == 'ANALYSIS':
                if has_person and metrics and (
                    metrics['avg_vel']>UNSTABLE_CANCEL['avg_vel'] or
                    metrics['max_vel']>UNSTABLE_CANCEL['max_vel'] or
                    metrics['spatial_std']>UNSTABLE_CANCEL['spatial_std']
                ):
                    speech.event('movement_detected', '偵測到移動，重新等待穩定。')
                    mode = 'WAIT_STABLE'; stable_frames = 0; analysis_perf_base = None
                    best_sample = {'score': -1.0}; joint_history.clear(); continue

                sacrum_bbox = heel_bbox = (0,0,0,0)
                sacrum_pred = sacrum_prob = None; heel_pred = heel_prob = None
                sacrum_proc = heel_proc = None

                if has_person:
                    lm = results.pose_landmarks.landmark
                    def px(i): return int(lm[i].x * img_w), int(lm[i].y * img_h)
                    sacrum_pts = [px(mp_pose.PoseLandmark.LEFT_SHOULDER.value),
                                  px(mp_pose.PoseLandmark.RIGHT_SHOULDER.value),
                                  px(mp_pose.PoseLandmark.LEFT_HIP.value),
                                  px(mp_pose.PoseLandmark.RIGHT_HIP.value)]
                    heel_pts = [px(mp_pose.PoseLandmark.LEFT_KNEE.value),
                                px(mp_pose.PoseLandmark.RIGHT_KNEE.value),
                                px(mp_pose.PoseLandmark.LEFT_HEEL.value),
                                px(mp_pose.PoseLandmark.RIGHT_HEEL.value)]
                    sx1,x2,sy1,y2   = get_roi_bounds(sacrum_pts, img_w=img_w, img_h=img_h)
                    hx1,x2h,hy1,y2h = get_roi_bounds(heel_pts,   img_w=img_w, img_h=img_h)
                    sacrum_bbox = (sx1,sy1,x2,y2); heel_bbox = (hx1,hy1,x2h,y2h)

                    sacrum_roi_depth = depth_img[sy1:y2,  sx1:x2]
                    heel_roi_depth   = depth_img[hy1:y2h, hx1:x2h]
                    sacrum_proc = preprocess_depth_roi(sacrum_roi_depth); heel_proc = preprocess_depth_roi(heel_roi_depth)

                    sacrum_tensor = prepare_tensor(sacrum_proc, device) if sacrum_proc is not None else None
                    heel_tensor   = prepare_tensor(heel_proc,   device) if heel_proc   is not None else None

                    if sacrum_tensor is not None:
                        sacrum_pred, sacrum_prob, _ = predict_subset(model, sacrum_tensor, class_names, SACRUM_ALLOWED, device)
                    if heel_tensor is not None:
                        heel_pred, heel_prob, _   = predict_subset(model, heel_tensor, class_names, HEEL_ALLOWED, device)

                    now_perf = _now()
                    if sacrum_pred is not None and sacrum_bbox != (0,0,0,0):
                        sticky_sacrum.maybe_update(sacrum_pred, sacrum_prob, sacrum_bbox, sacrum_proc, now_perf, STICKY_UPDATE_MIN_DELTA, STICKY_RESET_AFTER_S)
                    if heel_pred is not None and heel_bbox != (0,0,0,0):
                        sticky_heel.maybe_update(heel_pred, heel_prob, heel_bbox, heel_proc, now_perf, STICKY_UPDATE_MIN_DELTA, STICKY_RESET_AFTER_S)

                    if sacrum_proc is not None: last_sacrum_proc = sacrum_proc
                    if heel_proc   is not None: last_heel_proc   = heel_proc

                    if sacrum_pred is not None and heel_pred is not None and metrics:
                        cur_score = calc_frame_score(sacrum_prob, heel_prob, metrics)
                        if best_sample is None or cur_score > best_sample.get('score', -1):
                            best_sample = {
                                'score': cur_score,
                                'sacrum_pred': sacrum_pred, 'sacrum_prob': sacrum_prob,
                                'heel_pred': heel_pred, 'heel_prob': heel_prob,
                                'rgb_masked_clean': masked_clean.copy(),
                                'sacrum_proc': sacrum_proc, 'heel_proc': heel_proc,
                                'sacrum_bbox': sacrum_bbox, 'heel_bbox': heel_bbox,
                                'analysis_elapsed': (_now() - analysis_perf_base) if analysis_perf_base else 0.0
                            }

                #  尾段倒數：右上圓環 + 圓內數字 + 5..1 單一嗶聲 
                if analysis_perf_base is not None:
                    remain_exact = ANALYSIS_WINDOW_SECONDS - (_now() - analysis_perf_base)
                    if 0.0 < remain_exact <= (TAIL_COUNTDOWN_SECONDS + 0.15):
                        draw_ring_countdown(display_img, remain_exact, TAIL_COUNTDOWN_SECONDS,
                                            center_xy=(70, 80), radius=34, ring_color=(0,200,255), show_number=True)
                        last_beeped = maybe_beep_on_tick(remain_exact, last_beeped)
                    if remain_exact <= 0.0:
                        break

            # 上方半透明
            header_h = 46
            header = display_img.copy()
            cv2.rectangle(header, (0,0), (display_img.shape[1], header_h), (22,22,26), -1)
            cv2.addWeighted(header, 0.55, display_img, 0.45, 0, display_img)
            put_text_shadow(display_img, f'{UI_TITLE}  |  Model  |  {mode}', (12, 30), size=22, color=(255,255,255))

            # FPS 
            fps_n += 1
            if (time.time() - fps_start) > 1.0:
                fps = fps_n / (time.time() - fps_start); fps_start = time.time(); fps_n = 0
            draw_badge(display_img, f'FPS {fps:.1f}', (display_img.shape[1]-150, 34), fg=(180,255,180))

            # 畫出目前「穩定」預測框與標籤（Sticky）
            if sticky_sacrum.pred is not None and sticky_sacrum.bbox != (0,0,0,0):
                cv2.rectangle(display_img,(sticky_sacrum.bbox[0],sticky_sacrum.bbox[1]),(sticky_sacrum.bbox[2],sticky_sacrum.bbox[3]),SACRUM_COLOR,2)
                stext = f"Sacrum:{class_names[sticky_sacrum.pred]} {fmt2(sticky_sacrum.prob)}"
                cv2.putText(display_img, stext,(max(6, sticky_sacrum.bbox[0]+6), max(22, sticky_sacrum.bbox[1]-6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0,0,0), 3, cv2.LINE_AA)
                cv2.putText(display_img, stext,(max(6, sticky_sacrum.bbox[0]+6), max(22, sticky_sacrum.bbox[1]-6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255,255,255), 1, cv2.LINE_AA)
            if sticky_heel.pred is not None and sticky_heel.bbox != (0,0,0,0):
                cv2.rectangle(display_img,(sticky_heel.bbox[0],sticky_heel.bbox[1]),(sticky_heel.bbox[2],sticky_heel.bbox[3]),HEEL_COLOR,2)
                htext = f"Heel:{class_names[sticky_heel.pred]} {fmt2(sticky_heel.prob)}"
                cv2.putText(display_img, htext,(max(6, sticky_heel.bbox[0]+6), max(22, sticky_heel.bbox[1]-6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0,0,0), 3, cv2.LINE_AA)
                cv2.putText(display_img, htext,(max(6, sticky_heel.bbox[0]+6), max(22, sticky_heel.bbox[1]-6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255,255,255), 1, cv2.LINE_AA)

            
            left_gray  = sticky_sacrum.proc if sticky_sacrum.proc is not None else (last_sacrum_proc if last_sacrum_proc is not None else np.zeros((IMG_SIZE,IMG_SIZE), dtype=np.uint8))
            right_gray = sticky_heel.proc   if sticky_heel.proc   is not None else (last_heel_proc   if last_heel_proc   is not None else np.zeros((IMG_SIZE,IMG_SIZE), dtype=np.uint8))
            canvas = make_model_canvas(display_img, left_gray, right_gray, show_colormap=True); last_canvas = canvas.copy()
            page, rect, footer_rect = webframe_wrap_with_footer(canvas, page_bg=(245,248,250), max_frac=0.92, pad=18, footer_h=58, footer_gap=16)

            sac_txt = f"Sacrum：{class_names[sticky_sacrum.pred]} ({fmt2(sticky_sacrum.prob)})" if sticky_sacrum.pred is not None else "Sacrum：--"
            heel_txt= f"Heel：{class_names[sticky_heel.pred]} ({fmt2(sticky_heel.prob)})"     if sticky_heel.pred   is not None else "Heel：--"
            footer_items = [
                (f'模式 {mode}', (255,255,255)),
                (sac_txt, (0,220,0)),
                (heel_txt, (0,165,255)),
                (f'分析窗 {ANALYSIS_WINDOW_SECONDS:.0f}s / 尾段倒數 {TAIL_COUNTDOWN_SECONDS:.0f}s', (200,200,200)),
            ]
            page = draw_footer_row(page, rect, footer_rect, footer_items)

          
            cv2.imshow(MODEL_WIN, page)
            if first_show:
                setup_window(MODEL_WIN, page.shape[1], page.shape[0], fullscreen=UI_FULLSCREEN, topmost=True)
                first_show = False
            k = cv2.waitKey(1) & 0xFF
            if k in (ord('f'), ord('F')): toggle_fullscreen(MODEL_WIN)
            elif k in (27, ord('q'), ord('Q')): analysis_canceled = True; break

        return best_sample, analysis_canceled, last_canvas
    except Exception as e:
        print('[ERROR] single analysis failed:', e)
        return best_sample, True, last_canvas

#  重測倒數（>5 秒：節奏雙響；<=5 秒：單一嗶聲；右上圓環+數字）
def blocking_countdown_on_window(window_name: str, base_page: np.ndarray, seconds: int, leave_notice_sec: int = 5):
    seconds = max(0, int(seconds))
    if seconds <= 0: return
    speech.say('將在數秒後重新檢測，請完成重新擺位。')
    start_t = _now(); last_beeped = None; spoken_leave = False

    # 節奏雙響：用「段索引」避免重複
    pace_tick_index_fired = -1

    try:
        while True:
            remain_exact = _seconds_left(start_t, seconds)
            if remain_exact <= 0.0: break

            
            last_beeped = maybe_beep_on_tick(remain_exact, last_beeped)

           
            if PACE_BEEP_ENABLED and remain_exact > 5 and PACE_BEEP_INTERVAL > 0:
                elapsed = seconds - remain_exact
                cur_tick_idx = int(elapsed // PACE_BEEP_INTERVAL)
                if cur_tick_idx > pace_tick_index_fired:
                    
                    if remain_exact - 5 > 0.8:
                        beeper.beep(PACE_BEEP_FREQ, PACE_BEEP_MS)
                        time.sleep(PACE_BEEP_GAP_MS / 1000.0)
                        beeper.beep(PACE_BEEP_FREQ, PACE_BEEP_MS)
                        pace_tick_index_fired = cur_tick_idx

            
            frame = base_page.copy()
            h, w = frame.shape[:2]
            overlay = frame.copy()
            cv2.rectangle(overlay, (0,0), (w,h), (0,0,0), -1)
            frame = cv2.addWeighted(overlay, 0.35, frame, 0.65, 0)
            put_text_shadow(frame, '請重新擺位', (20, 60), size=28, color=(255,215,0))

            # 右上圓環 + 圓內數字
            draw_ring_countdown(frame, remain_exact, seconds, center_xy=(80, 80), radius=36, ring_color=(0,200,255), show_number=True)

            
            if (not spoken_leave) and (leave_notice_sec - 0.5 <= remain_exact <= leave_notice_sec + 0.5):
                speech.say('即將開始檢測，請護理人員先離開偵測範圍。'); spoken_leave = True

            cv2.imshow(window_name, frame)
            if (cv2.waitKey(10) & 0xFF) in (27, ord('q'), ord('Q')): break

            
            n = max(1, math.ceil(remain_exact))
            _next_tick_sleep(start_t, seconds, n)
    except Exception as e:
        print('[WARN] countdown interrupted:', e)

#  主程式（外層重測迴圈） 
def main():
    print('[INIT] Loading model ...')
    global model, class_names, device
    model, class_names, device = load_model_and_classes(MODEL_PATH, CLASS_NAMES, IMG_SIZE)
    print(f'[INIT] Model ready. Classes={class_names}')

    pipeline = rs.pipeline(); config = rs.config()
    config.enable_stream(rs.stream.depth, 848, 480, rs.format.z16, 30)
    config.enable_stream(rs.stream.color, 848, 480, rs.format.bgr8, 30)
    profile = pipeline.start(config)
    try:
        dev = profile.get_device()
        CAMERA_NAME = dev.get_info(rs.camera_info.name); SERIAL_NUMBER = dev.get_info(rs.camera_info.serial_number)
    except Exception:
        CAMERA_NAME, SERIAL_NUMBER = 'Unknown RealSense', None
    camera_meta = {'camera_name': CAMERA_NAME, 'camera_serial': SERIAL_NUMBER}
    print(f'[INIT] RealSense device: {CAMERA_NAME} | SN: {SERIAL_NUMBER}')

    pose = mp.solutions.pose.Pose(static_image_mode=False, model_complexity=1,
                                  smooth_landmarks=True, enable_segmentation=False,
                                  min_detection_confidence=0.5, min_tracking_confidence=0.5)

    MODEL_WIN = f'{UI_TITLE} - Model'
    last_page_for_countdown = np.zeros((600,1100,3), dtype=np.uint8)
    analysis_canceled_global = False

    try:
        while True:
            best_sample, analysis_canceled, last_canvas = run_single_analysis(pipeline, pose, class_names, device)
            if last_canvas is not None:
                page, _, _ = webframe_wrap_with_footer(last_canvas, page_bg=(245,248,250), max_frac=0.92, pad=18, footer_h=58, footer_gap=16)
                last_page_for_countdown = page

            if analysis_canceled:
                print('[USER] 分析被使用者中止。'); analysis_canceled_global = True; break

            # 儲存 + API + 播報
            if best_sample and best_sample.get('rgb_masked_clean') is not None:
                folder_rel, rel_paths = save_three_images_and_meta(best_sample, class_names, camera_meta)
                meta = build_metadata_for_api(best_sample, class_names, camera_meta)
                post_record_to_api(meta, folder_rel, rel_paths)
                speak_final_result(best_sample, class_names)
                speech.wait_done(timeout=4.5)
            else:
                print('[RESULT] 沒有有效樣本，不送 API。')

            # 是否需要重測，重測語音提示
            need_retest = False; wrong_txt = ''
            if RETEST_ON_WRONG and best_sample:
                sac = best_sample.get('sacrum_pred'); heel = best_sample.get('heel_pred')
                if is_wrong_labels(sac, heel, class_names):
                    need_retest = True; wrong_txt = wrong_components_text(sac, heel, class_names)

            if need_retest:
                speech.say_priority(f'偵測到{wrong_txt}擺位不正確，請重新擺位。'); speech.wait_done(timeout=2.2)
                if RETEST_DELAY_SECONDS > 0:
                    blocking_countdown_on_window(MODEL_WIN, last_page_for_countdown, RETEST_DELAY_SECONDS, leave_notice_sec=RETEST_LEAVE_NOTICE_SEC)
                if RETEST_REQUIRE_STABLE: speech.event('movement_idle', '請保持穩定。')
                continue
            else:
                if best_sample and is_all_correct(best_sample.get('sacrum_pred'), best_sample.get('heel_pred'), class_names):
                    speech.say_priority("薦骨與足跟保護到位，姿勢符合壓瘡預防標準，流程結束。"); speech.wait_done(timeout=5.0)
                break

    finally:
        try: pipeline.stop()
        except Exception: pass
        try: cv2.destroyAllWindows()
        except Exception: pass
        try:
            event = 'analysis_canceled' if analysis_canceled_global else 'analysis_done'
            requests.post(f"{API_BASE}/gate-events", headers=api_headers(),
                          json={"event": event, "timestamp_iso": datetime.now().astimezone().isoformat(timespec='seconds')},
                          timeout=API_TIMEOUT)
        except Exception: pass
        try: speech.wait_done(timeout=2.0); speech.stop()
        except Exception: pass
        print('[CLEAN] Resources released.')

# 入口 
if __name__ == '__main__':
    if not os.path.exists(MODEL_PATH):
        print(f"[FATAL] 模型不存在：{MODEL_PATH}")
    else:
        main()

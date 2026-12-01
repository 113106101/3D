# bed_roi_calibrate.py
# 用滑鼠拖曳設定床位 ROI；Enter 儲存到 bed_roi.json；R 重設；Esc 取消
import os, json, cv2, numpy as np

BED_ROI_CONFIG  = 'bed_roi.json'
WINDOW_TITLE    = 'Bed ROI Calibration'
INIT_SIZE       = (848, 480)   # 你實務在用的解析度
LINE_COLOR_DEF  = (50,180,255) # 既有 ROI（已儲存）
LINE_COLOR_TMP  = (0,255,255)  # 正在拖曳
LINE_COLOR_NEW  = (0,200,0)    # 拖曳完成

def denorm_roi(roi_norm, w, h):
    x1 = int(max(0, min(roi_norm[0], 1)) * w)
    y1 = int(max(0, min(roi_norm[1], 1)) * h)
    x2 = int(max(0, min(roi_norm[2], 1)) * w)
    y2 = int(max(0, min(roi_norm[3], 1)) * h)
    if x2 <= x1: x2 = min(w-1, x1+1)
    if y2 <= y1: y2 = min(h-1, y1+1)
    return x1,y1,x2,y2

def norm_from_pixels(x1,y1,x2,y2,w,h):
    x1n, y1n = x1/float(w), y1/float(h)
    x2n, y2n = x2/float(w), y2/float(h)
    x1n,x2n = sorted((max(0,min(1,x1n)), max(0,min(1,x2n))))
    y1n,y2n = sorted((max(0,min(1,y1n)), max(0,min(1,y2n))))
    return (x1n,y1n,x2n,y2n)

def load_bed_roi():
    if not os.path.exists(BED_ROI_CONFIG):
        return None
    try:
        with open(BED_ROI_CONFIG, 'r', encoding='utf-8') as f:
            o = json.load(f)
            r = o.get('bed_roi_norm')
            if r and len(r) == 4:
                return tuple(map(float, r))
    except Exception:
        pass
    return None

def save_bed_roi(norm_roi):
    o = {"bed_roi_norm": list(map(float, norm_roi))}
    with open(BED_ROI_CONFIG, 'w', encoding='utf-8') as f:
        json.dump(o, f, ensure_ascii=False, indent=2)
    print('[SAVE]', BED_ROI_CONFIG, '=>', o)

def try_open_realsense(width, height):
    try:
        import pyrealsense2 as rs
        pipeline = rs.pipeline()
        config = rs.config()
        config.enable_stream(rs.stream.color, width, height, rs.format.bgr8, 30)
        profile = pipeline.start(config)
        print('[INIT] RealSense color stream {}x{}'.format(width, height))
        return ('rs', pipeline)
    except Exception as e:
        print('[WARN] RealSense 不可用，原因：', e)
        return (None, None)

def try_open_webcam(width, height):
    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        print('[ERROR] 開啟 WebCam(0) 失敗')
        return (None, None)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH,  width)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
    print('[INIT] WebCam(0) {}x{} 已開啟'.format(width, height))
    return ('cv', cap)

def main():
    mode, dev = try_open_realsense(*INIT_SIZE)
    if mode is None:
        mode, dev = try_open_webcam(*INIT_SIZE)
    if mode is None:
        print('[FATAL] 沒有可用影像來源。請檢查 RealSense 或 WebCam。')
        return

    cv2.namedWindow(WINDOW_TITLE, cv2.WINDOW_NORMAL)

    # 滑鼠互動狀態
    drawing = {'active': False, 'x0':0, 'y0':0, 'x1':0, 'y1':0}
    rect_px = None  # 完成的選框
    def on_mouse(event, x, y, flags, param):
        nonlocal rect_px
        if event == cv2.EVENT_LBUTTONDOWN:
            drawing['active']=True; drawing['x0'],drawing['y0']=x,y; drawing['x1'],drawing['y1']=x,y
        elif event == cv2.EVENT_MOUSEMOVE and drawing['active']:
            drawing['x1'],drawing['y1']=x,y
        elif event == cv2.EVENT_LBUTTONUP:
            drawing['active']=False; rect_px=(drawing['x0'],drawing['y0'],x,y)
    cv2.setMouseCallback(WINDOW_TITLE, on_mouse)

    # 既有 ROI（若有）
    old_norm = load_bed_roi()

    try:
        while True:
            # 取一張彩色影像
            if mode == 'rs':
                frames = dev.wait_for_frames()
                color_frame = frames.get_color_frame()
                if not color_frame:
                    continue
                img = np.asanyarray(color_frame.get_data())
            else:  # 'cv'
                ret, img = dev.read()
                if not ret:
                    continue

            if img is None or not hasattr(img, 'shape'):
                # 來源異常，跳過這幀
                continue

            vis = img.copy()
            h, w = vis.shape[:2]

            # 畫出既有 ROI（如果有）
            if old_norm is not None:
                x1i,y1i,x2i,y2i = denorm_roi(old_norm, w, h)
                cv2.rectangle(vis,(x1i,y1i),(x2i,y2i),LINE_COLOR_DEF,2)
                cv2.putText(vis,'Current ROI',(x1i+6, max(24,y1i-8)), cv2.FONT_HERSHEY_SIMPLEX,0.7,LINE_COLOR_DEF,2)

            # 畫出目前滑鼠框
            if drawing['active']:
                cv2.rectangle(vis,(drawing['x0'],drawing['y0']),(drawing['x1'],drawing['y1']),LINE_COLOR_TMP,2)
            if rect_px is not None:
                x1,y1,x2,y2 = rect_px
                cv2.rectangle(vis,(x1,y1),(x2,y2),LINE_COLOR_NEW,2)

            # 說明文字
            cv2.putText(vis,'Drag to select bed ROI | Enter: Save  R: Reset  Esc: Cancel',
                        (20,30), cv2.FONT_HERSHEY_SIMPLEX,0.7,(255,255,255),2)

            cv2.imshow(WINDOW_TITLE, vis)
            k = cv2.waitKey(1) & 0xFF

            if k == 27:  # Esc 取消
                print('[CANCEL] 不儲存離開')
                break
            elif k in (13,10):  # Enter 儲存
                if rect_px is not None:
                    x1,y1,x2,y2 = rect_px
                    roi_norm = norm_from_pixels(x1,y1,x2,y2,w,h)
                    save_bed_roi(roi_norm)
                    print('[DONE] ROI 已儲存，檔案：', BED_ROI_CONFIG)
                    break
                else:
                    print('[HINT] 尚未框選 ROI')
            elif k in (ord('r'),ord('R')):  # 重設
                rect_px = None

    finally:
        try:
            if mode == 'rs' and dev is not None:
                dev.stop()
        except Exception:
            pass
        try:
            if mode == 'cv' and dev is not None:
                dev.release()
        except Exception:
            pass
        cv2.destroyAllWindows()

if __name__ == '__main__':
    main()

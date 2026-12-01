import cv2
import numpy as np
import mediapipe as mp
import pyrealsense2 as rs
import torch
from efficientnet_pytorch import EfficientNet
from torchvision import transforms
from PIL import Image
import pyttsx3
import time
import threading
import os
import uuid
import mysql.connector
from datetime import datetime
from dotenv import load_dotenv
load_dotenv()

db_config = {
    "host": os.getenv("DB_HOST"),
    "user": os.getenv("DB_USER"),
    "password": os.getenv("DB_PASSWORD"),
    "database": os.getenv("DB_NAME"),
    "port": int(os.getenv("PORT", 33067))
}

# 參數設定
DEVICE = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
NUM_CLASSES = 5
IMG_SIZE = 256
CLASS_NAMES = ['left_sacrum_wrong', 'left_sacrum_correct', 'right_sacrum_wrong', 'right_sacrum_correct', 'supine']

# TTS 初始化
tts_engine = pyttsx3.init()
tts_engine.setProperty('rate', 170)
voices = tts_engine.getProperty('voices')
for v in voices:
    if 'en' in v.id.lower():
        tts_engine.setProperty('voice', v.id)
        break

# 全域變數控制語音狀態
is_speaking = False
last_spoken_text = ""
last_speak_time = 0
SPEAK_COOLDOWN = 2  # 秒，避免連續播報重複文字

def speak_async(text):
    global is_speaking, last_spoken_text, last_speak_time
    current_time = time.time()
    if is_speaking or (text == last_spoken_text and (current_time - last_speak_time) < SPEAK_COOLDOWN):
        return
    def run():
        global is_speaking, last_spoken_text, last_speak_time
        is_speaking = True
        tts_engine.say(text)
        tts_engine.runAndWait()
        last_spoken_text = text
        last_speak_time = time.time()
        is_speaking = False
    threading.Thread(target=run, daemon=True).start()

# 載入模型
model = EfficientNet.from_pretrained('efficientnet-b0', num_classes=NUM_CLASSES)
MODEL_PATH = os.path.join(os.path.dirname(__file__), "model.pth")
model.load_state_dict(torch.load(MODEL_PATH, map_location=DEVICE))
model.to(DEVICE)
model.eval()

# Mediapipe骨架初始化
mp_pose = mp.solutions.pose
pose = mp_pose.Pose(static_image_mode=False, min_detection_confidence=0.5, min_tracking_confidence=0.5)

# RealSense pipeline設定
pipeline = rs.pipeline()
config = rs.config()
config.enable_stream(rs.stream.depth, 848, 480, rs.format.z16, 30)
config.enable_stream(rs.stream.color, 848, 480, rs.format.bgr8, 30)
pipeline.start(config)

# 預處理transform
transform = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize(mean=[0.485, 0.456, 0.406],
                         std=[0.229, 0.224, 0.225])
])

def get_roi_bounds(points, margin_x=50, margin_y=50, img_w=848, img_h=480):
    x_vals = [p[0] for p in points]
    y_vals = [p[1] for p in points]
    x_min = max(min(x_vals) - margin_x, 0)
    x_max = min(max(x_vals) + margin_x, img_w)
    y_min = max(min(y_vals) - margin_y, 0)
    y_max = min(max(y_vals) + margin_y, img_h)
    return int(x_min), int(x_max), int(y_min), int(y_max)

def preprocess_depth_roi(depth_roi):
    depth_filtered = cv2.medianBlur(depth_roi, 5)
    mask_zero = (depth_filtered == 0)
    if np.any(~mask_zero):
        depth_filtered[mask_zero] = np.median(depth_filtered[~mask_zero])
    else:
        depth_filtered[:] = 0
    valid_pixels = depth_filtered[depth_filtered > 0]
    if valid_pixels.size > 0:
        p5, p95 = np.percentile(valid_pixels, 5), np.percentile(valid_pixels, 95)
        clipped = np.clip(depth_filtered, p5, p95)
        inverted = p95 - clipped
        depth_gray = cv2.normalize(inverted, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
    else:
        depth_gray = np.zeros_like(depth_filtered, dtype=np.uint8)
    return depth_gray

def predict_depth_roi(depth_gray):
    img_3ch = np.stack([depth_gray]*3, axis=2)
    img_pil = Image.fromarray(img_3ch)
    input_tensor = transform(img_pil).unsqueeze(0).to(DEVICE)
    with torch.no_grad():
        outputs = model(input_tensor)
        probs = torch.softmax(outputs, dim=1)
        conf, pred = torch.max(probs, 1)
    return CLASS_NAMES[pred.item()], conf.item()

def draw_label(img, text, pos, bg_color=(0, 128, 0), text_color=(255, 255, 255), font_scale=1.0, thickness=2):
    font = cv2.FONT_HERSHEY_SIMPLEX
    (w, h), _ = cv2.getTextSize(text, font, font_scale, thickness)
    x, y = pos
    overlay = img.copy()
    cv2.rectangle(overlay, (x, y - h - 10), (x + w + 10, y + 5), bg_color, -1)
    alpha = 0.6
    cv2.addWeighted(overlay, alpha, img, 1 - alpha, 0, img)
    cv2.putText(img, text, (x + 5, y - 5), font, font_scale, text_color, thickness, cv2.LINE_AA)

prev_time = time.time()

# 載入人臉分類器（OpenCV 內建）
face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')

def blur_faces(image):
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    faces = face_cascade.detectMultiScale(gray, scaleFactor=1.3, minNeighbors=5)

    for (x, y, w, h) in faces:
        face_roi = image[y:y+h, x:x+w]
        face_blur = cv2.GaussianBlur(face_roi, (99, 99), 30)  # 模糊強度可調
        image[y:y+h, x:x+w] = face_blur

    return image

def save_image_and_insert_to_db(rgb_img, depth_img, posture, sacrum_status, heel_status, patient_id=None):
    scan_id = str(uuid.uuid4())
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    os.makedirs("images/rgb", exist_ok=True)
    os.makedirs("images/depth", exist_ok=True)

    rgb_path = f"images/rgb/{ts}_{scan_id[:8]}.jpg"
    depth_path = f"images/depth/{ts}_{scan_id[:8]}.png"
    cv2.imwrite(rgb_path, rgb_img)
    cv2.imwrite(depth_path, depth_img)

    conn = mysql.connector.connect(**db_config)
    c = conn.cursor()
    c.execute("""
      INSERT INTO Scans
        (scan_id, patient_id, scan_file_path, depth_image_path,
         posture, sacrum_status, heel_status)
      VALUES (%s,%s,%s,%s,%s,%s,%s)
    """, (scan_id, patient_id, rgb_path, depth_path,
          posture, sacrum_status, heel_status))
    conn.commit()
    c.close()
    conn.close()
    print("[INFO] 資料儲存完成")


try:
    while True:
        frames = pipeline.wait_for_frames()
        dframe = frames.get_depth_frame()
        cframe = frames.get_color_frame()
        if not dframe or not cframe:
            continue

        depth_img = np.asanyarray(dframe.get_data())
        color_img = np.asanyarray(cframe.get_data())
        # 對 color_img 套用人臉模糊
        color_img = blur_faces(color_img)
        h, w = color_img.shape[:2]
        rgb_img = cv2.cvtColor(color_img, cv2.COLOR_BGR2RGB)

        results = pose.process(rgb_img)

        curr_time = time.time()
        fps = 1 / (curr_time - prev_time)
        prev_time = curr_time

        if not results.pose_landmarks:
            cv2.putText(color_img, "No pose detected", (30, 50), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 0, 255), 2)
            draw_label(color_img, f"FPS: {fps:.1f}", (w - 150, 30), bg_color=(0,0,0))
            cv2.imshow("RealSense Depth Pose", color_img)
            depth_color = cv2.applyColorMap(np.zeros((IMG_SIZE, IMG_SIZE), dtype=np.uint8), cv2.COLORMAP_JET)
            cv2.imshow("Depth ROI", depth_color)

            key = cv2.waitKey(1) & 0xFF
            if key == 27:
                break
            elif key == 32:  # 空白鍵無人播報
                speak_async("No pose detected")
            elif key == ord('s'):
                sac_mode, conf = predict_depth_roi(depth_resized)
                # 拆解姿勢與薦骨狀態
                posture = 'supine' if sac_mode == 'supine' else ('left' if 'left' in sac_mode else 'right')

                # supine 一律為 correct
                if posture == 'supine':
                    sacrum_status = 'correct'
                else:
                    sacrum_status = 'correct' if 'correct' in sac_mode else 'wrong'
                
                heel_status = 'correct'  # 暫時將足跟判為correct

                save_image_and_insert_to_db(
                    rgb_img=color_img.copy(),
                    depth_img=depth_resized,
                    posture=posture,
                    sacrum_status=sacrum_status,
                    heel_status=heel_status,
                    patient_id="P001"
                )
                speak_async("已儲存並記錄至資料庫")
            continue

        lm = results.pose_landmarks.landmark
        def px(idx): return int(lm[idx].x * w), int(lm[idx].y * h)

        keypoints = [
            px(mp_pose.PoseLandmark.LEFT_SHOULDER.value),
            px(mp_pose.PoseLandmark.RIGHT_SHOULDER.value),
            px(mp_pose.PoseLandmark.LEFT_HIP.value),
            px(mp_pose.PoseLandmark.RIGHT_HIP.value)
        ]

        x_min, x_max, y_min, y_max = get_roi_bounds(keypoints, margin_x=50, margin_y=50, img_w=w, img_h=h)

        roi_depth = depth_img[y_min:y_max, x_min:x_max]
        depth_gray = preprocess_depth_roi(roi_depth)
        depth_resized = cv2.resize(depth_gray, (IMG_SIZE, IMG_SIZE), interpolation=cv2.INTER_AREA)

        pred_class, confidence = predict_depth_roi(depth_resized)

        # 畫框
        cv2.rectangle(color_img, (x_min, y_min), (x_max, y_max), (0, 255, 128), 3)

        # 標籤放右下角
        label_text = f"{pred_class} ({confidence*100:.1f}%)"
        label_pos = (x_max - 10 - cv2.getTextSize(label_text, cv2.FONT_HERSHEY_SIMPLEX, 1.0, 2)[0][0], y_max - 10)
        draw_label(color_img, label_text, label_pos)

        # 顯示FPS
        fps_text = f"FPS: {fps:.1f}"
        draw_label(color_img, fps_text, (10, 30), bg_color=(0, 0, 0))

        cv2.imshow("RealSense Depth Pose", color_img)
        cv2.imshow("Depth ROI", depth_resized)

        key = cv2.waitKey(1) & 0xFF
        if key == 27:  # ESC離開
            break
        elif key == 32:  
            clean_class = pred_class.replace('_', ' ')
            speak_async(f"目前患者的姿勢是 {clean_class}")

finally:
    pipeline.stop()
    cv2.destroyAllWindows()
import os
import uuid
import cv2
import torch
import numpy as np
from PIL import Image
import mysql.connector
from torchvision import transforms
from efficientnet_pytorch import EfficientNet
from datetime import datetime
from dotenv import load_dotenv
from Crypto.Cipher import AES # type: ignore
from Crypto.Random import get_random_bytes # type: ignore
from Crypto.Util.Padding import pad, unpad # type: ignore

load_dotenv()

# MySQL 連線設定
db_config = {
    "host": os.getenv("DB_HOST"),
    "user": os.getenv("DB_USER"),
    "password": os.getenv("DB_PASSWORD"),
    "database": os.getenv("DB_NAME"),
    "port": int(os.getenv("PORT", 33067))
}

# 模型與預處理設定
DEVICE = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
IMG_SIZE = 256
NUM_CLASSES = 5
CLASS_NAMES = ['left_sacrum_wrong', 'left_sacrum_correct', 'right_sacrum_wrong', 'right_sacrum_correct', 'supine']

transform = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize(mean=[0.485, 0.456, 0.406],
                         std=[0.229, 0.224, 0.225])
])

model = EfficientNet.from_pretrained('efficientnet-b0', num_classes=NUM_CLASSES)
MODEL_PATH = os.path.join(os.path.dirname(__file__), "efficientnet_depth_model.pth")
model.load_state_dict(torch.load(MODEL_PATH, map_location=DEVICE))
model.to(DEVICE)
model.eval()

def encrypt_image(img_path, save_path, key):
    with open(img_path, 'rb') as f:
        data = f.read()

    cipher = AES.new(key, AES.MODE_CBC)
    ct_bytes = cipher.encrypt(pad(data, AES.block_size))

    with open(save_path, 'wb') as f:
        f.write(cipher.iv + ct_bytes)  # 儲存 IV + 加密資料

def decrypt_image(enc_path, save_path, key):
    with open(enc_path, 'rb') as f:
        iv = f.read(16)
        ct = f.read()

    cipher = AES.new(key, AES.MODE_CBC, iv)
    pt = unpad(cipher.decrypt(ct), AES.block_size)

    with open(save_path, 'wb') as f:
        f.write(pt)

# 推論函式
def predict_depth(depth_path):
    depth_gray = cv2.imread(depth_path, cv2.IMREAD_GRAYSCALE)
    if depth_gray is None:
        print(f"[ERROR] 無法讀取圖片：{depth_path}")
        return None, None

    img_3ch = np.stack([depth_gray]*3, axis=2)
    img_pil = Image.fromarray(img_3ch)
    input_tensor = transform(img_pil).unsqueeze(0).to(DEVICE)
    with torch.no_grad():
        outputs = model(input_tensor)
        probs = torch.softmax(outputs, dim=1)
        conf, pred = torch.max(probs, 1)
    return CLASS_NAMES[pred.item()], conf.item()

# 資料寫入函式
def insert_to_db(depth_path, posture, sacrum_status, heel_status="correct", patient_id="P001"):
    scan_id = str(uuid.uuid4())
    # 加密圖片
    aes_key = b'I_Do_Not_Want_To_Work_Very__Much'
    name, ext = os.path.splitext(depth_path)
    depth_enc_path = name + "_enc" + ext
    encrypt_image(depth_path, depth_enc_path, aes_key)

    # 刪除原始未加密圖（如果不想留明文）
    os.remove(depth_path)
    conn = mysql.connector.connect(**db_config)
    c = conn.cursor()
    c.execute("""
      INSERT INTO Scans
        (scan_id, patient_id, depth_image_path, posture, sacrum_status, heel_status)
      VALUES (%s, %s, %s, %s, %s, %s)
    """, (scan_id, patient_id, depth_enc_path, posture, sacrum_status, heel_status))
    conn.commit()
    c.close()
    conn.close()
    print(f"[INFO] 已儲存結果到資料庫: {depth_path}")


# 主流程
depth_dir = "depth"
for fname in os.listdir(depth_dir):
    if fname.lower().endswith(".png"):
        fpath = os.path.join(depth_dir, fname)
        pred_class, conf = predict_depth(fpath)
        if pred_class:
            # 拆解姿勢與薦骨狀態
            posture = 'supine' if pred_class == 'supine' else ('left' if 'left' in pred_class else 'right')

            # supine 一律為 correct
            if posture == 'supine':
                sacrum_status = 'correct'
            else:
                sacrum_status = 'correct' if 'correct' in pred_class else 'wrong'
            insert_to_db(fpath, posture, sacrum_status)

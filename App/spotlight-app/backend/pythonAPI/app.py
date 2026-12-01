from flask import Flask, request, jsonify # type: ignore
from datetime import datetime
import mysql.connector
import os
from dotenv import load_dotenv

load_dotenv()
app = Flask(__name__)

db_config = {
    "host": os.getenv("DB_HOST"),
    "user": os.getenv("DB_USER"),
    "password": os.getenv("DB_PASSWORD"),
    "database": os.getenv("DB_NAME"),
    "port": int(os.getenv("PORT", 33067))
}

@app.route("/api/v1/posture-events", methods=["POST"])
def insert_posture_event():
    data = request.get_json()

    if not data or "save_reason" not in data:
        return jsonify({"error": "缺少必要欄位 save_reason"}), 400

    try:
        # 解析與格式化時間欄位
        ts = data.get("timestamp_iso") or datetime.utcnow().isoformat()
        ts = ts.replace("Z", "")  # 處理末尾 Z
        scan_time = datetime.fromisoformat(ts)

        # 欄位準備
        save_reason = data["save_reason"]
        sacrum_class = data.get("sacrum_class")
        heel_class = data.get("heel_class")
        sacrum_conf = data.get("sacrum_confidence")
        heel_conf = data.get("heel_confidence")
        camera_serial = data.get("camera_serial")

        # 寫入資料庫
        conn = mysql.connector.connect(**db_config)
        cursor = conn.cursor()

        cursor.execute("""
            INSERT INTO posture_events (
                scan_time, save_reason,
                sacrum_class, heel_class,
                sacrum_confidence, heel_confidence,
                camera_serial
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            scan_time,
            save_reason,
            sacrum_class,
            heel_class,
            sacrum_conf,
            heel_conf,
            camera_serial
        ))

        conn.commit()
        inserted_id = cursor.lastrowid
        cursor.close()
        conn.close()

        return jsonify({"message": "資料成功寫入", "id": inserted_id}), 200

    except Exception as e:
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8000, debug=True, use_reloader=False)

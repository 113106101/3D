require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const mysql = require("mysql2/promise");
const bcrypt = require("bcrypt");
const CryptoJS = require("crypto-js");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const moment = require("moment");
const bodyParser  = require("body-parser");
const cron = require("node-cron");
const { sendNotification } = require("./notifications.js");
const axios = require("axios");
const app = express();
const PORT = Number(process.env.PORT || 5000); // HTTP 伺服器埠
const api = process.env.API;
const api_key = process.env.API_KEY;
const dayjs = require("dayjs");
const utc = require("dayjs/plugin/utc.js");
const timezone = require("dayjs/plugin/timezone.js");
dayjs.extend(utc);
dayjs.extend(timezone);
let lastEventTime = null;

// ========= 通用中介層 ========= //
app.use(cors());
app.use(express.json());
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// ========= AES-256 加密 ========= //
const SECRET_KEY = process.env.SECRET_KEY; // 32 bytes for AES-256
const IV = CryptoJS.enc.Utf8.parse(process.env.IV); // 16 bytes
const TAIPEI = "Asia/Taipei";

function encrypt(text) {
  const key = CryptoJS.enc.Utf8.parse(SECRET_KEY);
  const encrypted = CryptoJS.AES.encrypt(String(text).trim(), key, { iv: IV, mode: CryptoJS.mode.CBC });
  return encrypted.toString();
}
function decrypt(encryptedText) {
  const key = CryptoJS.enc.Utf8.parse(SECRET_KEY);
  try {
    const decrypted = CryptoJS.AES.decrypt(String(encryptedText), key, { iv: IV, mode: CryptoJS.mode.CBC });
    return decrypted.toString(CryptoJS.enc.Utf8);
  } catch (e) {
    return String(encryptedText);
  }
}
function isEncrypted(user_id) { return String(user_id).length > 15; }

// ========= MySQL 連線池 ========= //
// 注意：這裡用 DB_PORT 連資料庫，避免和 HTTP 的 PORT 混淆
const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT || 3306),
  connectionLimit: 10,
  timezone: "+08:00",
});

app.get("/", (_req, res) => res.send("伺服器運行中..."));

// ========= Posture Events（你需要的兩個端點） ========= //
// 記憶體 + 落地到 uploads/<id>/；若資料庫有表也嘗試寫入，但失敗不會阻擋流程
const eventsMem = new Map();
let nextEventId = 1;
const UPLOAD_ROOT = path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOAD_ROOT)) fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

// 上傳儲存策略（依事件 id 分資料夾）
const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const id = req.params.id || "tmp";
    const folder = path.join(UPLOAD_ROOT, String(id));
    if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
    cb(null, folder);
  },
  filename: (_req, file, cb) => cb(null, file.originalname),
});
const upload = multer({ storage });

// 建立事件：POST /posture-events
app.post("/posture-events", async (req, res) => {
  const payload = req.body || {};
  const id = nextEventId++;
  const record = { id, ...payload, created_at: new Date().toISOString() };
  eventsMem.set(id, record);

  // 落地 JSON 檔便於檢查
  const folder = path.join(UPLOAD_ROOT, String(id));
  if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "event.json"), JSON.stringify(record, null, 2), "utf-8");

  // 嘗試寫入資料庫（可選）——如果沒有對應資料表不會影響流程
  try {
    await db.query(
      `INSERT INTO posture_events (
        scan_time, sacrum_class_raw, posture_position, sacrum_protection,
        sacrum_confidence, heel_class, heel_confidence, analysis_elapsed_seconds,
        camera_serial, camera_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        payload.scan_time || null,
        payload.sacrum_class_raw || null,
        payload.posture_position || null,
        payload.sacrum_protection || null,
        payload.sacrum_confidence ?? null,
        payload.heel_class || null,
        payload.heel_confidence ?? null,
        payload.analysis_elapsed_seconds ?? null,
        payload.camera_serial || null,
        payload.camera_name || null,
      ]
    );
  } catch (e) {
    console.warn("[posture-events] DB insert skipped:", e.message);
  }

  return res.json({ id });
});

// 上傳圖片：POST /posture-events/:id/images
app.post(
  "/posture-events/:id/images",
  upload.fields([
    { name: "rgb_raw", maxCount: 1 },
    { name: "rgb_annotated", maxCount: 1 },
    { name: "sacrum_depth", maxCount: 1 },
    { name: "heel_depth", maxCount: 1 },
  ]),
  (req, res) => {
    const id = Number(req.params.id);
    if (!eventsMem.has(id)) return res.status(404).json({ error: "event id not found" });
    const saved = {
      event_id: id,
      files: Object.fromEntries(
        Object.entries(req.files || {}).map(([k, v]) => [k, v.map((f) => f.filename)])
      ),
    };
    const folder = path.join(UPLOAD_ROOT, String(id));
    fs.writeFileSync(path.join(folder, "uploads_index.json"), JSON.stringify(saved, null, 2), "utf-8");
    return res.json({ ok: true, ...saved });
  }
);

// ——— 註冊 ——— //
app.post("/register", async (req, res) => {
  try {
    const { user_id, jobNumber, name, role, nurse_id, email, password } = req.body;

    // 驗證身分證字號格式
    const idRegex = /^[A-Z][12][0-9]{8}$/;
    if (!idRegex.test(user_id)) {
      return res.status(400).json({ message: "身分證字號 格式不正確" });
    }

    // 取得 JobNumber 表所有資料
    const [jobRows] = await db.query("SELECT job_number, user_id FROM JobNumber");

    let matchedRow = null;

    for (const row of jobRows) {
      const decryptedJob = decrypt(row.job_number);
      const decryptedUserId = decrypt(row.user_id);

      if (decryptedJob === jobNumber.trim()) {
        matchedRow = row; // 找到該工號
        break;
      }
    }

    if (!matchedRow) {
      return res.status(400).json({ message: "工號 不存在" });
    }

    // 驗證該工號是否綁定正確的 user_id
    const decryptedMatchedUserId = decrypt(matchedRow.user_id);
    if (decryptedMatchedUserId !== user_id.trim()) {
      return res.status(400).json({ message: "工號 與 身分證字號 未綁定" });
    }

    const encryptedJob = matchedRow.job_number;

    // 檢查工號是否已被使用於 Users
    const [usedJob] = await db.query("SELECT * FROM Users WHERE job_number = ?", [encryptedJob]);
    if (usedJob.length > 0) {
      return res.status(400).json({ message: "工號 已被使用" });
    }

    // 檢查是否已有相同 user_id 或 nurse_id 的帳號
    const [existingUsers] = await db.query(
      "SELECT * FROM Users WHERE nurse_id = ? OR user_id = ?",
      [nurse_id, encrypt(user_id)]
    );
    if (existingUsers.length > 0) {
      return res.status(400).json({ message: "身分證字號 或 護理師ID 已存在" });
    }

    // 加密與寫入資料庫
    const hashedPassword = await bcrypt.hash(password, 10);
    const encryptedUserId = encrypt(user_id);
    const now = dayjs().tz(TAIPEI).format("YYYY-MM-DD HH:mm:ss");

    await db.query(
      `INSERT INTO Users 
       (user_id, job_number, name, role, nurse_id, email, password_hash, create_at, update_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [encryptedUserId, encryptedJob, name, role, nurse_id, email, hashedPassword, now, now]
    );

    return res.status(201).json({ message: "註冊成功" });
  } catch (error) {
    console.error("伺服器錯誤:", error.message);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 登入 ——— //
app.post("/login", async (req, res) => {
  const { user_id, password } = req.body;
  try {
    const encryptedUserId = encrypt(user_id.trim());
    const [rows] = await db.query("SELECT * FROM Users WHERE user_id = ?", [encryptedUserId]);
    if (rows.length === 0) return res.status(401).json({ message: "帳號或密碼錯誤" });
    const user = rows[0];
    const isMatch = await bcrypt.compare(password, String(user.password_hash || ""));
    if (!isMatch) return res.status(401).json({ message: "帳號或密碼錯誤" });
    return res.json({
      user_id,
      nurse_id: user.nurse_id,
      name: user.name,
      role: user.role,
      email: user.email,
      isTempPassword: user.is_temp_password,
    });
  } catch (error) {
    console.error("登入錯誤:", error.message);
    return res.status(500).json({ message: "伺服器錯誤", error: error.message });
  }
});

// ——— 載入所有使用者(管理者端) ——— //
app.get("/users", async (_req, res) => {
  try {
    const [rows] = await db.query("SELECT user_id, nurse_id, name, role, email FROM Users");
    const decryptedUsers = rows.map((u) => ({
      user_id: decrypt(u.user_id),
      nurse_id: u.nurse_id,
      name: u.name,
      role: u.role,
      email: u.email,
    }));
    return res.json(decryptedUsers);
  } catch (error) {
    return res.status(500).json({ message: "無法載入使用者", error: error.message });
  }
});

// ——— 搜尋使用者 ——— //
app.get("/users/search", async (req, res) => {
  try {
    const { keyword } = req.query;
    if (!keyword) return res.status(400).json({ message: "請輸入搜尋關鍵字" });
    const [rows] = await db.query("SELECT * FROM Users");
    const result = rows
      .map((row) => ({ ...row, user_id: decrypt(row.user_id) }))
      .filter((user) =>
        String(user.nurse_id).includes(keyword) ||
        String(user.name).includes(keyword) ||
        String(user.email).includes(keyword)
      );
    if (result.length === 0) return res.status(404).json({ message: "未找到使用者資料" });
    return res.json(result);
  } catch (error) {
    console.error("搜尋使用者錯誤：", error);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 載入單一使用者(一般護理師) ——— //
app.get("/user/:user_id", async (req, res) => {
  const { user_id } = req.params;
  const user_idToQuery = isEncrypted(user_id) ? user_id : encrypt(user_id.trim());
  try {
    const [rows] = await db.query(
      "SELECT user_id, name, role, nurse_id, email FROM Users WHERE user_id = ?",
      [user_idToQuery]
    );
    if (rows.length === 0) return res.status(404).json({ message: "使用者不存在" });
    const user = rows[0];
    return res.json({
      user_id: decrypt(user.user_id),
      name: user.name,
      role: user.role,
      nurse_id: user.nurse_id,
      email: user.email,
    });
  } catch (error) {
    return res.status(500).json({ message: "伺服器錯誤", error: error.message });
  }
});

// ——— 使用者資料更新 ——— //
app.put("/user/:user_id", async (req, res) => {
  const { user_id } = req.params;
  const { fullName, position, email, update_at } = req.body;
  const encryptedUserId = isEncrypted(user_id) ? user_id : encrypt(String(user_id).trim());
  try {
    const updateTime = dayjs().tz(TAIPEI).format("YYYY-MM-DD HH:mm:ss");
    const [result] = await db.query(
      "UPDATE Users SET name = ?, role = ?, email = ?, update_at = ? WHERE user_id = ?",
      [fullName, position, email, updateTime, encryptedUserId]
    );
    if (result.affectedRows === 0) return res.status(404).json({ message: "使用者不存在或更新失敗" });
    return res.json({ message: "資料更新成功" });
  } catch (error) {
    return res.status(500).json({ message: "伺服器錯誤", error: error.message });
  }
});

// ——— 刪除使用者 ——— //
app.delete("/user/:nurse_id", async (req, res) => {
  const { nurse_id } = req.params;
  try {
    const [rows] = await db.query("SELECT user_id FROM Users WHERE nurse_id = ?", [nurse_id]);
    if (rows.length === 0) return res.status(404).json({ message: "找不到使用者" });
    const user_id = rows[0].user_id;
    await db.query("DELETE FROM Permissions WHERE nurse_id = ?", [nurse_id]);
    await db.query("DELETE FROM Users WHERE user_id = ?", [user_id]);
    return res.json({ message: "使用者與權限資料已刪除" });
  } catch (error) {
    console.error("刪除錯誤：", error);
    return res.status(500).json({ message: "伺服器錯誤" });
  }
});

// ——— 綁定使用者工號&身分證字號 ——— //
app.post("/job-numbers", async (req, res) => {
  const { jobNumbers, user_id } = req.body;

  if (!jobNumbers || typeof jobNumbers !== "string" || jobNumbers.trim() === "") {
    return res.status(400).json({ message: "請提供 工號" });
  }
  if (!user_id || typeof user_id !== "string") {
    return res.status(400).json({ message: "請提供 身分證字號" });
  }

  const userIdPattern = /^[A-Z][12][0-9]{8}$/;
  if (!userIdPattern.test(user_id.trim())) {
    return res.status(400).json({ message: "身分證字號 格式不正確" });
  }

  const cleanNum = jobNumbers.trim();
  const encryptedNum = encrypt(cleanNum);
  const encryptedUserId = encrypt(user_id.trim());

  try {
    const conn = await db.getConnection();
    await conn.beginTransaction();

    // 檢查該 user_id 是否已綁定工號
    const [existingUserRows] = await conn.query(
      "SELECT * FROM JobNumber WHERE user_id = ?",
      [encryptedUserId]
    );

    if (existingUserRows.length > 0) {
      await conn.rollback();
      conn.release();
      return res.status(400).json({
        message: `使用者 ${user_id} 已綁定工號，請勿重複新增`,
      });
    }

    // 檢查工號是否已存在
    const [rows] = await conn.query(
      "SELECT * FROM JobNumber WHERE job_number = ?",
      [encryptedNum]
    );

    if (rows.length > 0) {
      await conn.rollback();
      conn.release();
      return res.status(400).json({
        message: `工號 ${cleanNum} 已被使用`,
      });
    }

    // 寫入資料表 (工號 + user_id)
    await conn.query(
      "INSERT INTO JobNumber (job_number, user_id) VALUES (?, ?)",
      [encryptedNum, encryptedUserId]
    );

    await conn.commit();
    conn.release();

    res.json({
      message: `工號 ${cleanNum} 新增成功 (已加密存儲)`,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "新增工號失敗", error: err.message });
  }
});

// ——— 權限查詢 ——— //
app.get("/permissions/:nurse_id", async (req, res) => {
  const { nurse_id } = req.params;
  try {
    const [rows] = await db.execute(
      "SELECT can_modify FROM Permissions WHERE nurse_id = ? ORDER BY updated_at DESC LIMIT 1",
      [nurse_id]
    );
    if (rows.length === 0) return res.status(404).json({ message: "查無權限紀錄" });
    return res.json(rows[0]);
  } catch (err) {
    console.error("權限查詢失敗", err);
    return res.status(500).json({ message: "伺服器錯誤" });
  }
});

// ——— 權限修改 ——— //
app.put("/permissions/:nurse_id", async (req, res) => {
  const { nurse_id } = req.params;
  const { can_modify, updated_by } = req.body;
  if (typeof can_modify !== "boolean" || !updated_by) return res.status(400).json({ message: "參數錯誤" });
  try {
    const now = new Date();
    const [existing] = await db.execute(
      "SELECT * FROM Permissions WHERE nurse_id = ? ORDER BY updated_at DESC LIMIT 1",
      [nurse_id]
    );
    if (existing.length > 0) {
      await db.execute(
        "UPDATE Permissions SET can_modify = ?, updated_by = ?, updated_at = ? WHERE nurse_id = ?",
        [can_modify, updated_by, now, nurse_id]
      );
    } else {
      await db.execute(
        "INSERT INTO Permissions (nurse_id, can_modify, updated_by, updated_at) VALUES (?, ?, ?, ?)",
        [nurse_id, can_modify, updated_by, now]
      );
    }
    return res.json({ message: "權限更新成功" });
  } catch (err) {
    console.error("權限更新失敗:", err);
    return res.status(500).json({ message: "伺服器錯誤" });
  }
});

// ——— 忘記密碼 ——— //
app.post("/forget-password", async (req, res) => {
  const { email } = req.body;
  try {
    const trimmedEmail = String(email).trim();
    const [users] = await db.query("SELECT * FROM Users WHERE LOWER(email) = LOWER(?)", [trimmedEmail]);
    if (users.length === 0) return res.status(404).json({ message: "查無此 Email" });

    const user = users[0];
    const tempPassword = crypto.randomBytes(9).toString("base64").slice(0, Math.floor(Math.random() * 3) + 10);
    const hashedPassword = await bcrypt.hash(tempPassword, 10);
    await db.query(
      "UPDATE Users SET password_hash = ?, is_temp_password = 1, update_at = NOW() WHERE email = ?",
      [hashedPassword, trimmedEmail]
    );

    // 設定一小時後自動讓臨時密碼失效
    setTimeout(async () => {
      try {
        const randomPassword = crypto.randomBytes(9).toString("base64").slice(0, Math.floor(Math.random() * 3) + 10);
        const randomHashed = await bcrypt.hash(randomPassword, 10);
        await db.query(
          "UPDATE Users SET password_hash = ?, is_temp_password = 0, update_at = NOW() WHERE email = ?",
          [randomHashed, trimmedEmail]
        );
      } catch (e) {
        console.error("臨時密碼過期處理失敗:", e.message);
      }
    }, 60 * 60 * 1000);

    const expireTime = new Date(Date.now() + 60 * 60 * 1000);
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
    });
    await transporter.sendMail({
      from: `"病人擺位辨識 系統" <${process.env.EMAIL_USER}>`,
      to: trimmedEmail,
      subject: "臨時密碼通知",
      html: `
        <p>您好，${user.name}：</p>
        <p>您申請了密碼重設，以下是您的臨時密碼（請盡快登入並修改密碼）：</p>
        <h3>${tempPassword}</h3>
        <p><strong>此臨時密碼將於 ${expireTime.toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })} 失效</strong>，失效後必須重新申請。</p>
        <p>若非您本人操作，請忽略此信。</p>
        <p>病人擺位辨識 系統</p>
      `,
    });
    return res.json({ message: "臨時密碼已寄出，請查收 Email" });
  } catch (error) {
    console.error("忘記密碼錯誤：", error);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 更改密碼 ——— //
app.post("/change-password", async (req, res) => {
  const { user_id, oldPassword, newPassword } = req.body;
  try {
    const encryptedUserId = encrypt(user_id);
    const [users] = await db.query("SELECT * FROM Users WHERE user_id = ?", [encryptedUserId]);
    if (users.length === 0) return res.status(404).json({ success: false, message: "使用者不存在" });
    const user = users[0];
    const isMatch = await bcrypt.compare(oldPassword, String(user.password_hash || ""));
    if (!isMatch) return res.status(400).json({ success: false, message: "舊密碼錯誤" });
    const newHashed = await bcrypt.hash(newPassword, 10);
    await db.query(
      "UPDATE Users SET password_hash = ?, is_temp_password = 0, update_at = CURRENT_TIMESTAMP WHERE user_id = ?",
      [newHashed, encryptedUserId]
    );
    return res.json({ success: true, message: "密碼更新成功" });
  } catch (error) {
    console.error("變更密碼錯誤：", error);
    return res.status(500).json({ success: false, message: "伺服器錯誤" });
  }
});

// ——— 建立患者資料 ——— //
app.post("/patients", async (req, res) => {
  try {
    const { patient_id, name, age, gender, bed_number, establish_date } = req.body;
    if (!patient_id || !name || !bed_number) return res.status(400).json({ message: "請填寫完整資訊" });
    const [existingPatients] = await db.query("SELECT * FROM Patients WHERE patient_id = ?", [patient_id]);
    if (existingPatients.length > 0) return res.status(409).json({ message: "患者ID 已存在" });

    const encryptedName = encrypt(name);
    const encryptedBedNumber = encrypt(bed_number);
    await db.query(
      "INSERT INTO Patients (patient_id, name, age, gender, bed_number, establish_date) VALUES (?, ?, ?, ?, ?, ?)",
      [patient_id, encryptedName, age, gender, encryptedBedNumber, establish_date]
    );
    return res.json({ message: "患者資料建立成功" });
  } catch (error) {
    console.error("建立患者失敗：", error);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 搜尋患者資料 ——— //
app.get("/patients/search", async (req, res) => {
  try {
    const { keyword } = req.query;
    if (!keyword) return res.status(400).json({ message: "請輸入搜尋關鍵字" });
    const [rows] = await db.query("SELECT * FROM Patients");
    const result = rows
      .map((row) => ({ ...row, name: decrypt(row.name), bed_number: decrypt(row.bed_number) }))
      .filter((p) =>
        String(p.patient_id).includes(keyword) || String(p.name).includes(keyword) || String(p.bed_number).includes(keyword)
      );
    if (result.length === 0) return res.status(404).json({ message: "未找到患者資料" });
    return res.json(result);
  } catch (error) {
    console.error("搜尋患者錯誤：", error);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 讀取患者資料 ——— //
app.get("/patients", async (_req, res) => {
  try {
    const [rows] = await db.query("SELECT patient_id, name, age, gender, bed_number FROM Patients");
    const result = rows.map((p) => ({
      patient_id: p.patient_id,
      name: decrypt(p.name),
      age: p.age,
      gender: p.gender,
      bed_number: decrypt(p.bed_number),
    }));
    return res.json(result);
  } catch (error) {
    console.error("讀取患者錯誤：", error);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 修改患者資料 ——— //
app.put("/patients/:patient_id", async (req, res) => {
  const { patient_id } = req.params;
  const { name, age, gender, bed_number } = req.body;
  try {
    await db.query(
      "UPDATE Patients SET name = ?, age = ?, gender = ?, bed_number = ? WHERE patient_id = ?",
      [encrypt(name), age, gender, encrypt(bed_number), patient_id]
    );
    return res.json({ message: "患者資料已更新" });
  } catch (error) {
    console.error("更新患者錯誤：", error);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 刪除患者資料 ——— //
app.delete("/patients/:patient_id", async (req, res) => {
  const { patient_id } = req.params;
  try {
    await db.query("DELETE FROM Patients WHERE patient_id = ?", [patient_id]);
    return res.json({ message: "患者已刪除" });
  } catch (error) {
    console.error("刪除患者錯誤：", error);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 排班管理 ——— //
async function idExists(table, column, value) {
  // 簡單驗證表格與欄位名稱，避免 SQL 注入
  const TABLES = { Users: ["nurse_id"], Patients: ["patient_id"] };
  if (!TABLES[table] || !TABLES[table].includes(column)) return false;
  const [rows] = await db.query(`SELECT 1 FROM ${table} WHERE ${column} = ? LIMIT 1`, [value]);
  return rows.length > 0;
}

// ——— 取得特定日期的所有排班 ——— //
app.get("/shifts", async (req, res) => {
  const { date } = req.query;
  if (!date) return res.status(400).json({ error: "缺少日期參數" });
  try {
    const [rows] = await db.query(
      `SELECT 
        s.shift_id, s.nurse_id, s.patient_id, 
        DATE_FORMAT(s.shift_start, '%Y-%m-%d %H:%i:%s') AS shift_start, 
        DATE_FORMAT(s.shift_end, '%Y-%m-%d %H:%i:%s') AS shift_end,
        p.bed_number
      FROM Shifts s
      JOIN Patients p ON s.patient_id = p.patient_id
      WHERE DATE(s.shift_start) = ?
      ORDER BY s.shift_start`,
      [date]
    );
    const result = rows.map((row) => ({
      shift_id: row.shift_id,
      nurse_id: row.nurse_id,
      patient_id: row.patient_id,
      shift_start: row.shift_start,
      shift_end: row.shift_end,
      bed_number: decrypt(row.bed_number),
    }));
    return res.json(result);
  } catch (err) {
    console.error("查詢排班錯誤：", err);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 批次建立排班 ——— //
app.post("/shifts/batch", async (req, res) => {
  const conn = await db.getConnection();
  try {
    const { nurse_id, patient_ids, shift_start, shift_end } = req.body;
    if (!nurse_id || !Array.isArray(patient_ids) || patient_ids.length === 0 || !shift_start || !shift_end) {
      return res.status(400).json({ error: "缺少必要欄位" });
    }
    await conn.beginTransaction();

    // 驗證護理師 ID 是否存在
    const nurseOk = await idExists("Users", "nurse_id", nurse_id);
    if (!nurseOk) return res.status(400).json({ message: "護理師 ID 不存在" });

    // 取得當天最大 shift_id，準備流水號
    const datePart = moment(shift_start).format("YYYYMMDD");
    const [maxRows] = await conn.query(
      "SELECT MAX(shift_id) AS maxId FROM Shifts WHERE shift_id LIKE ? FOR UPDATE",
      [`${datePart}%`]
    );
    let serial = 1;
    if (maxRows[0] && maxRows[0].maxId) serial = parseInt(String(maxRows[0].maxId).slice(-4), 10) + 1;

    // 逐一插入排班紀錄
    for (const pid of patient_ids) {
      const patientOk = await idExists("Patients", "patient_id", pid);
      if (!patientOk) {
        await conn.rollback();
        return res.status(400).json({ message: `病人 ID ${pid} 不存在` });
      }
      const shift_id = `${datePart}${String(serial).padStart(4, "0")}`;
      serial++;
      await conn.query(
        "INSERT INTO Shifts (shift_id, nurse_id, patient_id, shift_start, shift_end) VALUES (?, ?, ?, ?, ?)",
        [shift_id, nurse_id, pid, shift_start, shift_end]
      );
    }

    await conn.commit();
    return res.status(201).json({ message: "批次新增成功" });
  } catch (err) {
    await conn.rollback();
    console.error("批次新增錯誤：", err);
    return res.status(500).json({ error: "伺服器錯誤" });
  } finally {
    conn.release();
  }
});

// ——— 更新排班資料 ——— //
app.put("/shifts/:shift_id", async (req, res) => {
  try {
    const { shift_id } = req.params;
    const { nurse_id, patient_id, shift_start, shift_end } = req.body;

    if (nurse_id && !(await idExists("Users", "nurse_id", nurse_id))) return res.status(400).json({ message: "護理師 ID 不存在" });
    if (patient_id && !(await idExists("Patients", "patient_id", patient_id))) return res.status(400).json({ message: "病人 ID 不存在" });

    await db.query(
      "UPDATE Shifts SET nurse_id = ?, patient_id = ?, shift_start = ?, shift_end = ? WHERE shift_id = ?",
      [nurse_id, patient_id, shift_start, shift_end, shift_id]
    );
    return res.json({ message: "更新成功" });
  } catch (err) {
    console.error("更新排班錯誤：", err.message);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 刪除排班資料 ——— //
app.delete("/shifts/:shift_id", async (req, res) => {
  const { shift_id } = req.params;
  try {
    await db.query("DELETE FROM Shifts WHERE shift_id = ?", [shift_id]);
    return res.json({ message: "刪除成功" });
  } catch (err) {
    console.error("刪除排班錯誤：", err);
    return res.status(500).json({ error: "伺服器錯誤" });
  }
});

// ——— 取得特定護理師的排班 ——— //
app.get("/shifts/by-nurse/:nurse_id", async (req, res) => {
  const { nurse_id } = req.params;
  try {
    const [rows] = await db.execute("SELECT * FROM Shifts WHERE nurse_id = ?", [nurse_id]);
    return res.json(rows);
  } catch (error) {
    console.error("Error fetching shifts by nurse:", error);
    return res.status(500).json({ error: "Server error" });
  }
});

// ——— cameras API ——— //
app.get("/cameras", async (req, res) => {
  const { bed_number } = req.query;
  try {
    let sql = "SELECT camera_serial, bed_number FROM Cameras";
    const params = [];
    if (bed_number) {
      sql += " WHERE bed_number = ?";
      params.push(encrypt(bed_number));
    }
    const [rows] = await db.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error("❌ /cameras error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ——— records API ——— //
app.get("/records", async (req, res) => {
  const { camera_serial, start_date, end_date, limit = 20 } = req.query;
  try {
    let sql = `
      SELECT 
        id, DATE_FORMAT(created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
        sacrum_class, sacrum_side, heel_class,
        image_rel_annotated, image_rel_depth_panel, image_rel_raw,
        camera_serial
      FROM posture_records_new
    `;
    const params = [];

    if (camera_serial) {
      sql += " WHERE camera_serial = ?";
      params.push(camera_serial);
    }
    if (start_date) {
      sql += " AND created_at >= ?";
      params.push(start_date);
    }
    if (end_date) {
      sql += " AND created_at <= ?";
      params.push(end_date);
    }
    sql += " ORDER BY id DESC LIMIT ?";
    params.push(Math.min(Math.max(parseInt(limit), 1), 200));

    const [rows] = await db.query(sql, params);
    
    const decryptedRows = rows.map((r) => ({
      ...r,
      image_rel_annotated: r.image_rel_annotated ? decrypt(r.image_rel_annotated) : null,
      image_rel_depth_panel: r.image_rel_depth_panel ? decrypt(r.image_rel_depth_panel) : null,
      image_rel_raw: r.image_rel_raw ? decrypt(r.image_rel_raw) : null,
    }));

    res.json(decryptedRows);
  } catch (err) {
    console.error("❌ /records error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// ——— 床位拍攝 ——— //
app.post("/beds/:bed_number/shoot", async (req, res) => {
  const { bed_number } = req.params;

  try {
    // 先查出該 bed_number 的 camera_serial
    const [rows] = await db.query(
      "SELECT camera_serial FROM Cameras WHERE bed_number = ? LIMIT 1",
      [encrypt(bed_number)]
    );
    if (!rows.length) {
      return res.status(404).json({ error: "找不到相機" });
    }

    const camera_serial = rows[0].camera_serial;

    // 呼叫 gate API
    const resp = await axios.post(
      `${api}/gate/start`,
      { camera_serial },
      {
        headers: { "x-api-key": api_key },
        timeout: 5000,
      }
    );

    res.json({ success: true, camera_serial, gateResp: resp.data });
  } catch (err) {
    console.error("❌ 拍攝失敗:", err.message);
    res.status(500).json({ error: "拍攝失敗", detail: err.message });
  }
});


// ——— 取得事件紀錄 API ——— //
app.get("/events", async (req, res) => {
  const { nurse_id, bed_number, start_date, end_date } = req.query;

  try {
    const conn = await db.getConnection();

    let sql = `
      SELECT 
        DATE_FORMAT(e.event_time, '%Y-%m-%d %H:%i:%s') AS event_time,
        e.result,
        s.nurse_id,
        u.name AS nurse_name,
        p.bed_number
      FROM gate_events_new_simple e
      LEFT JOIN Cameras c ON e.camera_serial = c.camera_serial
      LEFT JOIN Patients p ON c.bed_number = p.bed_number
      LEFT JOIN Shifts s ON p.patient_id = s.patient_id 
          AND e.event_time BETWEEN s.shift_start AND s.shift_end
      LEFT JOIN Users u ON s.nurse_id = u.nurse_id
      WHERE 1=1
    `;

    const params = [];

    if (nurse_id) {
      sql += " AND s.nurse_id = ? ";
      params.push(nurse_id);
    }

    if (bed_number && bed_number !== "all") {
      const encryptedBed = encrypt(bed_number);
      sql += " AND p.bed_number = ? ";
      params.push(encryptedBed);
    }
    if (start_date) {
      const localStart = dayjs(start_date).tz("Asia/Taipei").format("YYYY-MM-DD HH:mm:ss");
      sql += " AND e.event_time >= ? ";
      params.push(localStart);
    }

    if (end_date) {
      const localEnd = dayjs(end_date).tz("Asia/Taipei").format("YYYY-MM-DD HH:mm:ss");
      sql += " AND e.event_time <= ? ";
      params.push(localEnd);
    }

    sql += " ORDER BY e.event_time DESC LIMIT 100";

    const [rows] = await conn.query(sql, params);
    conn.release();

    const formatted = rows.map((r) => ({
      event_time: r.event_time,
      result: r.result,
      nurse: r.nurse_name || "無",
      bed_number: r.bed_number ? decrypt(r.bed_number) : "未知",
    }));

    res.json(formatted);
  } catch (err) {
    console.error("❌ 查詢事件錯誤:", err);
    res.status(500).json({ error: "無法取得事件紀錄" });
  }
});

// ——— 取得所有床位 ——— //
app.get("/beds", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT DISTINCT bed_number FROM Patients ORDER BY bed_number");
    res.json(rows.map((r) => decrypt(r.bed_number))); // ✅ 解密
  } catch (err) {
    res.status(500).json({ error: "無法取得床位清單" });
  }
});

// ——— 取得所有護理師 ——— //
app.get("/get-users", async (req, res) => {
  try {
    const [rows] = await db.query("SELECT nurse_id, name FROM Users ORDER BY name");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: "無法取得護理師清單" });
  }
});

// ——— 儲存 Expo 推播 Token ——— //
app.post("/save-token", async (req, res) => {
  const { nurse_id, expo_token } = req.body;
  if (!nurse_id || !expo_token) return res.status(400).json({ message: "缺少參數" });

  try {
    await db.query(
      `UPDATE Users SET expo_token = ? WHERE nurse_id = ?`,
      [expo_token, nurse_id]
    );
    res.json({ message: "Token 儲存成功" });
  } catch (err) {
    console.error("儲存 token 失敗", err);
    res.status(500).json({ message: "伺服器錯誤" });
  }
});

// ——— 註冊推播 token ——— //
app.post("/api/register-token", async (req, res) => {
  const { nurseId, token } = req.body;
  try {
    await db.query("UPDATE Users SET push_token = ? WHERE nurse_id = ?", [token, nurseId]);
    res.json({ success: true });
  } catch (err) {
    console.error("❌ 註冊 token 失敗:", err);
    res.status(500).json({ error: "無法儲存推播 token" });
  }
});

//翻身提醒
//"分鐘 每小時 * * *"
cron.schedule("53 */1 * * *", async () => {
  try {
    // 當下時間
    const nowTaipei = dayjs().tz(TAIPEI).format("YYYY-MM-DD HH:mm:ss");

    // 查詢「當下時間內正在值班的護理師」以及「他們負責的病患」
    const [rows] = await db.query(
      `
      SELECT 
        s.nurse_id,
        u.push_token,
        p.patient_id,
        p.name AS enc_name,
        p.bed_number AS enc_bed
      FROM Shifts s
      JOIN Users u ON s.nurse_id = u.nurse_id
      JOIN Patients p ON s.patient_id = p.patient_id
      WHERE s.shift_start <= ? AND s.shift_end >= ?
      `,
      [nowTaipei, nowTaipei]
    );

    if (rows.length === 0) {
      console.log("⚠️ 當下沒有護理師在值班");
      return;
    }

    for (const row of rows) {
      const decryptedName = decrypt(row.enc_name);
      const decryptedBed = decrypt(row.enc_bed);

      if (!row.push_token) {
        console.log(`⚠️ 護士 ${row.nurse_id} 沒有註冊推播 token`);
        continue;
      }

      await sendNotification(
        "病人擺位辨識系統",
        `病床 ${decryptedBed} - ${decryptedName}，需要翻身。`,
        row.push_token
      );
    }
  } catch (err) {
    console.error("❌ 發送提醒時出錯:", err);
  }
});

//啟動攝影
//"分鐘 每小時 * * *"
cron.schedule("54 */1 * * *", async () => {
  try {
    const resp = await axios.post(`${api}/gate/start`, {}, {
      headers: { "x-api-key": api_key },
      timeout: 5000,
    });
  } catch (err) {
    console.error("❌ 呼叫失敗:", err.message);
  }
});

cron.schedule("*/1 * * * *", async () => { 
  function formatDateTime(date) {
    return dayjs(date).tz(TAIPEI).format("YYYY-MM-DD HH:mm:ss");
  }

  try {
    // 查詢最新事件（DESC 改成取最新）
    const [rows] = await db.query(
      `
      SELECT g.event_time, g.camera_serial, g.result, c.bed_number, p.patient_id, p.name AS enc_name
      FROM gate_events_new_simple g
      JOIN Cameras c ON g.camera_serial = c.camera_serial
      JOIN Patients p ON c.bed_number = p.bed_number
      ORDER BY g.event_time DESC
      LIMIT 1
      `
    );

    if (rows.length === 0) {
      console.log("⚠️ 沒有任何事件");
      return;
    }

    const event = rows[0];

    // 確認是不是新的事件（避免重複推播）
    if (lastEventTime && event.event_time <= lastEventTime) {
      return;
    }
    lastEventTime = event.event_time; // 更新最後處理時間

    // 解密資料
    const decryptedName = decrypt(event.enc_name);
    const bedNumber = decrypt(event.bed_number);

    // 找當班護士
    const nowTaipei = dayjs().tz(TAIPEI).format("YYYY-MM-DD HH:mm:ss");

    const [nurses] = await db.query(
      `
      SELECT u.nurse_id, u.push_token
      FROM Shifts s
      JOIN Users u ON s.nurse_id = u.nurse_id
      WHERE s.patient_id = ? 
        AND s.shift_start <= ? 
        AND s.shift_end >= ?
      `,
      [event.patient_id, nowTaipei, nowTaipei]
    );

    if (nurses.length === 0) {
      console.log(`⚠️ 當下沒有護理師負責病床 ${bedNumber}`);
      return;
    }

    // 發推播給當班護士
    for (const nurse of nurses) {
      if (nurse.push_token) {
        await sendNotification(
          "病房事件通知",
          `時間：${formatDateTime(event.event_time)}\n病人：${decryptedName}(${bedNumber})\n狀態：${event.result}`,
          nurse.push_token
        );
      } else {
        console.log(`⚠️ 護士 ${nurse.nurse_id} 沒有 push_token`);
      }
    }
  } catch (err) {
    console.error("❌ 處理 gate_events_new_simple 時出錯:", err);
  }
});

// ========= 啟動 ========= //
app.listen(PORT, "0.0.0.0", () => {
  console.log(`伺服器運行於 http://0.0.0.0:${PORT}`);
});

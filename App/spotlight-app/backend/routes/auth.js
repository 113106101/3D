import express from "express";
import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import User from "../models/User.js";

const router = express.Router();

router.post("/register", async (req, res) => {
  const { name, role, username, email, password } = req.body;

  try {
    // 1️⃣ 檢查 Email 或 Username 是否已被使用
    const existingUser = await User.findOne({ where: { email } });
    if (existingUser) return res.status(400).json({ error: "此 Email 已被使用" });

    const existingUsername = await User.findOne({ where: { username } });
    if (existingUsername) return res.status(400).json({ error: "此帳號名稱已被使用" });

    // 2️⃣ 加密密碼
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // 3️⃣ 建立新使用者
    const newUser = await User.create({
      user_id: uuidv4(),  // 產生 UUID
      name,
      role,  // 必須是 "Director" | "HeadNurse" | "Nurse"
      username,
      email,
      password_hash: Buffer.from(hashedPassword),  // 轉成 BLOB 格式
    });

    res.status(201).json({ message: "註冊成功！", user: newUser });
  } catch (error) {
    console.error("註冊錯誤", error);
    res.status(500).json({ error: "伺服器錯誤" });
  }
});

export default router;

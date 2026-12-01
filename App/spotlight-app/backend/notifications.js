// notifications.js
const admin = require("firebase-admin");
const path = require("path");

// ✅ 初始化 Firebase Admin，只會初始化一次
if (!admin.apps.length) {
  const serviceAccount = require(path.join(
    __dirname,
    "spotlightapp-535aa-firebase-adminsdk-fbsvc-c61fc6ce7c.json"
  ));

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });

  console.log("🔥 Firebase Admin 已初始化");
}

// 📌 發送推播 (title, body, token)
async function sendNotification(title, body, token) {
  try {
    const message = {
      notification: {
        title,
        body,
      },
      token, // 👈 這裡是 FCM token (從手機端 `messaging().getToken()` 拿到的)
    };

    const response = await admin.messaging().send(message);
    console.log("📨 推播成功:", response);
  } catch (err) {
    console.error("❌ 發送推播失敗:", err);
  }
}

module.exports = { sendNotification };

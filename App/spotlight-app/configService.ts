// configService.js
export interface AppConfig {
  API_BASE: string;
  API_PHOTO: string;
}

let config: AppConfig = {
  API_BASE: "http://192.168.50.133:5000", //本端IP
  API_PHOTO: "http://192.168.50.133:8000", //AI端IP
};
const CONFIG_URL ="https://raw.githubusercontent.com/sakuya-99/zivian-net/main/app-config.json";
export async function loadConfig() {
  try {
    const response = await fetch(CONFIG_URL);
    config = await response.json();
    console.log("✅ 成功載入遠端設定:", config);
  } catch (error) {
    console.error("❌ 載入設定失敗:", error);
    alert("載入設定失敗，請檢查網路或 URL");
    config = {
      API_BASE: "http://192.168.50.133:5000", // 預設值
      API_PHOTO: "http://192.168.50.133:8000",
      
    };
  }
}

export function getConfig() {
  return config;
}

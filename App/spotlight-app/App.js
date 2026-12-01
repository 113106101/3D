import React, { useEffect, useRef, useState, createContext} from "react";
import { View, Text, Platform, Vibration, ActivityIndicator } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import * as Haptics from "expo-haptics";
import { Slot } from "expo-router";
import { loadConfig, getConfig, AppConfig  } from "./configService";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export const ConfigContext = createContext<AppConfig | null>(null);

export default function App() {
  const [fcmToken, setFcmToken] = useState("");
  const notificationListener = useRef();
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<AppConfig | null>(null);

  useEffect(() => {
    // 1️⃣ 先載入設定檔
    (async () => {
      await loadConfig(); // 讀取 GitHub JSON
      const cfg = getConfig();
      setConfig(cfg);
      setReady(true);
      console.log("✅ Config loaded:", cfg);
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    registerForPushNotificationsAsync().then(token => {
      if (token) {
        setFcmToken(token);
        console.log("📲 FCM Push Token:", token);
      }
    });

    notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
      console.log("📩 收到通知:", notification);

      // 震動提醒
      Vibration.vibrate(2000);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    });

    return () => {
      if (notificationListener.current)
        Notifications.removeNotificationSubscription(notificationListener.current);
    };
  }, [ready]);

  if (!ready || !config) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" />
        <Text style={{ marginTop: 10 }}>正在載入設定...</Text>
      </View>
    );
  }

  // 4️⃣ 設定載入完成 → 顯示 Expo Router 主畫面
  return (
    <ConfigContext.Provider value={config}>
      <Slot />
    </ConfigContext.Provider>
  );
}

// 📌 改成拿 FCM Token
async function registerForPushNotificationsAsync() {
  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      alert('未取得通知權限');
      return;
    }

    if (Platform.OS === 'android') {
      Notifications.setNotificationChannelAsync('default', {
        name: 'default',
        importance: Notifications.AndroidImportance.MAX,
      });
    }

    // ✅ 改用 FCM token
    const { data: fcmToken } = await Notifications.getDevicePushTokenAsync();
    console.log("📱 FCM Token:", fcmToken);

    return fcmToken;
  } else {
    alert('必須在實體裝置上執行推播');
  }
}
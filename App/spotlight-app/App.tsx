import React, { useEffect, useState } from "react";
import { View, Text, Alert } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import messaging , { FirebaseMessagingTypes }from "@react-native-firebase/messaging";

export default function App() {
  const router = useRouter();
  const [role, setRole] = useState("");

  useEffect(() => {
    const checkAuth = async () => {
      const userRole = await AsyncStorage.getItem("userRole");
      if (!userRole) router.push("/(auth)/login");
      setRole(userRole || "");
    };

    checkAuth();
  }, []);

  useEffect(() => {
    const unsubscribe = messaging().onMessage(
      async (remoteMessage: FirebaseMessagingTypes.RemoteMessage) => {
        console.log("📩 收到前景推播:", remoteMessage);

        const title = remoteMessage.notification?.title ?? "通知";
        const body = remoteMessage.notification?.body ?? "您有一則新訊息";

        Alert.alert(title, body);
      }
    );

    return unsubscribe;
  }, []);

  return <View>{role ? <Text>角色: {role}</Text> : <Text>載入中...</Text>}</View>;
}

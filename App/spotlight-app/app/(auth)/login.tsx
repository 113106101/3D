import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, TextInput, Image, PermissionsAndroid, Platform, Alert } from "react-native";
import { styles } from "../../styles/auth.styles";
import { COLORS } from "@/constants/theme";
import { Divider } from "@rneui/themed";
import { useRouter } from "expo-router"; // Import router for navigation
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { AntDesign, Ionicons, Feather } from "@expo/vector-icons";
import axios from "axios";
import AsyncStorage from '@react-native-async-storage/async-storage';
import messaging from "@react-native-firebase/messaging";
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { getConfig } from "../../configService";
const NursingHomeBro = require("../../assets/images/Nursinghome.png");
const { API_BASE } = getConfig();

export default function Login() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [user_id, setUser_id] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  
  // 📌 註冊 FCM push token
  const registerPushToken = async (nurseId: string) => {
    try {
      // Android 13+ 額外請求通知權限
      if (Platform.OS === "android") {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert("提醒", "通知權限未開啟");
          return;
        }
      }

      // Firebase 層級權限檢查 (iOS 需要)
      const authStatus = await messaging().requestPermission();
      const enabled =
        authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
        authStatus === messaging.AuthorizationStatus.PROVISIONAL;

      if (!enabled) {
        Alert.alert("提醒", "推播通知權限未開啟");
        return;
      }

      // 拿到 token
      const fcmToken = await messaging().getToken();
      console.log("📱 FCM Token:", fcmToken);

      // 上傳到後端
      await axios.post(`${API_BASE}/api/register-token`, {
        nurseId,
        token: fcmToken,
      });

      console.log("✅ Token 已註冊到後端");
    } catch (err) {
      console.error("❌ 註冊推播 token 失敗:", err);
    }
  };
  
  const handleLogin = async () => {
    try {
      const response = await axios.post(`${API_BASE}/login`, 
        { user_id, password }, 
        { headers: { "Content-Type": "application/json" }}
      );
      console.log("🚀 開始登入:", user_id, password);

      const user = response.data;
  
      if (!user) {
        Alert.alert("錯誤", "帳號或密碼錯誤");
        return;
      }

      // 如果有勾選「管理模式」，需確認是否有 can_modify 權限
    if (checked) {
      const permRes = await axios.get(`${API_BASE}/permissions/${user.nurse_id}`);
      const permission = permRes.data;

      if (!permission || !permission.can_modify) {
        Alert.alert("錯誤", "您沒有管理權限");
        return;
      }
    }
      await AsyncStorage.setItem('user_id', user.user_id);
      await AsyncStorage.setItem('name', user.name);
      await AsyncStorage.setItem("nurse_id", user.nurse_id.toString());

      Alert.alert("登入成功", `歡迎 ${user.name}！`);

      // 📌 登入成功後註冊推播 token
      await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      );
      await registerPushToken(user.nurse_id);
      
      if (user.isTempPassword) {
        Alert.alert("提醒", "您正在使用臨時密碼，請立即修改密碼！");
        router.push("/changePass");
      } else {
        router.push("/(tabs)");
      }
    } catch (error: any) {
      console.error("❌ 登入請求失敗:", error.message, error.response?.data);
      Alert.alert("錯誤", `登入失敗: ${error.message}`);
    }
  };
  return (
    <KeyboardAwareScrollView>
      <View style={styles.container}>
        <View style={styles.brandSection}> 
          <FontAwesome5 name="hospital" size={24} color="#878787" />
          <Text style={styles.appName}>病人擺位辨識</Text>
          <Text style={styles.tagline}>Innovating the Way You Position</Text>
        </View>

        <View style={styles.illustrationContainer}>
          <Image source={NursingHomeBro} style={[styles.illustration]} />
        </View>

        <View style={styles.loginSection}>
          <View style={{ width: "80%", alignItems: "flex-start"}}>
            <Text> </Text>
            <Text> </Text>
            <TextInput
              style={styles.textInput1}
              placeholder="身分證字號"
              keyboardType="default"
              value={user_id} // ✅ Controlled input
              onChangeText={setUser_id}
              maxLength={10}
            />

            <View style={{ width: "100%", position: "relative", marginTop: 1 }}>
              <TextInput
                style={[styles.textInput1, { paddingRight: 40 }]} // 保留右邊空間給眼睛
                placeholder="密碼"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={setPassword}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                style={{
                  position: "absolute",
                  right: 10,
                  top: 17, // 根據文字框高度微調位置
                  zIndex: 1,
                }}
              >
                <Feather name={showPassword ? "eye" : "eye-off"} size={20} color="gray" />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        <View style={[styles.loginSection, { marginBottom: 30 }]}>
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              width: "80%",
              marginTop: 15,
            }}
          >
            <TouchableOpacity
              style={[styles.buttonStyle1, { flex: 1, marginRight: 5 }]}
              onPress={() => router.push("/(auth)/createAcc")}
            >
              <Text style={styles.buttonText}>
                新帳號
                <Ionicons
                  name="add-outline"
                  size={20}
                  color={COLORS.surfacelight}
                />
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.buttonStyle1, { flex: 1, marginLeft: 5 }]}
              onPress={() => router.push("/(auth)/forgetPass")}
            >
              <Text style={styles.buttonText}>
                忘記密碼
                <Ionicons
                  name="help-outline"
                  size={20}
                  color={COLORS.surfacelight}
                />
              </Text>
            </TouchableOpacity>
          </View>

          <Divider
            style={{ width: "80%", margin: 10 }}
            color={COLORS.grey}
            width={0.5}
            orientation="horizontal"
          />

          <TouchableOpacity
            style={styles.googleButton}
            onPress={handleLogin} // ✅ Fixed navigation path
            activeOpacity={0.9}
          >
            <View style={styles.googleIconContainer}>
              <AntDesign name="login" size={20} color={COLORS.surface} />
            </View>
            <Text style={[styles.googleButtonText2]}>登入</Text>
          </TouchableOpacity>

          <Text style={styles.termsText}>
            By continuing, you agree to our Terms and Privacy Policy
          </Text>
        </View>
      </View>
    </KeyboardAwareScrollView>
  );
}

import { View, Text, TextInput, Alert, Image, TouchableOpacity } from "react-native";
import React, { useState } from "react";
import { styles } from "@/styles/auth.styles";
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import { router } from "expo-router";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/constants/theme";
import { getConfig } from "../configService";

export default function changePass() {
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const { API_BASE } = getConfig();

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      Alert.alert("錯誤", "新密碼與確認密碼不一致");
      return;
    }

    const user_id = await AsyncStorage.getItem("user_id");
    if (!user_id) {
      Alert.alert("錯誤", "無法取得使用者資訊");
      return;
    }

    try {
      const res = await axios.post(`${API_BASE}/change-password`, {
        user_id,
        oldPassword,
        newPassword,
      });

      if (res.data.success) {
        Alert.alert("成功", "密碼修改成功，請重新登入");
        await AsyncStorage.clear();
        router.replace("/login");
      } else {
        Alert.alert("錯誤", res.data.message || "密碼修改失敗");
      }
    } catch (error) {
      Alert.alert("錯誤", "伺服器錯誤");
    }
  };

  return (
    <View style={[styles.container, {justifyContent: "center",alignItems: "center",}]}>
        <View style={styles.brandSection}>
            <Text style={styles.appName}>修改密碼</Text>
            <Image
                source={require("../assets/images/lock.png")} // Correct local image syntax
                style={[styles.illustration,{width:200, height:150}]} // Adjust size
            />
            <Text > </Text>
        </View>
      <TextInput
        style={styles.textInput2}
        placeholder="舊密碼/臨時密碼"
        secureTextEntry
        value={oldPassword}
        onChangeText={setOldPassword}
      />
      <TextInput
        style={styles.textInput2}
        placeholder="新密碼"
        secureTextEntry
        value={newPassword}
        onChangeText={setNewPassword}
      />
      <TextInput
        style={styles.textInput2}
        placeholder="確認新密碼"
        secureTextEntry
        value={confirmPassword}
        onChangeText={setConfirmPassword}
      />

      <TouchableOpacity style={styles.googleButton} onPress={handleChangePassword} activeOpacity={0.9}>
          <View style={styles.googleIconContainer}>
            <AntDesign name="check" size={20} color={COLORS.surface} />
          </View>
          <Text style={styles.googleButtonText2}>確認修改</Text>
      </TouchableOpacity>

      <TouchableOpacity
            style={styles.googleButton}
            onPress={() => router.push("/(tabs)")} // ✅ Fixed navigation path
            activeOpacity={0.9}
          >
            <View style={styles.googleIconContainer}>
              <Ionicons
                name="chevron-back-circle-outline"
                size={20}
                color={COLORS.surfacelight}
              />
            </View>
      </TouchableOpacity>
    </View>
  );
}

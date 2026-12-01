import { View, Text, Image, TouchableOpacity, TextInput } from "react-native";
import React, { useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { styles } from "@/styles/auth.styles";
import { AntDesign, Ionicons, Feather } from "@expo/vector-icons";
import { COLORS } from "@/constants/theme";
import { Divider } from "@rneui/themed";
import { router } from "expo-router";
import { Picker } from "@react-native-picker/picker";
import axios from "axios";
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { getConfig } from "../../configService";

export default function createAcc() {
  const [nurse_id, setNurse_id] = useState(""); // Optional: Store username input
  const [email, setEmail] = useState(""); // Optional: Store username input
  const [password, setPassword] = useState(""); // Optional: Store password input
  const [name, setName] = useState("");
  const [user_id, setUser_id] = useState("");
  const [jobNumber, setJobNumber] = useState("");
  const [role, setRole] = useState("Nurse");
  const [showPassword, setShowPassword] = useState(false);
  const { API_BASE } = getConfig();

  const handleRegister = async () => {
    try {
      const response = await axios.post(`${API_BASE}/register`, {
        user_id,
        jobNumber,
        name,
        role,
        nurse_id,
        email,
        password,
        updated_by: nurse_id,
      });
      const can_modify = role === "Director" || role === "HeadNurse";
      await axios.put(`${API_BASE}/permissions/${nurse_id}`, {
        nurse_id,
        can_modify,
        updated_by: nurse_id,
      });
      alert(response.data.message);
      router.push("/login");
    } catch (error:any) {
      console.error("註冊錯誤:", error);
      alert(error.response?.data?.message || "註冊失敗");
    }
  };

  return (
    <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled={true}>
      <View style={styles.container}>
        <View style={styles.brandSection}>
          <FontAwesome5 name="hospital" size={24} color="#878787" />
          <Text style={styles.appName}>創建帳號</Text>
        </View>

        <View
          style={[
            styles.illustrationContainer,
            { marginBottom: 15, marginTop: -15 },
          ]}
        >
          <Image
            source={require("../../assets/images/Doctor-Nurse-3--Streamline-Bangalore.png")} // Correct local image syntax
            style={styles.illustration} // Adjust size
          />
        </View>

        <View style={[styles.loginSection, { marginBottom: 10 }]}>
          <View style={{ width: "80%", alignItems: "flex-start" }}>
          <TextInput
              style={styles.textInput1}
              placeholder="護理師ID"
              keyboardType="default"
              value={nurse_id} // ✅ Controlled input
              onChangeText={setNurse_id}
            />

          <TextInput
              style={styles.textInput1}
              placeholder="身分證字號"
              keyboardType="default"
              value={user_id} // ✅ Controlled input
              onChangeText={setUser_id}
              maxLength={10}
            />

          <TextInput
              style={styles.textInput1}
              placeholder="員工編號"
              keyboardType="default"
              value={jobNumber} // ✅ Controlled input
              onChangeText={setJobNumber}
              maxLength={10}
            />

          <TextInput
              style={styles.textInput1}
              placeholder="姓名"
              keyboardType="default"
              value={name} // ✅ Controlled input
              onChangeText={setName}
            />

          <Picker
              selectedValue={role}
              placeholder="請選擇職位"
              style={styles.picker}
              itemStyle={{ fontSize: 18, height: 55 }}
              onValueChange={(itemValue) => setRole(itemValue)}
          >
              <Picker.Item label="Director" value="Director" />
              <Picker.Item label="HeadNurse" value="HeadNurse" />
              <Picker.Item label="Nurse" value="Nurse" />
          </Picker>

            <TextInput
              style={styles.textInput1}
              placeholder="email"
              keyboardType="email-address"
              value={email} // ✅ Controlled input
              onChangeText={setEmail}
            />

            <View style={{ width: "100%", position: "relative", marginTop: 1 }}>
              <TextInput
                style={[styles.textInput1, { paddingRight: 40 }]}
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
          <Divider
            style={{ width: "80%", margin: 10 }}
            color={COLORS.grey}
            width={0.5}
            orientation="horizontal"
          />

          <TouchableOpacity style={styles.googleButton} onPress={handleRegister} activeOpacity={0.9}>
            <View style={styles.googleIconContainer}>
              <AntDesign name="login" size={20} color={COLORS.surface} />
            </View>
            <Text style={[styles.googleButtonText2]}>註冊</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.googleButton}
            onPress={() => router.push("/login")} // ✅ Fixed navigation path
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

          <Text style={styles.termsText}>
            By continuing, you agree to our Terms and Privacy Policy
          </Text>
        </View>
      </View>
    </KeyboardAwareScrollView>
  );
}

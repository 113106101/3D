import { View, Text, Image, TouchableOpacity, TextInput, Alert } from "react-native";
import React, { useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { styles } from "@/styles/auth.styles";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/constants/theme";
import { Divider} from "@rneui/themed";
import { router } from "expo-router";
import axios from 'axios';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { getConfig } from "../../configService";

export default function forgetPass() {
    const [email, setEmail] = useState(""); // Optional: Store username input
    const [loading, setLoading] = useState(false);
    const { API_BASE } = getConfig();

    const handleSubmit = async () => {
    if (!email) {
      Alert.alert("錯誤", "請輸入 Email");
      return;
    }

    try {
      setLoading(true);
      const response = await axios.post(`${API_BASE}/forget-password`, {
        email: email.trim(),
      });

      Alert.alert("成功", response.data.message || "臨時密碼已寄出，請查收 Email");
      router.push("/login");
    } catch (error: any) {
      console.log("忘記密碼錯誤：", error);
      if (error.response?.status === 404) {
        Alert.alert("錯誤", "查無此 Email");
      } else {
        Alert.alert("錯誤", "寄送失敗，請稍後再試");
      }
    } finally {
      setLoading(false);
    }
  };

    return (
      <KeyboardAwareScrollView>
        <View style={styles.container}>
          <View style={styles.brandSection}>
            <FontAwesome5 name="hospital" size={24} color="#878787" />
            <Text style={styles.appName}>忘記密碼</Text>
          </View>
  
          <View
            style={[
              styles.illustrationContainer,
              { marginBottom: 30, marginTop: 10 },
            ]}
          >
            <Image
              source={require("../../assets/images/Puzzle-amico.png")} // Correct local image syntax
              style={styles.illustration} // Adjust size
            />
          </View>
  
          <View style={[styles.loginSection, { marginBottom: 10 }]}>
            <View style={{ width: "80%", alignItems: "flex-start" }}>

              <TextInput
                style={styles.textInput1}
                placeholder="email"
                keyboardType="email-address"
                value={email} // ✅ Controlled input
                onChangeText={setEmail}
                editable={!loading}
              />

            </View>
            <Divider
              style={{ width: "80%", margin: 10 }}
              color={COLORS.grey}
              width={0.5}
              orientation="horizontal"
            />
  
            <TouchableOpacity
              style={styles.googleButton}
              onPress={handleSubmit}
              activeOpacity={0.9}
              disabled={loading}
            >
              <View style={styles.googleIconContainer}>
                <AntDesign name="login" size={20} color={COLORS.surface} />
              </View>
              <Text style={styles.googleButtonText2}>
                {loading ? "送出中..." : "送出"}
              </Text>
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

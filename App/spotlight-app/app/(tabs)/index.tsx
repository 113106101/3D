import { SafeAreaProvider } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { TouchableOpacity, View, Text, Image, Alert } from "react-native";
import { styles } from "@/styles/auth.styles";
import { Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/constants/theme";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";

export default function LayoutScreen() {
  const router = useRouter();
  
    const handleLogout = () => {
      Alert.alert("登出確認", "確定要登出嗎？", [
        { text: "取消", style: "cancel" },
        {
          text: "登出",
          style: "destructive",
          onPress: () => {
            router.replace("/login");
          },
        },
      ]);
    };

  return (
    <SafeAreaProvider>
      <KeyboardAwareScrollView>
      <View style={[styles.container, {justifyContent: "center",alignItems: "center",}]}>

        <Text style={[styles.appName, { fontSize: 30 }]}>Welcome!</Text>
        <View
          style={[
            styles.illustrationContainer,
            { marginBottom: 15, marginTop: -15 },
          ]}
        >
          <Image
            source={require("../../assets/images/Health_professional_team-bro.png")} // Correct local image syntax
            style={[styles.illustration,{width:250, height:250}]} // Adjust size
          />
        </View>
        
        <TouchableOpacity
          style={[styles.googleButton, { marginTop: 12 }]}
          onPress={() => router.push("/user")} // ✅ Fixed navigation path
          activeOpacity={0.9}
        >
          <Text style={styles.buttonText}>
            <Ionicons
              name="person-circle-outline"
              size={20}
              color={COLORS.surfacelight}
            />
          護理師資料
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.googleButton, { marginTop: 12 }]}
          onPress={() => router.push("/patientsList")} // ✅ Fixed navigation path
          activeOpacity={0.9}
        >
          <Text style={styles.buttonText}>
            <Ionicons
              name="people-outline"
              size={20}
              color={COLORS.surfacelight}
            />
          患者列表
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.googleButton, { marginTop: 12 }]}
          onPress={() => router.push("/changePass")} // ✅ Fixed navigation path
          activeOpacity={0.9}
        >
          <Text style={styles.buttonText}>
            <Ionicons
              name="bag-outline"
              size={20}
              color={COLORS.surfacelight}
            />
          修改密碼
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.googleButton, { marginTop: 12 }]}
          onPress={handleLogout} // ✅ Fixed navigation path
          activeOpacity={0.9}
        >
          <View style={styles.googleIconContainer}>
            <Ionicons
              name="log-out-outline"
              size={20}
              color={COLORS.surface}
            />
          </View>
          <Text style={[styles.googleButtonText2]}>登出</Text>
        </TouchableOpacity>
        </View>
        </KeyboardAwareScrollView>
    </SafeAreaProvider>
  );
}

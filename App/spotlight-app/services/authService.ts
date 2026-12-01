import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";

const API_URL = "http://192.168.50.133:5000";

export const login = async (user_id: string, password: string) => {
  try {
    const response = await axios.post(`${API_URL}/login`, { user_id, password });

    const { token, user } = response.data;
    await AsyncStorage.setItem("authToken", token);
    await AsyncStorage.setItem("userRole", user.role);

    return user;
  } catch (error: any) {
    throw new Error(error.response?.data?.error || "登入失敗");
  }
};
export const register = async (user_id: string, email: string, password: string) => {
  try {
    const response = await axios.post(`${API_URL}/register`, { user_id, email, password });
    return response.data; // 回傳後端的訊息
  } catch (error: any) {
    throw new Error(error.response?.data?.error || "註冊失敗");
  }
};
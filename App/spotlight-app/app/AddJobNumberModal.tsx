import React, { useState } from "react";
import { Modal, View, Text, TextInput, TouchableOpacity, Alert } from "react-native";
import { COLORS } from "@/constants/theme";
import axios from "axios";
import { getConfig } from "../configService";

const AddJobNumberModal = ({ visible, onClose, onSuccess }: any) => {
  const [jobNumber, setJobNumber] = useState("");
  const [userId, setUserId] = useState("");
  const { API_BASE } = getConfig();

  const handleSubmit = async () => {
    if (!jobNumber.trim() || !userId.trim()) {
      Alert.alert("警告", "請輸入工號與使用者 ID");
      return;
    }

    try {
      const res = await axios.post(`${API_BASE}/job-numbers`, {
        jobNumbers: jobNumber.trim(),
        user_id: userId.trim(),
      });
      Alert.alert("成功", res.data.message);
      console.log("新增結果:", res.data);
      onSuccess();
      onClose();
      setJobNumber("");
      setUserId("");
    } catch (err: any) {
      console.error("新增工號失敗", err);
      Alert.alert("錯誤", err.response?.data?.message || "新增工號失敗");
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.5)",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <View
          style={{
            width: "90%",
            backgroundColor: "white",
            borderRadius: 12,
            padding: 20,
          }}
        >
          <Text style={{ fontSize: 20, fontWeight: "bold", marginBottom: 15 }}>
            新增工號
          </Text>

          {/* 工號輸入 */}
          <TextInput
            placeholder="輸入工號"
            value={jobNumber}
            onChangeText={setJobNumber}
            style={{
              borderWidth: 1,
              borderColor: COLORS.grey,
              borderRadius: 8,
              padding: 10,
              marginBottom: 15,
            }}
          />

          {/* 使用者 ID 輸入 */}
          <TextInput
            placeholder="輸入使用者 ID"
            value={userId}
            onChangeText={setUserId}
            style={{
              borderWidth: 1,
              borderColor: COLORS.grey,
              borderRadius: 8,
              padding: 10,
              marginBottom: 15,
            }}
          />

          {/* 按鈕區 */}
          <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 10 }}>
            <TouchableOpacity onPress={onClose} style={{ marginRight: 20 }}>
              <Text style={{ color: COLORS.grey, fontSize: 16 }}>取消</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleSubmit}>
              <Text style={{ color: COLORS.primary, fontSize: 16, fontWeight: "bold" }}>送出</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

export default AddJobNumberModal;

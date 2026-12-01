//新增&編輯排班
import React, { useState, useEffect } from "react";
import { Modal, View, Text, TextInput, Alert, TouchableOpacity } from "react-native";
import { Picker } from "@react-native-picker/picker";
import { AntDesign } from "@expo/vector-icons";
import { COLORS } from "@/constants/theme";
import axios from "axios";
import { getConfig } from "../configService";

const hours = Array.from({ length: 25 }, (_, i) => String(i).padStart(2, "0"));
const minutes = Array.from({ length: 6 }, (_, i) => String(i * 10).padStart(2, "0"));

type Shift = {
  shift_id: string;
  nurse_id: string;
  patient_id: string;
  shift_start: string;
  shift_end: string;
};

type ShiftCardModalProps = {
  visible: boolean;
  onClose: () => void;
  selectedDate: string;
  shift: Shift | null;
  onRefresh: () => void;
  currentNurseId: string;
};

export default function ShiftCardModal({ visible, onClose, selectedDate, shift, onRefresh, currentNurseId }: ShiftCardModalProps) {
  const [nurseId, setNurseId] = useState("");
  const [startHour, setStartHour] = useState("08");
  const [startMin, setStartMin] = useState("00");
  const [endHour, setEndHour] = useState("17");
  const [endMin, setEndMin] = useState("00");
  const [patients, setPatients] = useState<string[]>([""]);
  const { API_BASE } = getConfig();

  const addPatientInput = () => setPatients(prev => [...prev, ""]);

  const removePatientField = (index: number) => {
  if (patients.length > 1) {
    const updated = [...patients];
    updated.splice(index, 1);
    setPatients(updated);
  }
};

  const updatePatient = (idx: number, value: string) =>
    setPatients(prev => prev.map((p, i) => (i === idx ? value : p)));

  useEffect(() => {
    if (shift) {
      setNurseId(shift.nurse_id);
      setPatients([shift.patient_id]);
      const [sh, sm] = shift.shift_start.split(" ")[1].split(":");
      const [eh, em] = shift.shift_end.split(" ")[1].split(":");
      setStartHour(sh); setStartMin(sm); setEndHour(eh); setEndMin(em);
    } else {
      setNurseId("");
      setPatients([""]);
      setStartHour("08");
      setStartMin("00");
      setEndHour("17");
      setEndMin("00");
    }
  }, [shift]);

  useEffect(() => {
  if (visible && !shift) {
    // 每次開啟新增 modal 都初始化欄位
    setNurseId("");
    setPatients([""]);
    setStartHour("08");
    setStartMin("00");
    setEndHour("17");
    setEndMin("00");
  }
}, [visible, shift]);

  const handleSubmit = async () => {
    const shift_start = `${selectedDate} ${startHour}:${startMin}:00`;
    const shift_end   = endHour === "24"
      ? `${selectedDate} 23:59:59`
      : `${selectedDate} ${endHour}:${endMin}:00`;

    if (shift_end <= shift_start) {
      Alert.alert("錯誤", "結束時間不能早於或等於開始時間");
      return;
    }
    if (!nurseId.trim()) {
      Alert.alert("錯誤", "請輸入護理師 ID");
      return;
    }
    const validPatients = patients.map(p => p.trim()).filter(Boolean);
    if (validPatients.length === 0) {
      Alert.alert("錯誤", "至少輸入一位病人 ID");
      return;
    }

    try {
      if (shift) {
        await axios.put(`${API_BASE}/shifts/${shift.shift_id}`, {
          nurse_id   : nurseId.trim(),
          patient_id : validPatients[0],
          shift_start,
          shift_end,
        });
      } else {
        await axios.post(`${API_BASE}/shifts/batch`, {
          nurse_id: nurseId.trim(),
          patient_ids: validPatients,
          shift_start,
          shift_end,
        });
      }
      onRefresh();
      onClose();
    } catch (err: any) {
      if (err.response?.status === 400 && err.response.data?.message) {
        Alert.alert("錯誤", err.response.data.message);
      } else {
        Alert.alert("錯誤", "排班提交失敗，請稍後再試");
      }
      console.error("排班提交失敗：", err);
    }
  };
  
  return (
    <Modal visible={visible} onRequestClose={onClose} animationType="slide" transparent>
      <View style={{
        flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0, 0, 0, 0.3)',
      }}>
        <View style={{
          width: '90%', padding: 20, backgroundColor: 'white', borderRadius: 10, elevation: 5,
        }}>
          <Text style={{ fontSize: 18, marginVertical: 10 }}>{shift ? "更新" : "新增"}排班</Text>
          <TextInput style={{ borderWidth: 1,  borderColor: '#ccc',  borderRadius: 5, }} placeholder="護理師ID" value={nurseId} onChangeText={setNurseId} />
          <Text> </Text>
          {patients.map((pid, idx) => (
            <View key={idx} style={{ flexDirection:'row', alignItems:'center', marginBottom:6 }}>
              <TextInput
                placeholder={`病人 ID ${idx+1}`}
                value={pid}
                onChangeText={txt => updatePatient(idx, txt)}
                style={{ flex:1, borderWidth:1, borderColor:'#ccc', borderRadius:5, padding:8 }}
              />
              <TouchableOpacity onPress={() => removePatientField(idx)} style={{ marginLeft: 8 }}>
                <AntDesign name="minuscircleo" size={24} color="#007aff" />
              </TouchableOpacity>
              {!shift && idx === patients.length-1 && (
                <TouchableOpacity onPress={addPatientInput} style={{ marginLeft:8 }}>
                  <AntDesign name="pluscircleo" size={24} color="#007aff" />
                </TouchableOpacity>
              )}
            </View>
          ))}
  
          <Text style={{ marginTop: 10 }}>值班時間</Text>
          <View style={{ flexDirection: "row" }}>
            <Picker selectedValue={startHour} onValueChange={setStartHour} style={{ flex: 1 }}>
              {hours.map(h => <Picker.Item label={h} value={h} key={h} />)}
            </Picker>
            <Picker selectedValue={startMin} onValueChange={setStartMin} style={{ flex: 1 }}>
              {minutes.map(m => <Picker.Item label={m} value={m} key={m} />)}
            </Picker>
          </View>
  
          <Text>至</Text>
          <View style={{ flexDirection: "row" }}>
            <Picker selectedValue={endHour} onValueChange={setEndHour} style={{ flex: 1 }}>
              {hours.map(h => <Picker.Item label={h} value={h} key={h} />)}
            </Picker>
            <Picker selectedValue={endMin} onValueChange={setEndMin} style={{ flex: 1 }}>
              {minutes.map(m => <Picker.Item label={m} value={m} key={m} />)}
            </Picker>
          </View>
          <Text> </Text>
          <TouchableOpacity onPress={handleSubmit} style={{ backgroundColor: COLORS.primary, padding: 10, borderRadius: 5, marginBottom: 10 }}>
            <Text style={{ color: 'white', textAlign: 'center' }}>
              {shift ? '更新' : '新增'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose}>
            <Text style={{ color: COLORS.surfacelight, textAlign: 'center' }}>取消</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
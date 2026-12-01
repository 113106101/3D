//新增&編輯患者資料
import { Modal, View, Text, TouchableOpacity, TextInput } from "react-native";
import React, { useState, useEffect } from "react";
import { COLORS } from "@/constants/theme";
import { Picker } from "@react-native-picker/picker";
import axios from "axios";
import { getConfig } from "../configService";

type Patient = {
  patient_id: string;
  name: string;
  age: string;
  gender: string;
  bed_number: string;
  establish_date?: string;
};

type PatientCardModalProps = {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  patient: Patient | null;
};

export default function createPatientCardModal({ visible, onClose, onSuccess, patient }: PatientCardModalProps) {
    const [patient_id, setPatient_id] = useState("");
    const [name, setName] = useState("");
    const [age, setAge] = useState("");
    const [gender, setGender] = useState("Male");
    const [bed_number, setBed_number] = useState("");
    const [establish_date, setEstablish_date] = useState(new Date().toISOString().split("T")[0]);
    const { API_BASE } = getConfig();

  useEffect(() => {
    if (patient) {
      setPatient_id(patient.patient_id);
      setName(patient.name);
      setAge(String(patient.age));
      setGender(patient.gender);
      setBed_number(patient.bed_number);
      setEstablish_date(patient.establish_date?.split("T")[0] || establish_date);
    } else {
      clearForm();
    }
  }, [patient]);

  const handleSubmit  = async () => {
    try {
      if (patient) {
        // 更新模式
        const response = await axios.put(`${API_BASE}/patients/${patient.patient_id}`, {
          name,
          age: parseInt(age),
          gender,
          bed_number,
        });
        alert(response.data.message);
      }
      else {
        // 建立模式
        const response = await axios.post(`${API_BASE}/patients`, {
          patient_id,
          name,
          age: parseInt(age),
          gender,
          bed_number,
          establish_date,
        });
        alert(response.data.message);
      }

      onSuccess();
      clearForm();
    } catch (error:any) {
      console.error("資料創建錯誤:", error);
      if (error.response?.status === 409) {
        alert("患者ID已存在，請確認輸入！");
      } 
      else{
        alert(error.response?.data?.message || "資料創建失敗");
      }
    }
  };

  const clearForm = () => {
    setPatient_id("");
    setName("");
    setAge("");
    setGender("Male");
    setBed_number("");
    setEstablish_date(new Date().toISOString().split('T')[0]);
  };

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={{ flex: 1, backgroundColor: '#000000aa', justifyContent: 'center', padding: 20 }}>
        <View style={{ backgroundColor: 'white', borderRadius: 10, padding: 20 }}>
          <Text style={{ fontSize: 20, fontWeight: 'bold', marginBottom: 10 }}>
            {patient ? '更新患者資料' : '建立患者資料'}
          </Text>

          <TextInput
            placeholder="患者ID"
            value={patient_id}
            editable={!patient}
            onChangeText={setPatient_id}
            style={[{ borderColor: '#ccc', borderWidth: 1, padding: 8, borderRadius: 5, marginBottom: 10 }, 
              patient && { borderColor: '#ccc', borderWidth: 1, padding: 8, borderRadius: 5, marginBottom: 10, backgroundColor:'#e0e0e0' }]}
          />
          <TextInput
            placeholder="姓名"
            value={name}
            onChangeText={setName}
            style={{ borderColor: '#ccc', borderWidth: 1, padding: 8, borderRadius: 5, marginBottom: 10 }}
          />
          <TextInput
            placeholder="年齡"
            value={age}
            onChangeText={setAge}
            keyboardType="numeric"
            style={{ borderColor: '#ccc', borderWidth: 1, padding: 8, borderRadius: 5, marginBottom: 10 }}
          />
          <Picker selectedValue={gender} onValueChange={setGender}>
            <Picker.Item label="Male" value="Male" />
            <Picker.Item label="Female" value="Female" />
          </Picker>
          <TextInput
            placeholder="床號"
            value={bed_number}
            onChangeText={setBed_number}
            style={{ borderColor: '#ccc', borderWidth: 1, padding: 8, borderRadius: 5, marginBottom: 10 }}
          />

          <TouchableOpacity onPress={handleSubmit} style={{ backgroundColor: COLORS.primary, padding: 10, borderRadius: 5, marginBottom: 10 }}>
            <Text style={{ color: 'white', textAlign: 'center' }}>
              {patient ? '更新資料' : '建立患者'}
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

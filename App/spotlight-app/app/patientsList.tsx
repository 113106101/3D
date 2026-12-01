//患者列表
import { View, Text, Image, TouchableOpacity, TextInput, Alert } from "react-native";
import React, { useState, useEffect } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { styles } from "@/styles/auth.styles";
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/constants/theme";
import { router } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import PatientCardModal from './createPatient';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { getConfig } from "../configService";

type Patient = {
  patient_id: string;
  name: string;
  age: string;
  gender: string;
  bed_number: string;
};

export default function patientsList() {
    const { API_BASE } = getConfig();
    const [patients, setPatients] = useState<Patient[]>([]);
    const [isAdmin, setIsAdmin] = useState(false);
    const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
    const [modalVisible, setModalVisible] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const [currentNurseId, setCurrentNurseId] = useState("");
    const [searchKeyword, setSearchKeyword] = useState("");
    const [searchResult, setSearchResult] = useState<any[] | null>(null);
    const [notFound, setNotFound] = useState(false);
    const itemsPerPage = 5;
    const dataToPaginate = searchResult !== null ? searchResult : patients;
    const totalPages = Math.ceil(dataToPaginate.length / itemsPerPage);
    const currentPatients = dataToPaginate.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  useEffect(() => {
    (async () => {
      const user_id = await AsyncStorage.getItem("user_id");
      const res = await fetch(`${API_BASE}/user/${user_id}`);
      const user = await res.json();
      setCurrentNurseId(user.nurse_id);

      const permRes = await fetch(`${API_BASE}/permissions/${user.nurse_id}`);
      const perm = await permRes.json();
      setIsAdmin(Boolean(perm.can_modify));
    })();
    fetchPatients();
  }, []);

  useEffect(() => {
    if (searchKeyword === "") {
      setSearchResult(null);  // 顯示全部資料
      setNotFound(false);     // 清除「找不到」訊息
    }
  }, [searchKeyword]);
  
  const fetchPatients = async () => {
    try {
      const response = await axios.get(`${API_BASE}/patients`);
      setPatients(response.data);
    } catch (error) {
      console.error("取得患者列表錯誤：", error);
    }
  };

  const handleSearch = async () => {
    if (!searchKeyword.trim()) return;

    try {
      const response = await axios.get(`${API_BASE}/patients/search?keyword=${searchKeyword}`);
      setSearchResult(response.data);
      setNotFound(false);
      setCurrentPage(1);
    } catch (error) {
      setSearchResult([]);
      setNotFound(true);
      setCurrentPage(1);
    }
  };

  const handleEdit = (patient: Patient) => {
    setEditingPatient(patient);
    setModalVisible(true);
  };

  const handleDelete = (patientId: string) => {
    Alert.alert(
      "確認刪除",
      "確定要刪除此患者資料嗎？此動作無法復原。",
      [
        { text: "取消", style: "cancel" },
        {
          text: "確定",
          style: "destructive",
          onPress: async () => {
            try {
              await axios.delete(`${API_BASE}/patients/${patientId}`);
              alert("刪除成功");
              fetchPatients();
            } catch (error) {
              console.error("刪除錯誤：", error);
              alert("刪除失敗");
            }
          },
        },
      ],
      { cancelable: true }
    );
  };

  const openCreateModal = () => {
    setEditingPatient(null);
    setModalVisible(true);
  };

  return (
    <>
    <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled={true}>
      <View style={styles.container}>
        <View style={styles.brandSection}>
          <FontAwesome5 name="hospital" size={24} color="#878787" />
          <Text style={styles.appName}>患者資料</Text>
          <Text> </Text>
        </View>
        
        <View style={{ width: "90%", alignSelf: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 10 }}>
          <View style={{ width: "50%" }}>
            <TextInput
              placeholder="輸入 ID / 姓名 / 床號"
              value={searchKeyword}
              onChangeText={setSearchKeyword}
              style={{
                borderWidth: 1,
                borderColor: COLORS.grey,
                borderRadius: 8,
                padding: 10,
              }}
            />
          </View>
          <View style={{ width: "20%" }}>
            <TouchableOpacity
              style={{ backgroundColor: COLORS.primary, padding: 10, borderRadius: 8}}
              onPress={handleSearch}
            >
              <Text style={{ color: "white", textAlign: "center" }}>搜尋</Text>
            </TouchableOpacity>
          </View>
          {searchResult && (
            <View style={{ width: "20%" }}>
              <TouchableOpacity 
                style={{ backgroundColor:"white", padding: 10, borderRadius: 8 }}
                onPress={() => {
                setSearchResult(null);
                setSearchKeyword("");
                setNotFound(false);
                setCurrentPage(1);
              }}>
                <Text style={{ color: COLORS.primary, textAlign: 'center' }}>清除</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        <View style={{ width: "90%", alignSelf: "center" }}>
          <Text style={{ fontSize: 20, fontWeight: "bold", marginVertical: 10 }}>患者列表</Text>
          <View style={[styles.userRow, { backgroundColor: '#eee', paddingVertical: 6 }]}>
            <Text style={[styles.rowText, { fontWeight: 'bold' }]}>ID</Text>
            <Text style={[styles.rowText, { fontWeight: 'bold' }]}>姓名</Text>
            <Text style={[styles.rowText, { fontWeight: 'bold' }]}>年齡</Text>
            <Text style={[styles.rowText, { fontWeight: 'bold' }]}>性別</Text>
            <Text style={[styles.rowText, { fontWeight: 'bold' }]}>床號</Text>
            <Text style={{ width: 30 }}></Text>
            {isAdmin && (<Text style={{ width: 60 }}></Text>)}
          </View>

          {notFound ? (
            <Text style={{ color: "red" }}>未找到患者資料</Text>) : 
            (
              <>
              {currentPatients.map((item) => (
                <View key={item.patient_id} style={styles.userRow}>
                  <Text style={styles.rowText}>{item.patient_id}</Text>
                  <Text style={styles.rowText}>{item.name}</Text>
                  <Text style={styles.rowText}>{item.age}</Text>
                  <Text style={styles.rowText}>{item.gender === "Male" ? "男" : "女"}</Text>
                  <Text style={styles.rowText}>{item.bed_number}</Text>
                  <View style={{ flexDirection: "row" }}>
                    {/* 查看按鈕 */}
                    <TouchableOpacity
                      style={{ marginRight: 10 }}
                      onPress={() => router.push({ 
                        pathname: "/photo", 
                        params: { bed_number: item.bed_number, patient_id: item.patient_id } 
                      })}
                    >
                      <AntDesign name="eyeo" size={20} color={COLORS.info} />
                    </TouchableOpacity>

                    {/* 僅 admin 才能看到 編輯/刪除 */}
                    {isAdmin && (
                      <>
                        <TouchableOpacity style={{ marginRight: 10 }} onPress={() => handleEdit(item)}>
                          <AntDesign name="edit" size={20} color={COLORS.primary} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleDelete(item.patient_id)}>
                          <AntDesign name="delete" size={20} color={COLORS.surfacelight} />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </View>
              ))}

              <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 10 }}>
                <TouchableOpacity
                  onPress={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                  disabled={currentPage === 1}
                  style={{ marginHorizontal: 10, opacity: currentPage === 1 ? 0.5 : 1 }}
                >
                  <Text style={{ color: COLORS.primary }}>上一頁</Text>
                </TouchableOpacity>

                <Text style={{ alignSelf: 'center' }}>{currentPage} / {totalPages}</Text>

                <TouchableOpacity
                  onPress={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                  disabled={currentPage === totalPages}
                  style={{ marginHorizontal: 10, opacity: currentPage === totalPages ? 0.5 : 1 }}
                >
                  <Text style={{ color: COLORS.primary }}>下一頁</Text>
                </TouchableOpacity>
              </View>
              </>
            )}
        </View>

      <Text> </Text>
    <View style={[styles.container, {justifyContent: "center",alignItems: "center",}]}>
        {isAdmin && (
          <TouchableOpacity
          style={[styles.googleButton, { marginTop: 12 }]}
          onPress={openCreateModal} // ✅ Fixed navigation path
          activeOpacity={0.9}
        >
          <View style={styles.googleIconContainer}>
            <Ionicons
              name="person-add-outline"
              size={20}
              color={COLORS.surface}
            />
          </View>
          <Text style={[styles.googleButtonText2]}>新增患者</Text>
        </TouchableOpacity>
        )}

        <PatientCardModal
          visible={modalVisible}
          onClose={() => setModalVisible(false)}
          onSuccess={() => {
            fetchPatients();
            setModalVisible(false);
          }}
          patient={editingPatient}
      />
      
      <TouchableOpacity
        style={[styles.googleButton, {justifyContent: "center",alignItems: "center",}]}
        onPress={() => router.push("/(tabs)")} // ✅ Fixed navigation path
        activeOpacity={0.9}
      >
        <View style={[styles.googleIconContainer, {justifyContent: "center",alignItems: "center",}]}>
          <Ionicons
            name="chevron-back-circle-outline"
            size={20}
            color={COLORS.surfacelight}
          />
        </View>
      </TouchableOpacity>
    </View>
        <View style={[styles.loginSection, { marginBottom: 10 }]}>
          <Text style={styles.termsText}>
            By continuing, you agree to our Terms and Privacy Policy
          </Text>
        </View>
      </View>
    </KeyboardAwareScrollView>
    </>
  );
}

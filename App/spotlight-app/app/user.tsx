//使用者列表
import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, ActivityIndicator, Alert, ScrollView, TouchableOpacity} from 'react-native';
import { Card } from 'react-native-paper';
import { AntDesign, Ionicons } from "@expo/vector-icons";
import { COLORS } from "@/constants/theme";
import axios from 'axios';
import { useRouter } from "expo-router";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { styles } from "@/styles/auth.styles";
import EditUserCardModal from './EditUserCardModal';
import AddJobNumberModal from './AddJobNumberModal';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { getConfig } from "../configService";

type User = {
  user_id: string;
  nurse_id: string;
  name: string;
  role: string;
  email: string;
};

export default function User() {
  const { API_BASE } = getConfig();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentUserId, setCurrentUserId] = useState('');
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [canModify, setCanModify] = useState(false);
  const [currentNurseId, setCurrentNurseId] = useState('');
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searchResult, setSearchResult] = useState<any[] | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [jobModalVisible, setJobModalVisible] = useState(false);
  const [currentUser, setCurrentUser] = useState<{
    user_id: 'string';
    nurse_id: 'string';
    role: 'string';
  } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const dataToPaginate = searchResult !== null ? searchResult : users;
  const totalPages = Math.ceil(dataToPaginate.length / itemsPerPage);
  const currentUsers = dataToPaginate.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  // 取得當前登入者身份與使用者列表
  useEffect(() => {fetchData();}, []);

  const fetchData = async () => {
    try {
      const user_id = await AsyncStorage.getItem('user_id');
      if (!user_id) return;

      setCurrentUserId(user_id);

      const res = await axios.get(`${API_BASE}/user/${user_id}`);
      const userData = res.data;
      setCurrentUser(userData);
      setCurrentNurseId(userData?.nurse_id);
      
      const permRes = await axios.get(`${API_BASE}/permissions/${userData.nurse_id}`);
      const hasAdminPermissions = permRes.data?.can_modify;
      setIsAdmin(Boolean(hasAdminPermissions));

      if (hasAdminPermissions) {
        const all = await axios.get(`${API_BASE}/users`);
        setUsers(all.data);
      } else {
        setSelectedUser(userData); // 非管理者只看自己
      }
    } catch (error) {
      Alert.alert("錯誤", "無法取得使用者資料");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
      if (searchKeyword === "") {
        setSearchResult(null);  // 顯示全部資料
        setNotFound(false);     // 清除「找不到」訊息
      }
    }, [searchKeyword]);

  const handleSearch = async () => {
    if (!searchKeyword.trim()) return;

    try {
      const response = await axios.get(`${API_BASE}/users/search?keyword=${searchKeyword}`);
      setSearchResult(response.data);
      setNotFound(false);
      setCurrentPage(1);
    } catch (error) {
      setSearchResult([]);
      setNotFound(true);
      setCurrentPage(1);
    }
  };

  const handleEventRecord = (user: any) => {
    router.push({
      pathname: "/eventList",
      params: { nurseId: user.nurse_id }, // 可帶上參數讓事件頁顯示該人紀錄
    });
  };
  
  const handleEdit = async (user: any) => {
    setSelectedUser(user);
    setModalVisible(true);
    try {
      if (user.role === 'Director') {
        setCanModify(true); // Director 固定有管理權限
      } else {
        const res = await axios.get(`${API_BASE}/permissions/${user.nurse_id}`);
        setCanModify(Boolean(res.data?.can_modify));
      }
    } catch (error) {
      console.error("權限讀取失敗", error);
      setCanModify(false); // 若失敗預設無權限
    }
  };

  const handleDelete = (user: User) => {
    Alert.alert(
      "確認刪除",
      "確定要刪除此護理師資料嗎？此動作無法復原。",
      [
        { text: "取消", style: "cancel" },
        {
          text: "確定",
          style: "destructive",
          onPress: async () => {
            try {
              await axios.delete(`${API_BASE}/user/${user.nurse_id}`);
              alert("刪除成功");
              fetchData();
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

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#6200ea" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.user_container}>
      <View style={styles.brandSection}>
        <FontAwesome5 name="hospital" size={24} color="#878787" />
        <Text style={styles.appName}>護理師資料</Text>
        <Text> </Text>
        </View>
      {isAdmin && (
        <>
        <View style={{ width: "100%", alignSelf: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 10 }}>
          <View style={{ width: "50%" }}>
            <TextInput
              placeholder="輸入 護理師ID / 姓名 "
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
        <View style={[styles.userRow, { backgroundColor: '#eee', paddingVertical: 6 }]}>
          <Text style={[styles.rowText, { fontWeight: 'bold' }]}>護理師ID</Text>
          <Text style={[styles.rowText, { fontWeight: 'bold' }]}>姓名</Text>
          <Text style={[styles.rowText, { fontWeight: 'bold' }]}>email</Text>
          <Text style={{ width: 90 }}></Text>
        </View>
        {notFound ? (
          <Text style={{ color: "red" }}>未找到使用者資料</Text>) : 
          (
            <>
            {currentUsers.map((user: any) => (
              <View key={user.user_id} style={styles.userRow}>
                <Text style={styles.rowText}>{user.nurse_id}</Text>
                <Text style={styles.rowText}>{user.name}</Text>
                <Text style={styles.rowText}>{user.email}</Text>
                <View style={{ flexDirection: "row", marginTop: 5 }}>
                  <TouchableOpacity
                    style={{ marginRight: 10 }}
                    onPress={() => handleEventRecord(user)}
                  >
                    <AntDesign name="filetext1" size={24} color={COLORS.secondary} />
                  </TouchableOpacity>
                
                  <TouchableOpacity
                    style={{ marginRight: 10 }}
                    onPress={() => handleEdit(user)}
                  >
                    <AntDesign name="edit" size={24} color={COLORS.primary} />
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => handleDelete(user)}>
                    <AntDesign name="delete" size={24} color={COLORS.surfacelight} />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
            </>
          )}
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

          <TouchableOpacity
            style={[styles.googleButton, { justifyContent: "center",alignItems: "center",marginTop: 12 }]}
            onPress={() => setJobModalVisible(true)} // ✅ Fixed navigation path
            activeOpacity={0.9}
          >
            <View style={[styles.googleIconContainer,{ justifyContent: "center",alignItems: "center"}]}>
              <Ionicons
                name="person-add-outline"
                size={20}
                color={COLORS.surface}
              />
            </View>
            <Text style={[styles.googleButtonText2]}>新增工號</Text>
          </TouchableOpacity>
        </>
      )}
      <AddJobNumberModal
        visible={jobModalVisible}
        onClose={() => setJobModalVisible(false)}
        onSuccess={() => {
          setJobModalVisible(false);
          // 這裡可選擇刷新工號清單 (若有需要顯示)
        }}
      />
      {selectedUser && (
        <>
          {isAdmin ? (
            currentUser && (
              <EditUserCardModal
                visible={modalVisible}
                onClose={() => setModalVisible(false)}
                onSuccess={() => {
                  fetchData();
                  setModalVisible(false);
                }}
                user={selectedUser}
                setUser={setSelectedUser}
                canModify={canModify}
                setCanModify={setCanModify}
                isAdmin={isAdmin}
                currentNurseId={currentUser.nurse_id}
                currentUserId={currentUser.user_id}
                setUsers={setUsers}
                setSelectedUser={setSelectedUser}
              />
            )
          ):(
            <Card style={styles.card}>
            <Card.Content>
            <Text>身分證字號</Text>
            <TextInput value={selectedUser.user_id} editable={false} style={styles.disabledInput} />

            <Text>護理師ID</Text>
            <TextInput value={selectedUser.nurse_id} editable={false} style={styles.disabledInput} />

            <Text>姓名</Text>
            <TextInput
              value={selectedUser.name}
              editable={isAdmin}
              onChangeText={(text) => setSelectedUser({ ...selectedUser, name: text })}
              style={styles.disabledInput}
            />

            <Text>職位</Text>
              <TextInput value={selectedUser.role} editable={false} style={styles.disabledInput} />

            <Text>Email</Text>
            <TextInput
              value={selectedUser.email}
              editable={isAdmin}
              onChangeText={(text) => setSelectedUser({ ...selectedUser, email: text })}
              style={styles.disabledInput}
            />
            </Card.Content>
            </Card>
          )}
        </>
      )}

      {!isAdmin && (
        <TouchableOpacity
          style={[
            styles.googleButton,
            { justifyContent: "center", alignItems: "center", marginTop: 12 },
          ]}
          onPress={() =>
            router.push({
              pathname: "/eventList",
              params: { nurseId: currentNurseId }, // ✅ 傳入自己的 nurse_id
            })
          }
          activeOpacity={0.9}
        >
          <View
            style={[
              styles.googleIconContainer,
              { justifyContent: "center", alignItems: "center" },
            ]}
          >
            <Ionicons
              name="document-text-outline"
              size={20}
              color={COLORS.surface}
            />
          </View>
          <Text style={[styles.googleButtonText2]}>事件紀錄</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        style={[styles.googleButton, {justifyContent: "center",alignItems: "center",}]}
        onPress={() => router.push("/(tabs)")}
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
    </ScrollView>
  );
}
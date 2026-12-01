//編輯使用者
import React, { useState, useEffect } from 'react';
import { Modal, View, Text, TextInput, Switch, Alert, TouchableOpacity } from 'react-native';
import { COLORS } from "@/constants/theme";
import { Picker } from '@react-native-picker/picker';
import axios from 'axios';
import { getConfig } from "../configService";

type User = {
  user_id: string;
  nurse_id: string;
  name: string;
  role: string;
  email: string;
};

type EditUserCardModalProps = {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  user: User | null;
  setUser: (user: any) => void;
  canModify: boolean;
  setCanModify: (value: boolean) => void;
  isAdmin: boolean;
  currentNurseId: string;
  currentUserId: string;
  setUsers: React.Dispatch<React.SetStateAction<User[]>>;
  setSelectedUser: (user: any) => void;
}

export default function EditUserCardModal({visible, onClose, onSuccess, user, setUser, canModify, setCanModify, isAdmin, currentNurseId, currentUserId, setUsers, setSelectedUser }: EditUserCardModalProps) {
  const [user_id, setUser_id] = useState('');
  const [nurse_id, setNurse_id] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [email, setEmail] = useState('');
  const { API_BASE } = getConfig();

  useEffect(() => {
    if(user){
      setUser_id(user.user_id);
      setNurse_id(user.nurse_id);
      setName(user.name);
      setRole(user.role);
      setEmail(user.email);
    }
  }, [user]);

  const handleSave = async () => {
    try {
      const currentTime = new Date().toISOString().slice(0, 19).replace('T', ' ');

      await axios.put(`${API_BASE}/user/${user_id}`, {
        fullName: name,
        position: role,
        email: email,
        update_at: currentTime,
      });

      if (isAdmin) {
        if (nurse_id !== currentNurseId) {
          await axios.put(`${API_BASE}/permissions/${nurse_id}`, {
            nurse_id,
            can_modify: canModify,
            updated_by: currentNurseId,
          });
        } else {
          console.log('跳過權限更新：不允許更新自己權限');
        }
      } else {
        console.log('跳過權限更新：非管理者');
      }

      Alert.alert('成功', '資料已更新');

      setUsers((prevUsers) =>
        prevUsers.map((user) =>
          user.user_id === user_id ? { ...user, name, role, email } : user
        )
      );

      if (user_id === currentUserId) {
        setSelectedUser((prevUser: any) => ({
          ...prevUser,
          name,
          role,
          email,
        }));
      }
      onSuccess();
      onClose();
    } catch (error: any) {
      console.error('更新錯誤：', error.response?.data || error.message);
      Alert.alert('錯誤', error.response?.data?.message || '更新資料失敗');
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={{ flex: 1, backgroundColor: '#000000aa', justifyContent: 'center', padding: 20 }}>
      <View style={{ backgroundColor: 'white', borderRadius: 10, padding: 20 }}>
        <Text>身分證字號</Text>
        <TextInput value={user_id} editable={false} style={{ backgroundColor: '#eee' }} />

        <Text>護理師ID</Text>
        <TextInput value={nurse_id} editable={false} style={{ backgroundColor: '#eee' }} />

        <Text>姓名</Text>
        <TextInput
          value={name}
          editable={isAdmin}
          onChangeText={(text) => {
            setName(text);
            setUser((prev: any) => ({ ...prev, name: text }));
          }}
          style={{ borderColor: '#ccc', borderWidth: 1, padding: 8, borderRadius: 5, marginBottom: 10 }}
        />

        <Text>職位</Text>
        {isAdmin ? (
          <Picker
            selectedValue={role}
            onValueChange={(value) => {
              setRole(value);
              setUser((prev: any) => ({ ...prev, role: value }));
            }}
          >
            <Picker.Item label="Director" value="Director" />
            <Picker.Item label="HeadNurse" value="HeadNurse" />
            <Picker.Item label="Nurse" value="Nurse" />
          </Picker>
        ) : (
          <TextInput value={role} editable={false} style={{ backgroundColor: '#eee' }} />
        )}

        <Text>Email</Text>
        <TextInput
          value={email}
          editable={isAdmin}
          onChangeText={(text) => {
            setEmail(text);
            setUser((prev: any) => ({ ...prev, email: text }));
          }}
          style={{ borderColor: '#ccc', borderWidth: 1, padding: 8, borderRadius: 5, marginBottom: 10 }}
        />

        {isAdmin && (
          <>
            <Text>管理權限</Text>
            <Switch
              value={canModify}
              onValueChange={setCanModify}
              disabled={role === 'Director'}
            />
          </>
        )}

        <TouchableOpacity onPress={handleSave} style={{ backgroundColor: COLORS.primary, padding: 10, borderRadius: 5, marginBottom: 10 }}>
            <Text style={{ color: 'white', textAlign: 'center' }}>更新資料</Text>
        </TouchableOpacity>
        
        <TouchableOpacity onPress={onClose}>
            <Text style={{ color: COLORS.surfacelight, textAlign: 'center' }}>取消</Text>
        </TouchableOpacity>
      </View>
      </View>
    </Modal>
  );
};
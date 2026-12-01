//排班列表
import React, { useState, useEffect } from "react"; 
import { View, Text, TouchableOpacity, Alert, ScrollView } from "react-native";
import { AntDesign } from "@expo/vector-icons";
import { Calendar } from "react-native-calendars";
import { COLORS } from "@/constants/theme";
import AsyncStorage from "@react-native-async-storage/async-storage";
import ShiftCardModal from "../calendar";
import { Button } from "react-native-paper";
import { styles } from "@/styles/auth.styles";
import dayjs from "dayjs";
import axios from "axios";
import { getConfig } from "../../configService";

type Shift ={
  shift_id: string;
  nurse_id: string;
  patient_id: string;
  shift_start: string; // ISO string
  shift_end: string;
  bed_number: string;
}
type Marking = {
  marked?: boolean;
  dotColor?: string;
  selected?: boolean;
  selectedColor?: string;
  selectedTextColor?: string;
};
export default function BookmarksScreen() {
  const [selectedDate, setSelectedDate] = useState("");
  const [tasks, setTasks] = useState<{ [key: string]: any[] }>({});
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentNurseId, setCurrentNurseId] = useState("");
  const [modalVisible, setModalVisible] = useState(false);
  const [editingShift, setEditingShift] = useState<Shift | null>(null);
  const [markedShiftDates, setMarkedShiftDates] = useState<Record<string, Marking>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const { API_BASE } = getConfig();
  const itemsPerPage = 5;
  const totalPages = Math.ceil(shifts.length / itemsPerPage);
  const currentShifts = shifts.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

  useEffect(() => {
    (async () => {
      const user_id = await AsyncStorage.getItem("user_id");
      const res = await fetch(`${API_BASE}/user/${user_id}`);
      const user = await res.json();
      setCurrentNurseId(user.nurse_id);

      const permRes = await fetch(`${API_BASE}/permissions/${user.nurse_id}`);
      const perm = await permRes.json();
      setIsAdmin(Boolean(perm.can_modify));

      if (user.nurse_id) {
        const shiftRes = await fetch(`${API_BASE}/shifts/by-nurse/${user.nurse_id}`);
        const allShifts = await shiftRes.json();

        const shiftDateMap: Record<string, Marking> = {};
        allShifts.forEach((shift: any) => {
          const date = dayjs(shift.shift_start).format("YYYY-MM-DD");
          shiftDateMap[date] = { marked: true, dotColor: "blue" };
        });
        setMarkedShiftDates(shiftDateMap);
      }
    })();
  }, []);

  const loadShifts = async (date: string) => {
    if (!date) return;

    try {
      const res = await axios.get(`${API_BASE}/shifts?date=${date}`);
      let data = Array.isArray(res.data) ? res.data : [];

      // 非管理者只顯示自己的排班
      if (!isAdmin && currentNurseId) {
        data = data.filter(shift => shift.nurse_id === currentNurseId);
      }
      setShifts(data);
    } catch (error) {
      console.error("取得排班資料失敗：", error);
      setShifts([]);
    }
  };

  const handleDateSelect = (day: { dateString: string }) => {
    setSelectedDate(day.dateString);
    loadShifts(day.dateString);
  };

  const handleDelete = async (shift_id: string) => {
    Alert.alert(
      "確認刪除",
      "確定要刪除此排班資料嗎？此動作無法復原。",
      [
        { text: "取消", style: "cancel" },
        {
          text: "確定",
          style: "destructive",
          onPress: async () => {
            try {
              await axios.delete(`${API_BASE}/shifts/${shift_id}`);
              alert("刪除成功");
              loadShifts(selectedDate);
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
    setEditingShift(null);
    setShifts([]);
    setModalVisible(true);
  };

  const refreshMyMarkedDates = async (nurseId: string) => {
    const shiftRes = await fetch(`${API_BASE}/shifts/by-nurse/${nurseId}`);
    const allShifts = await shiftRes.json();

    const shiftDateMap: Record<string, any> = {};
    allShifts.forEach((shift: any) => {
      const date = dayjs(shift.shift_start).format("YYYY-MM-DD");
      shiftDateMap[date] = { marked: true, dotColor: "blue" };
    });
    setMarkedShiftDates(shiftDateMap);
  };

  const closeCreateModal = async () => {
    setModalVisible(false); 
    setEditingShift(null);
    await loadShifts(selectedDate);
    if (currentNurseId) {
      await refreshMyMarkedDates(currentNurseId);
    }
  };

  const markedDates: Record<string, Marking> = {
    ...markedShiftDates,
    ...(selectedDate ? {
      [selectedDate]: {
        ...(markedShiftDates[selectedDate] ?? {}),
        selected: true,
        selectedColor: "#ACD6FF",
        selectedTextColor: "#000",
      }
    } : {})
  };

  return (
    <View style={{ flex: 1, padding: 20 }}>
      <Text style={{ fontSize: 20, marginVertical: 10, fontWeight: 'bold' }}>排班列表 - {selectedDate}</Text>

      <Calendar markedDates={markedDates} onDayPress={handleDateSelect} style={{ marginBottom: 10 }} />

      {selectedDate && (
        <View style={{ flex: 1 }}>
          {shifts.length === 0 ? (
            <Text style={{ color: "gray" }}>目前無排班資料</Text>
          ) : (
            <>
              <View style={[styles.userRow, { backgroundColor: "#eee", paddingVertical: 6 }]}>
                <Text style={[styles.rowText, { fontWeight: "bold" }]}>護理師</Text>
                <Text style={[styles.rowText, { fontWeight: "bold" }]}>病患</Text>
                <Text style={[styles.rowText, { fontWeight: "bold" }]}>床位</Text>
                <Text style={[styles.rowText, { fontWeight: "bold" }]}>值班時間</Text>
                {isAdmin && <Text style={{ width: 60 }}></Text>}
              </View>
              <ScrollView style={{ flex: 1 }} nestedScrollEnabled={true}>
                {currentShifts.map((shift: any) => (
                  <View key={shift.shift_id} style={styles.userRow}>
                    <Text style={styles.rowText}>{String(shift.nurse_id ?? "無資料")}</Text>
                    <Text style={styles.rowText}>{String(shift.patient_id ?? "無資料")}</Text>
                    <Text style={styles.rowText}>{String(shift.bed_number ?? "無資料")}</Text>
                    <Text style={styles.rowText}>
                      {shift.shift_start
                        ? new Date(shift.shift_start.replace(" ", "T")).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                          })
                        : "無起始時間"}
                     -
                      {shift.shift_end
                        ? new Date(shift.shift_end.replace(" ", "T")).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                          })
                        : "無結束時間"}
                    </Text>

                    {isAdmin && (
                      <View style={{ flexDirection: "row", marginTop: 5 }}>
                        <TouchableOpacity
                          style={{ marginRight: 10 }}
                          onPress={() => {
                            setEditingShift(shift);
                            setModalVisible(true);
                          }}
                        >
                          <AntDesign name="edit" size={24} color={COLORS.primary} />
                        </TouchableOpacity>

                        <TouchableOpacity onPress={() => handleDelete(shift.shift_id)}>
                          <AntDesign name="delete" size={24} color={COLORS.surfacelight} />
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))}
              
                <View style={{ flexDirection: "row", justifyContent: "center", marginTop: 10 }}>
                  <TouchableOpacity
                    onPress={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                    style={{ marginHorizontal: 10, opacity: currentPage === 1 ? 0.5 : 1 }}
                  >
                    <Text style={{ color: COLORS.primary }}>上一頁</Text>
                  </TouchableOpacity>

                  <Text style={{ alignSelf: "center" }}>
                    {currentPage} / {totalPages}
                  </Text>

                  <TouchableOpacity
                    onPress={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    style={{ marginHorizontal: 10, opacity: currentPage === totalPages ? 0.5 : 1 }}
                  >
                  <Text style={{ color: COLORS.primary }}>下一頁</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </>
            
          )}
          <Text> </Text>
            {isAdmin && (
              <Button mode="contained" onPress={openCreateModal}>
                新增排班
              </Button>
            )}
          <Text> </Text>
          <Text> </Text>

          <ShiftCardModal
            visible={modalVisible}
            onClose={closeCreateModal}
            selectedDate={selectedDate}
            onRefresh={() => loadShifts(selectedDate)}
            shift={editingShift}
            currentNurseId={currentNurseId}
          />
        </View>
      )}
    </View>
  );
}
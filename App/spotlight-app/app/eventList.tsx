import React, { useEffect, useState } from "react";
import { View, Text, FlatList, ActivityIndicator, StyleSheet, Alert, TouchableOpacity, ScrollView, Dimensions  } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useLocalSearchParams, router } from "expo-router";
import { Picker } from "@react-native-picker/picker";
import { getConfig } from "../configService";
import { BarChart } from "react-native-chart-kit";

interface EventItem {
  event_time: string;
  bed_number: string;
  nurse: string;
  result: string;
}

export default function EventList() {
  const { nurseId: routeNurseId } = useLocalSearchParams();
  const { API_BASE } = getConfig();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [nurseId, setNurseId] = useState<string | null>(null);

  const [beds, setBeds] = useState<string[]>([]);
  const [selectedBed, setSelectedBed] = useState<string>("all");

  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  const [chartData, setChartData] = useState<any>(null);
  const [resultCategories] = useState<string[]>([
    "arrived",
    "no_nurse",
    "no_patient",
    "none",
  ]);

  const screenWidth = Dimensions.get("window").width;

  const init = async () => {
      try {
        const user_id = await AsyncStorage.getItem("user_id");
        if (!user_id) {
          Alert.alert("錯誤", "尚未登入，請重新登入");
          setLoading(false);
          return;
        }

        const userRes = await axios.get(`${API_BASE}/user/${user_id}`);
        const user = userRes.data;

        const activeNurseId = routeNurseId ? String(routeNurseId) : user.nurse_id;
        setNurseId(activeNurseId);

        const bedsRes = await axios.get(`${API_BASE}/beds`);
        setBeds(bedsRes.data || []);

        fetchEvents(activeNurseId, null, null, null);
      } catch (err) {
        Alert.alert("錯誤", "無法初始化事件頁面");
      } finally {
        setLoading(false);
      }
    };

  useEffect(() => {
    init();
  }, []);

  const fetchEvents = async (
    nurseId: string | null,
    bed: string | null,
    start: Date | null,
    end: Date | null
  ) => {
    try {
      const res = await axios.get(`${API_BASE}/events`, {
        params: {
          nurse_id: nurseId,
          bed_number: bed,
          start_date: start ? start.toISOString() : null,
          end_date: end ? end.toISOString() : null,
        },
      });
      const data: EventItem[] = res.data || [];
      setEvents(res.data);

      const uniqueBeds = Array.from(new Set(data.map((d) => d.bed_number).filter(Boolean)));
      setBeds((prev) => (uniqueBeds.length ? uniqueBeds : prev));

      buildChartData(data, uniqueBeds);
    } catch (err) {
      console.error("❌ 無法取得事件紀錄:", err);
      Alert.alert("錯誤", "無法取得事件紀錄");
    }
  };

  // 將資料轉為 chart-kit 格式
  const buildChartData = (data: EventItem[], bedList: string[]) => {
    // result -> {bed: count}
    const map: Record<string, Record<string, number>> = {};
    resultCategories.forEach((r) => (map[r] = {}));

    data.forEach((d) => {
      if (!d.bed_number || !map[d.result]) return;
      map[d.result][d.bed_number] = (map[d.result][d.bed_number] || 0) + 1;
    });

    const labels = resultCategories;
    const datasets = bedList.map((bed, i) => ({
      data: labels.map((r) => map[r][bed] || 0),
      color: () => `hsl(${(i * 60) % 360}, 70%, 50%)`,
    }));

    setChartData({
      labels,
      datasets,
      legend: bedList.length > 0 ? bedList : ["無資料"],
    });
  };

  const handleResetFilter = () => {
    setSelectedBed("all");
    setStartDate(null);
    setEndDate(null);
    fetchEvents(nurseId, null, null, null);
  };

  const handleFilter = () => {
    fetchEvents(
      nurseId,
      selectedBed === "all" ? null : selectedBed,
      startDate,
      endDate
    );
  };

  if (!loading && !nurseId) {
    return (
      <View style={styles.center}>
        <Text>找不到護理師識別，請返回重新選擇或重新登入。</Text>
        <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 10 }}>
          <Text style={{ color: "#007aff" }}>返回</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (loading) return <ActivityIndicator size="large" color="#000" style={{ flex: 1 }} />;

  return (
    <ScrollView style={{ flex: 1, padding: 16 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={styles.title}>事件紀錄</Text>
      
        <TouchableOpacity
          onPress={() => router.back()}
          style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "#A6A0ff", borderRadius: 6 }}
        >
          <Text style={{ color: "white", fontWeight: "bold" }}>返回</Text>
        </TouchableOpacity>
      </View>

      <View>
        <Text style={{ fontSize: 18 }}>篩選床位:</Text>
        <Picker selectedValue={selectedBed} onValueChange={(v) => setSelectedBed(v)}>
          <Picker.Item label="全部" value="all" />
          {beds.map((b) => (
            <Picker.Item key={b} label={b} value={b} />
          ))}
        </Picker>

        <Text style={{ fontSize: 18 }}>起始日期:</Text>
        <TouchableOpacity
          style={styles.dateBtn}
          onPress={() => setShowStartPicker(true)}
        >
          <Text>{startDate ? startDate.toLocaleDateString() : "選擇起始日期"}</Text>
        </TouchableOpacity>
        {showStartPicker && (
          <DateTimePicker
            value={startDate || new Date()}
            mode="date"
            display="default"
            onChange={(e, date) => {
              setShowStartPicker(false);
              if (date) setStartDate(date);
            }}
          />
        )}

        <Text style={{ fontSize: 18 }}>結束日期:</Text>
        <TouchableOpacity
          style={styles.dateBtn}
          onPress={() => setShowEndPicker(true)}
        >
          <Text>{endDate ? endDate.toLocaleDateString() : "選擇結束日期"}</Text>
        </TouchableOpacity>
        {showEndPicker && (
          <DateTimePicker
            value={endDate || new Date()}
            mode="date"
            display="default"
            onChange={(e, date) => {
              setShowEndPicker(false);
              if (date) setEndDate(date);
            }}
          />
        )}

        <TouchableOpacity style={styles.filterBtn} onPress={handleFilter}>
          <Text style={{ color: "#fff" }}>套用篩選</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleResetFilter} style={styles.resetFilterBtn}>
          <Text style={{ color: "#fff" }}>篩選重置</Text>
        </TouchableOpacity>
      </View>

      {/* 圖表區 */}
      <View style={{ marginVertical: 20 }}>
        {chartData ? (
          <BarChart
            data={chartData}
            width={screenWidth - 32}
            height={280}
            yAxisLabel=""
            yAxisSuffix=""
            fromZero
            showValuesOnTopOfBars
            chartConfig={{
              backgroundColor: "#fff",
              backgroundGradientFrom: "#fff",
              backgroundGradientTo: "#fff",
              decimalPlaces: 0,
              color: (opacity = 1) => `rgba(83, 71, 255, ${opacity})`,
              labelColor: (opacity = 1) => `rgba(0, 0, 0, ${opacity})`,
              propsForVerticalLabels: { fontSize: 12 },
              propsForHorizontalLabels: { fontSize: 12 },
            }}
            verticalLabelRotation={0}
            style={{
              borderRadius: 8,
              alignSelf: "center",
            }}
          />
        ) : (
          <Text style={{ textAlign: "center", marginTop: 16 }}>
            尚無事件資料可顯示
          </Text>
        )}
      </View>

      <FlatList
        data={events}
        keyExtractor={(item, index) => `${item.event_time}-${index}`}
        ListHeaderComponent={() => (
          <View style={[styles.row, { backgroundColor: "#f0f0f0" }]}>
            <Text style={[styles.cell, styles.header]}>時間</Text>
            <Text style={[styles.cell, styles.header]}>床位</Text>
            <Text style={[styles.cell, styles.header]}>護理師</Text>
            <Text style={[styles.cell, styles.header]}>狀態</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.cell}>
                {new Date(item.event_time).toLocaleString()}
            </Text>
            <Text style={styles.cell}>{item.bed_number}</Text>
            <Text style={styles.cell}>{item.nurse}</Text>
            <Text style={styles.cell}>{item.result}</Text>
          </View>
        )}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 21, fontWeight: "bold", marginBottom: 10 },
  filterBtn: { marginVertical: 8, padding: 10, backgroundColor: "#A6A0ff", alignItems: "center", borderRadius: 6 },
  resetFilterBtn: { marginVertical: 8, padding: 10, backgroundColor: "#5e53f7ff", alignItems: "center", borderRadius: 6 },
  row: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: "#ccc",
    padding: 8,
    borderRadius: 6,
  },
  cell: {
    flex: 1,
    textAlign: "center",
  },
  header: {
    fontWeight: "bold",
  },
  dateBtn: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 6,
    padding: 10,
    marginVertical: 5,
  },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
});

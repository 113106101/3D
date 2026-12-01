import React, { useEffect, useState, useMemo } from "react";
import {View, Text, ActivityIndicator, FlatList, Image, StyleSheet, TouchableOpacity, ScrollView, Alert, Dimensions} from "react-native";
import { useLocalSearchParams } from "expo-router";
import axios from "axios";
import { router } from "expo-router";
import ImageViewing from "react-native-image-viewing";
import DateTimePicker from "@react-native-community/datetimepicker";
import { getConfig } from "../configService";
import { BarChart } from "react-native-chart-kit";
const { API_BASE, API_PHOTO } = getConfig();
const FILES_PREFIX = `${API_PHOTO}/files/`;
const screenWidth = Dimensions.get("window").width;

type CameraRow = {
  camera_serial: string;
  bed_number: string;
};

type RecordRow = {
  id: number;
  created_at: string;
  sacrum_class?: string | null;
  sacrum_side?: string | null;
  heel_class?: string | null;
  image_rel_annotated?: string | null;
  image_rel_depth_panel?: string | null;
  image_rel_raw?: string | null;
};

function makeFileUrl(rel?: string | null): string | undefined {
  if (!rel) return undefined;
  const clean = rel.startsWith("/") ? rel.slice(1) : rel;
  return FILES_PREFIX + clean;
}

export default function PhotoPage() {
  const { bed_number } = useLocalSearchParams<{ bed_number: string }>();

  const [camera, setCamera] = useState<CameraRow | null>(null);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string>("");

  const [visible, setVisible] = useState(false);
  const [currentImage, setCurrentImage] = useState<string | null>(null);
  const [taking, setTaking] = useState(false);

  const [startDate, setStartDate] = useState<Date | null>(null);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  async function loadRecords(cam_serial: string, start?: Date | null, end?: Date | null) {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/records`, {
        params: {
          camera_serial: cam_serial,
          start_date: start ? start.toISOString() : null,
          end_date: end ? end.toISOString() : null,
          limit: 20,
        },
      });
      setRecords(res.data ?? []);
    } catch (e: any) {
      setMsg(String(e?.message || e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        setLoading(true);
        setMsg("");

        const camRes = await axios.get(`${API_BASE}/cameras`, { params: { bed_number } });
        if (!mounted) return;

        if (!camRes.data.length) {
          setMsg(`找不到 bed_number=${bed_number} 的相機`);
          setCamera(null);
          setRecords([]);
          return;
        }

        const cam = camRes.data[0];
        setCamera(cam);
        await loadRecords(cam.camera_serial); // 初始載入
      } catch (e: any) {
        if (!mounted) return;
        setMsg(String(e?.message || e));
      } finally {
        if (mounted) setLoading(false);
      }
    }

    load();
    return () => { mounted = false; };
  }, [bed_number]);

  const openImage = (url?: string) => {
    if (!url) return;
    setCurrentImage(url);
    setVisible(true);
  };

  const takePhoto = async () => {
    try {
      setTaking(true);
      await axios.post(`${API_BASE}/beds/${bed_number}/shoot`);
      Alert.alert("成功", `已觸發拍攝（床位 ${bed_number}）`);

      if (camera) await loadRecords(camera.camera_serial);
    } catch (err: any) {
      Alert.alert("拍攝失敗", err.message || "未知錯誤");
    } finally {
      setTaking(false);
    }
  };

  const { sacrumStats, heelStats } = useMemo(() => {
    const sacrumMap: Record<string, number> = {};
    const heelMap: Record<string, number> = {};

    for (const r of records) {
      if (r.sacrum_class) sacrumMap[r.sacrum_class] = (sacrumMap[r.sacrum_class] || 0) + 1;
      if (r.heel_class) heelMap[r.heel_class] = (heelMap[r.heel_class] || 0) + 1;
    }

    return {
      sacrumStats: {
        labels: Object.keys(sacrumMap),
        data: Object.values(sacrumMap),
      },
      heelStats: {
        labels: Object.keys(heelMap),
        data: Object.values(heelMap),
      },
    };
  }, [records]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
        <Text style={{ marginTop: 8 }}>載入中…</Text>
      </View>
    );
  }

  if (msg) {
    return (
      <View style={styles.center}>
        <Text>{msg}</Text>
      </View>
    );
  }

return (
  <ScrollView style={{ flex: 1, padding: 12 }}>
    {/* 上方標題與按鈕 */}
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      <Text style={styles.title}>病床 {bed_number}</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TouchableOpacity
          onPress={takePhoto}
          disabled={taking}
          style={[styles.actionBtn, { backgroundColor: taking ? "#ccc" : "#9488fdff" }]}
        >
          <Text style={styles.actionText}>{taking ? "拍攝中…" : "拍攝"}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.actionBtn, { backgroundColor: "#afaafdff" }]}
        >
          <Text style={styles.actionText}>返回</Text>
        </TouchableOpacity>
      </View>
    </View>

    {/* 篩選區塊 */}
    <View style={styles.filterContainer}>
      <Text style={styles.filterLabel}>起始日期：</Text>
      <TouchableOpacity onPress={() => setShowStartPicker(true)} style={styles.dateBtn}>
        <Text>{startDate ? startDate.toLocaleDateString() : "選擇起始日期"}</Text>
      </TouchableOpacity>

      <Text style={styles.filterLabel}>結束日期：</Text>
      <TouchableOpacity onPress={() => setShowEndPicker(true)} style={styles.dateBtn}>
        <Text>{endDate ? endDate.toLocaleDateString() : "選擇結束日期"}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.filterBtn}
        onPress={() => camera && loadRecords(camera.camera_serial, startDate, endDate)}
      >
        <Text style={{ color: "white" }}>套用篩選</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.resetFilterBtn}
        onPress={() => {
          setStartDate(null);
          setEndDate(null);
          camera && loadRecords(camera.camera_serial);
        }}
      >
        <Text style={{ color: "white" }}>篩選重置</Text>
      </TouchableOpacity>
    </View>

    {/* 日期選擇器 */}
    {showStartPicker && (
      <DateTimePicker
        value={startDate || new Date()}
        mode="date"
        onChange={(e, d) => {
          setShowStartPicker(false);
          if (d) setStartDate(d);
        }}
      />
    )}
    {showEndPicker && (
      <DateTimePicker
        value={endDate || new Date()}
        mode="date"
        onChange={(e, d) => {
          setShowEndPicker(false);
          if (d) setEndDate(d);
        }}
      />
    )}

    {/* 圖表區 */}
    <View style={{ marginVertical: 10 }}>
      <Text style={styles.chartTitle}>薦骨擺位統計</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <BarChart
          data={{
            labels: sacrumStats.labels,
            datasets: [{ data: sacrumStats.data }],
          }}
          width={Math.max(screenWidth, sacrumStats.labels.length * 80)}
          height={350}
          yAxisLabel=""
          yAxisSuffix=""
          chartConfig={{
            backgroundGradientFrom: "#ffffff",
            backgroundGradientTo: "#ffffff",
            color: (opacity = 1) => `rgba(148, 136, 253, ${opacity})`,
            labelColor: () => "#333",
          }}
          verticalLabelRotation={25}
          fromZero
          showValuesOnTopOfBars
          style={{ borderRadius: 12 }}
        />
      </ScrollView>

      <Text style={styles.chartTitle}>足跟擺位統計</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <BarChart
          data={{
            labels: heelStats.labels,
            datasets: [{ data: heelStats.data }],
          }}
          width={Math.max(screenWidth, heelStats.labels.length * 80)}
          height={220}
          yAxisLabel=""
          yAxisSuffix=""
          chartConfig={{
            backgroundGradientFrom: "#ffffff",
            backgroundGradientTo: "#ffffff",
            color: (opacity = 1) => `rgba(175, 170, 253, ${opacity})`,
            labelColor: () => "#333",
          }}
          fromZero
          showValuesOnTopOfBars
          style={{ borderRadius: 12 }}
        />
      </ScrollView>
    </View>

    {/* 表格區 */}
    <View style={{ marginTop: 10 }}>
      <ScrollView horizontal>
      <FlatList
        data={records}
        keyExtractor={(item) => String(item.id)}
        ListHeaderComponent={() => (
          <View style={[styles.row, { backgroundColor: "#f0f0f0" }]}>
            <Text style={[styles.cell, styles.header]}>編號</Text>
            <Text style={[styles.cell, styles.header]}>時間</Text>
            <Text style={[styles.cell, styles.header]}>薦骨擺位</Text>
            <Text style={[styles.cell, styles.header]}>朝向</Text>
            <Text style={[styles.cell, styles.header]}>足跟擺位</Text>
            <Text style={[styles.cell, styles.header]}>rgb圖</Text>
            <Text style={[styles.cell, styles.header]}>深度圖</Text>
            <Text style={[styles.cell, styles.header]}>原圖</Text>
          </View>
        )}
        renderItem={({ item }) => {
          const annotatedUrl = makeFileUrl(item.image_rel_annotated);
          const depthUrl = makeFileUrl(item.image_rel_depth_panel);
          const rawUrl = makeFileUrl(item.image_rel_raw);

          return (
            <View style={styles.row}>
              <Text style={styles.cell}>{item.id}</Text>
              <Text style={styles.cell}>
                {new Date(item.created_at).toLocaleString()}
              </Text>
              <Text style={styles.cell}>{item.sacrum_class ?? "-"}</Text>
              <Text style={styles.cell}>{item.sacrum_side ?? "-"}</Text>
              <Text style={styles.cell}>{item.heel_class ?? "-"}</Text>

              {/* 點擊圖片會打開 Modal */}
              <Text style={styles.chartTitle}>    </Text>
              <TouchableOpacity onPress={() => openImage(annotatedUrl)}>
                {annotatedUrl ? (
                  <Image style={styles.thumb} source={{ uri: annotatedUrl }} />
                ) : (
                  <Text style={styles.na}>N/A</Text>
                )}
              </TouchableOpacity>
              <Text style={styles.chartTitle}>    </Text>
              <TouchableOpacity onPress={() => openImage(depthUrl)}>
                {depthUrl ? (
                  <Image style={styles.thumb} source={{ uri: depthUrl }} />
                ) : (
                  <Text style={styles.na}>N/A</Text>
                )}
              </TouchableOpacity>
              <Text style={styles.chartTitle}>    </Text>
              <TouchableOpacity onPress={() => openImage(rawUrl)}>
                {rawUrl ? (
                  <Image style={styles.thumb} source={{ uri: rawUrl }} />
                ) : (
                  <Text style={styles.na}>N/A</Text>
                )}
              </TouchableOpacity>
            </View>
          );
        }}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      />
      <Text style={styles.chartTitle}> </Text>
      <Text style={styles.chartTitle}> </Text>
      <Text style={styles.chartTitle}> </Text>
      </ScrollView>
    </View>

    {/* 大圖 Modal */}
    <ImageViewing
      images={currentImage ? [{ uri: currentImage }] : []}
      imageIndex={0}
      visible={visible}
      onRequestClose={() => setVisible(false)}
    />
  </ScrollView>
);
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 18, fontWeight: "bold", marginBottom: 8 },
  thumb: { width: 80, height: 48, borderRadius: 4, backgroundColor: "#eee" },
  na: { color: "#999" },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  actionText: { color: "#fff", fontWeight: "bold" },

  filterContainer: { marginVertical: 8 },
  filterLabel: { fontSize: 16, marginTop: 10 },
  dateBtn: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 6,
    padding: 10,
    marginVertical: 5,
  },
  filterBtn: {
    backgroundColor: "#A6A0ff",
    alignItems: "center",
    padding: 10,
    borderRadius: 6,
    marginTop: 10,
  },
  resetFilterBtn: {
    backgroundColor: "#5e53f7ff",
    alignItems: "center",
    padding: 10,
    borderRadius: 6,
    marginTop: 8,
  },

  chartTitle: { fontSize: 18, fontWeight: "bold", textAlign: "center", marginVertical: 8 },
  row: { flexDirection: "row", borderWidth: 1, borderColor: "#ccc", padding: 8, borderRadius: 6 },
  cell: { width: 100, textAlign: "center" },
  header: { fontWeight: "bold" },
});

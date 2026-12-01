import { View, Text, Image } from "react-native";
import React from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { styles } from "@/styles/auth.styles";
import { COLORS } from "@/constants/theme";
import { Divider } from "@rneui/themed";

export default function GuideScreen() {
  return (
    <SafeAreaProvider>
      <KeyboardAwareScrollView>
        <View
          style={[
            styles.container,
            { justifyContent: "center", alignItems: "center" },
          ]}
        >
          <Text style={[styles.appName, { fontSize: 35, marginBottom: 20 }]}>
            翻身擺位怎麼做?
          </Text>

          <Text
            style={[
              styles.appName,
              { fontSize: 27, color: COLORS.secondary, marginBottom: 10 },
            ]}
          >
            翻身擺位前準備
          </Text>

          <View
            style={[
              styles.illustrationContainer,
              { marginBottom: 15, marginTop: -15 },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G1.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>1.</Text>
                準備用物：枕頭、翻身枕
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G2.jpg")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>2.</Text>
                洗手！
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G3.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>3.</Text>
                確認病人狀態，避免餵食後翻身
              </Text>
            </View>
          </View>
          <Divider
            style={{ width: "80%", margin: 30 }}
            color={COLORS.grey}
            width={0.5}
            orientation="horizontal"
          />
          <View
            style={[
              styles.illustrationContainer,
              { marginBottom: 15, marginTop: -15 },
            ]}
          >
            <Text
              style={[
                styles.appName,
                { fontSize: 27, color: COLORS.secondary, marginBottom: 10 },
              ]}
            >
              如何執行翻身擺位
            </Text>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G4.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>1.</Text>
                調整病床高度至腰部，放下單側床欄
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G5.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>2.</Text>
                三段式移動身體，移向翻身者{"\n"}
                <Text style={{ fontWeight: "bold", color: COLORS.surface }}>
                  頭
                </Text>
                →腰→腳
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G6.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>2.</Text>
                三段式移動身體，移向翻身者{"\n"}
                頭→
                <Text style={{ fontWeight: "bold", color: COLORS.surface }}>
                  腰
                </Text>
                →腳
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G7.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>2.</Text>
                三段式移動身體，移向翻身者{"\n"}
                頭→腰→
                <Text style={{ fontWeight: "bold", color: COLORS.surface }}>
                  腳
                </Text>
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G8.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>3.</Text>
                確認病人身體成一直線
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G9.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>4.</Text>
                站至對側讓病人手抱胸
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G10.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>5.</Text>
                彎曲膝蓋
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G11.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>6.</Text>
                扶持大關節翻身{"\n"}
                (肩膀，髖部)
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G12.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>7.</Text>
                支托凹陷處(放置翻身枕，支托病人腰部，避免懸空)。
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G13.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>8.</Text>
                拉出骨突處的肢體
                <Text style={{ fontWeight: "bold", color: COLORS.surface }}>
                  肩膀
                </Text>
                、髖部
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G14.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>8.</Text>
                拉出骨突處的肢體肩膀、
                <Text style={{ fontWeight: "bold", color: COLORS.surface }}>
                  髖部
                </Text>
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G15.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>9.</Text>
                支托凹陷處(放置翻身枕，支托病人膝窩，避免懸空)。
              </Text>
            </View>
          </View>

          <Divider
            style={{ width: "80%", margin: 30 }}
            color={COLORS.grey}
            width={0.5}
            orientation="horizontal"
          />
          <View style={[styles.illustrationContainer,{ marginBottom: 15, marginTop: -15 },]}>
            <Text
              style={[
                styles.appName,
                { fontSize: 27, color: COLORS.secondary, marginBottom: 10 },
              ]}
            >
              翻身擺位後
            </Text>
          </View>

            <View style={{ flexDirection: "row", alignItems: "center"}}>
              <Image
                source={require("assets/images/G16.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>1.</Text>
                蓋好棉被
              </Text>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Image
                source={require("assets/images/G17.png")}
                style={[
                  styles.illustration,
                  { width: 176, height: 120, margin: 10, marginBottom: 1 },
                ]}
              />
              <Text style={[styles.tagline, { fontSize: 18, flex: 1 }]}>
                <Text style={{ fontWeight: "bold" }}>2.</Text>
                拉起雙側床欄
              </Text>
            </View>
          </View>

          <Divider
            style={{ width: "80%", margin: 30 }}
            color={COLORS.grey}
            width={0.5}
            orientation="horizontal"
          />
          <View
            style={[
              styles.illustrationContainer,
              { marginBottom: 15, marginTop: -15 },
            ]}
          >
            <Text
              style={[
                styles.appName,
                { fontSize: 27, color: COLORS.secondary, marginBottom: 10 },
              ]}
            >
              翻身擺位後
            </Text>
            </View>

          <View style={{ alignItems: "flex-start", paddingHorizontal: 20 }}>
            <Text
              style={[
                styles.tagline,
                { fontSize: 20, textAlign: "left", textTransform: "none" },
              ]}
            >
              <Text style={{ fontWeight: "bold" }}>1.</Text>
              每兩小時協助翻身。
            </Text>

            <Text style={[styles.tagline, { fontSize: 20, textAlign: "left" }]}>
              <Text style={{ fontWeight: "bold" }}>2.</Text>
              使用翻身枕支托，避免使用棉被因無彈性。
            </Text>

            <Text
              style={[
                styles.tagline,
                { fontSize: 20, flex: 1, textAlign: "right" },
              ]}
            >
              <Text style={{ fontWeight: "bold" }}>3.</Text>
              保持床單、被褥平整。
            </Text>

            <Text style={[styles.tagline, { fontSize: 20, flex: 1 }]}>
              <Text style={{ fontWeight: "bold" }}>4.</Text>
              翻身時予以支托關節處，避免拉扯。
            </Text>

            <Text style={[styles.tagline, { fontSize: 20, flex: 1 }]}>
              <Text style={{ fontWeight: "bold" }}>5.</Text>
              翻身後避免骨突處受壓(如耳、肩膀、手肘、髖部)
            </Text>

            <Text style={[styles.tagline, { fontSize: 20, flex: 1 }]}>
              <Text style={{ fontWeight: "bold" }}>6.</Text>
              灌食後一小時內不翻身。
            </Text>

            <Text style={[styles.tagline, { fontSize: 20, flex: 1 }]}>
              <Text style={{ fontWeight: "bold" }}>7.</Text>
              翻身同時可協助拍背、被動關節運動。
            </Text>
            <Text> </Text>
            <Text> </Text>
          </View>
      </KeyboardAwareScrollView>
    </SafeAreaProvider>
  );
}

import { Image } from "expo-image";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SFSymbol } from "sf-symbols-typescript";

import { useI18n } from "@/lib/i18n";
import type { Key } from "@/lib/i18n/translate";
import { readable } from "@/lib/layout";
import { setWelcomed, useLibrary } from "@/lib/library";

import { Block, type BlockTone } from "./Block";
import { NBButton } from "./Button";
import { Icon } from "./Icon";
import { T } from "./T";

const POINTS: { icon: SFSymbol; text: Key; tone: BlockTone }[] = [
  { icon: "plus", text: "welcome.import", tone: "tangerine" },
  { icon: "headphones", text: "welcome.read", tone: "teal" },
  { icon: "lock", text: "welcome.local", tone: "magenta" },
];

/** First launch: what Lectoria is, in one screen, with no sign-up. Shown once, over the home screen. */
export function Welcome() {
  const insets = useSafeAreaInsets();
  const { ready, welcomed } = useLibrary();
  const { t } = useI18n();
  if (!ready || welcomed) return null;
  return (
    <View style={StyleSheet.absoluteFill} className="bg-background" accessibilityViewIsModal>
      <ScrollView contentContainerStyle={{ ...readable, flexGrow: 1, paddingTop: insets.top + 32, paddingBottom: insets.bottom + 24, paddingHorizontal: 20 }}>
        <View className="flex-1 justify-center gap-margin">
          <View className="flex-row">
            <View className="overflow-hidden rounded-hero border-2 border-ink">
              <Image source={require("../../assets/logo.png")} style={{ width: 88, height: 88 }} contentFit="cover" />
            </View>
          </View>
          <View className="gap-stack">
            <T variant="caption" className="font-sans-bold">
              {t("welcome.title")}
            </T>
            <T variant="display" accessibilityRole="header">
              {t("welcome.promise")}
            </T>
          </View>
          <View className="gap-item">
            {POINTS.map((p) => (
              <Block key={p.text} className="min-h-[64px] flex-row items-center gap-item px-inset py-item">
                <View className={`h-[40px] w-[40px] items-center justify-center rounded-control border-2 border-ink ${{ tangerine: "bg-tangerine", teal: "bg-teal", magenta: "bg-magenta" }[p.tone as "tangerine" | "teal" | "magenta"]}`}>
                  <Icon name={p.icon} size={20} tone="onAccent" />
                </View>
                <T variant="heading" className="flex-1">
                  {t(p.text)}
                </T>
              </Block>
            ))}
          </View>
        </View>
        <NBButton label={t("welcome.start")} tone="sun" onPress={setWelcomed} outerClassName="mt-margin" />
      </ScrollView>
    </View>
  );
}

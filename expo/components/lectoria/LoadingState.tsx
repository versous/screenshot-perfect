import { ActivityIndicator, View } from "react-native";

import { useThemeColors } from "@/lib/theme";

import { T } from "./T";

export function LoadingState({ label = "Chargement…" }: { label?: string }) {
  const c = useThemeColors();
  return (
    <View accessibilityRole="progressbar" className="items-center justify-center gap-stack px-margin py-pause">
      <ActivityIndicator size="large" color={c.foreground} />
      <T variant="caption" className="text-center">
        {label}
      </T>
    </View>
  );
}

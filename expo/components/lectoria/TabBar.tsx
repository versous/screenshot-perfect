import type { BottomTabBarProps } from "expo-router/js-tabs";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { tick } from "@/lib/haptics";
import { useI18n } from "@/lib/i18n";
import { tabs } from "@/lib/tabs";
import { useToastClearance } from "@/lib/toast-clearance";
import { cn } from "@/lib/utils";

import { Icon } from "./Icon";
import { T } from "./T";

/** Fixed bottom navigation: four labelled tabs, the current one stamped in sun yellow. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  // 8 pt of padding above the 56 pt tabs: confirmations rise clear of the bar.
  useToastClearance(72);
  return (
    <View
      accessibilityRole="tablist"
      className="flex-row border-t-2 border-ink bg-card px-stack pt-stack"
      style={{ paddingBottom: Math.max(insets.bottom, 8) }}
    >
      {state.routes.map((route, index) => {
        const tab = tabs.find((x) => x.name === route.name);
        if (!tab) return null;
        const focused = state.index === index;
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityLabel={t(tab.title)}
            accessibilityState={{ selected: focused }}
            onPress={() => {
              const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) {
                tick();
                navigateToTab(route.key);
              }
            }}
            className="min-h-[56px] flex-1 items-center justify-center gap-[2px] active:opacity-70"
          >
            <View
              className={cn(
                "h-[32px] w-[56px] items-center justify-center rounded-full border-2",
                focused ? "border-ink bg-sun" : "border-transparent",
              )}
            >
              <Icon name={focused ? tab.iconSelected : tab.icon} size={22} tone={focused ? "onAccent" : "ink"} />
            </View>
            <T
              numberOfLines={1}
              className={cn(
                "text-[12px] leading-[16px] text-foreground",
                focused ? "font-sans-bold" : "font-sans-medium",
              )}
            >
              {t(tab.title)}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

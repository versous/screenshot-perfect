import type { ReactNode } from "react";
import { Modal, Platform, Pressable, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SFSymbol } from "sf-symbols-typescript";

import { useI18n } from "@/lib/i18n";
import { READABLE_WIDTH } from "@/lib/layout";
import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

import { Icon } from "./Icon";
import { T } from "./T";

type ChipProps = { label: string; selected?: boolean; onPress: () => void; icon?: SFSymbol; accessibilityLabel?: string };

/** Filter chip: the selected one is filled with ink, so it is the strongest of its row. */
export function Chip({ label, selected, onPress, icon, accessibilityLabel }: ChipProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      className={cn(
        "min-h-[44px] flex-row items-center justify-center gap-inline rounded-full border-2 border-ink px-inset active:opacity-70",
        selected ? "bg-foreground" : "bg-card",
      )}
    >
      {icon ? <Icon name={icon} size={18} tone={selected ? "paper" : "ink"} /> : null}
      <T variant="strong" className={selected ? "text-background" : "text-foreground"}>
        {label}
      </T>
    </Pressable>
  );
}

type SearchFieldProps = { value: string; onChangeText: (text: string) => void; placeholder: string; onSubmit?: () => void };

export function SearchField({ value, onChangeText, placeholder, onSubmit }: SearchFieldProps) {
  const c = useThemeColors();
  const { t } = useI18n();
  return (
    <View className="min-h-[50px] flex-row items-center gap-stack rounded-control border-2 border-ink bg-card pl-item pr-inline">
      <Icon name="magnifyingglass" size={22} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.mutedForeground}
        accessibilityLabel={placeholder}
        returnKeyType="search"
        onSubmitEditing={onSubmit}
        autoCorrect={false}
        className="min-h-[46px] flex-1 font-sans text-[16px] text-foreground"
        // The field's own outline already shows focus; the browser ring would double it in the web preview.
        style={Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : undefined}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("search.clear")}
          onPress={() => onChangeText("")}
          className="h-[44px] w-[44px] items-center justify-center active:opacity-60"
        >
          <Icon name="xmark.circle.fill" size={22} tone="muted" />
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View className="min-h-[44px] flex-row items-center justify-between gap-item">
      <T variant="title" accessibilityRole="header" className="flex-1">
        {children}
      </T>
      {action}
    </View>
  );
}

export type SheetAction = { label: string; icon: SFSymbol; onPress: () => void; destructive?: boolean };

type ActionSheetProps = { visible: boolean; title: string; subtitle?: string; actions: SheetAction[]; onClose: () => void };

/** Menu of actions on one thing, rising from the bottom edge. */
export function ActionSheet({ visible, title, subtitle, actions, onClose }: ActionSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useI18n();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 justify-end">
        <Pressable accessibilityLabel={t("menu.close")} onPress={onClose} className="absolute inset-0" />
        <View
          className="w-full self-center rounded-t-hero border-2 border-b-0 border-ink bg-background px-margin pt-margin"
          style={{ paddingBottom: insets.bottom + 20, maxWidth: READABLE_WIDTH }}
        >
          <T variant="title" numberOfLines={2}>
            {title}
          </T>
          {subtitle ? <T variant="caption">{subtitle}</T> : null}
          <View className="mt-inset overflow-hidden rounded-card border-2 border-ink bg-card">
            {actions.map((a, i) => (
              <Pressable
                key={a.label}
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  a.onPress();
                }}
                className={cn(
                  "min-h-[54px] flex-row items-center gap-item px-inset active:bg-secondary",
                  i > 0 && "border-t-2 border-ink",
                )}
              >
                <Icon name={a.icon} size={22} tone={a.destructive ? "destructive" : "ink"} />
                <T variant="strong" className={cn("flex-1", a.destructive && "text-destructive")}>
                  {a.label}
                </T>
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            className="mt-item min-h-[48px] items-center justify-center rounded-control border-2 border-ink bg-card active:bg-secondary"
          >
            <T variant="heading">{t("common.cancel")}</T>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

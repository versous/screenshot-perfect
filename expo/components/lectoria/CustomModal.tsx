import type { ReactNode } from "react";
import { Modal, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { READABLE_WIDTH } from "@/lib/layout";
import { cn } from "@/lib/utils";

import { T } from "./T";

type Props = {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
};

export function CustomModal({ visible, title, onClose, children, className }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 items-center justify-center bg-foreground/40 px-margin">
        <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={onClose} className="absolute inset-0" />
        <View
          className={cn("w-full rounded-card border-2 border-ink bg-background p-margin", className)}
          style={{ maxWidth: READABLE_WIDTH, marginBottom: Platform.OS === "android" ? insets.bottom : 0 }}
        >
          <T variant="title" accessibilityRole="header">
            {title}
          </T>
          <View className="mt-item">{children}</View>
        </View>
      </View>
    </Modal>
  );
}

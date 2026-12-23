import type { ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { tick } from "@/lib/haptics";
import { tempo } from "@/lib/motion";
import { radius } from "@/lib/theme";
import { cn } from "@/lib/utils";

export type BlockTone = "card" | "ground" | "sun" | "tangerine" | "teal" | "magenta" | "ink";

const tones: Record<BlockTone, string> = {
  card: "bg-card",
  ground: "bg-background",
  sun: "bg-sun",
  tangerine: "bg-tangerine",
  teal: "bg-teal",
  magenta: "bg-magenta",
  ink: "bg-foreground",
};

export type BlockProps = {
  children: ReactNode;
  tone?: BlockTone;
  /** Offset of the hard shadow in points; 0 draws a flat outlined surface. */
  depth?: number;
  corner?: keyof typeof radius | "pill";
  /** Classes for the outlined face (padding, layout of the content). */
  className?: string;
  /** Classes for the outer box (flex, width, margins). */
  outerClassName?: string;
  outerStyle?: ViewStyle;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
};

/**
 * The Lectoria surface: a thick ink outline over a hard offset shadow. With `onPress` it is a button that is stamped
 * into its shadow while pressed.
 */
export function Block({
  children,
  tone = "card",
  depth = 4,
  corner = "card",
  className,
  outerClassName,
  outerStyle,
  onPress,
  disabled,
  accessibilityLabel,
}: BlockProps) {
  const pressed = useSharedValue(0);
  const r = corner === "pill" ? 999 : radius[corner];
  const d = disabled ? 0 : depth;
  const face = useAnimatedStyle(() => ({
    transform: [{ translateX: pressed.value * d }, { translateY: pressed.value * d }],
  }));

  const body = (
    <>
      {d > 0 ? (
        <View
          pointerEvents="none"
          className="absolute bg-ink"
          style={{ top: d, left: d, right: -d, bottom: -d, borderRadius: r }}
        />
      ) : null}
      {/* NativeWind classes go on a plain View: the animated wrapper only carries the press offset. */}
      <Animated.View style={face}>
        <View
          className={cn("border-2 border-ink", tones[tone], disabled && "opacity-50", className)}
          style={{ borderRadius: r }}
        >
          {children}
        </View>
      </Animated.View>
    </>
  );

  const box = { marginRight: depth, marginBottom: depth, ...outerStyle };

  if (!onPress) {
    return (
      <View className={outerClassName} style={box}>
        {body}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => {
        tick();
        pressed.value = withSpring(1, { dampingRatio: 1, duration: tempo.press });
      }}
      onPressOut={() => {
        pressed.value = withSpring(0, { dampingRatio: 1, duration: tempo.press });
      }}
      className={outerClassName}
      style={box}
    >
      {body}
    </Pressable>
  );
}

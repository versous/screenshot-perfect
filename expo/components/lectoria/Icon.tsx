import { SymbolView } from "expo-symbols";
import type { SFSymbol } from "sf-symbols-typescript";

import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

type IconProps = {
  name: SFSymbol;
  size?: number;
  /** `ink` follows the appearance; `onAccent` stays dark for use on a coloured block; `paper` is the ground colour. */
  tone?: "ink" | "onAccent" | "muted" | "paper" | "destructive";
};

export function Icon({ name, size = 22, tone = "ink" }: IconProps) {
  const c = useThemeColors();
  const color = {
    ink: c.foreground,
    onAccent: c.onAccent,
    muted: c.mutedForeground,
    paper: c.background,
    destructive: c.destructive,
  }[tone];
  return <SymbolView {...symbolProps(name)} size={size} tintColor={color} style={{ width: size, height: size }} />;
}

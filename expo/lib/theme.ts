import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
export const palette = {
  light: {
    background: "#f5ebd8",
    foreground: "#171717",
    card: "#ffffff",
    cardForeground: "#171717",
    primary: "#ffda36",
    primaryForeground: "#171717",
    secondary: "#ebdec4",
    secondaryForeground: "#171717",
    muted: "#ebdec4",
    mutedForeground: "#5c5446",
    destructive: "#c41e1e",
    destructiveForeground: "#ffffff",
    border: "#171717",
    input: "#ffffff",
    ink: "#171717",
    sun: "#ffda36",
    tangerine: "#ff7438",
    teal: "#14b8b0",
    magenta: "#ec36d8",
    onAccent: "#171717",
    track: "#ffffff",
  },
  dark: {
    background: "#1c1a17",
    foreground: "#f5ebd8",
    card: "#2a2722",
    cardForeground: "#f5ebd8",
    primary: "#ffda36",
    primaryForeground: "#171717",
    secondary: "#3a352e",
    secondaryForeground: "#f5ebd8",
    muted: "#3a352e",
    mutedForeground: "#beb39e",
    destructive: "#ff786e",
    destructiveForeground: "#171717",
    border: "#f5ebd8",
    input: "#2a2722",
    ink: "#f5ebd8",
    sun: "#ffda36",
    tangerine: "#ff7438",
    teal: "#14b8b0",
    magenta: "#ec36d8",
    onAccent: "#171717",
    track: "#ffffff",
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = { [K in keyof (typeof palette)["light"]]: string };

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};

/** Paper and ink of the three reader themes; fixed, whatever the phone's appearance. */
export const readerThemes = {
  clair: { label: "Clair", paper: "#ffffff", ink: "#171717" },
  sepia: { label: "Sépia", paper: "#f1e3c6", ink: "#4a3b25" },
  sombre: { label: "Sombre", paper: "#171717", ink: "#f5ebd8" },
} as const;

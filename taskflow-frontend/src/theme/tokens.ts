/**
 * TaskFlow design tokens.
 *
 * The visual direction is a calm, modern productivity app with an indigo /
 * violet identity, soft lavender backgrounds, white cards, generous spacing
 * and restrained elevation. Components must consume these semantic tokens
 * through `useTheme()` instead of hard-coding colours so that light and dark
 * themes stay consistent.
 */

export type ThemeMode = "system" | "light" | "dark";
export type ResolvedThemeMode = "light" | "dark";

export interface ColorTokens {
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  primaryMuted: string;
  onPrimary: string;
  secondary: string;
  onSecondary: string;
  accent: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  card: string;
  foreground: string;
  foregroundMuted: string;
  foregroundSubtle: string;
  mutedForeground: string;
  border: string;
  borderStrong: string;
  input: string;
  success: string;
  successBackground: string;
  successBorder: string;
  warning: string;
  warningBackground: string;
  warningBorder: string;
  destructive: string;
  destructiveBackground: string;
  destructiveBorder: string;
  /** @deprecated use `destructive` */
  error: string;
  /** @deprecated use `destructiveBackground` */
  errorBackground: string;
  /** @deprecated use `destructiveBorder` */
  errorBorder: string;
  info: string;
  infoBackground: string;
  infoBorder: string;
  disabled: string;
  disabledForeground: string;
  focusRing: string;
  overlay: string;
  shadowColor: string;
  tabBar: string;
  tabBarBorder: string;
  tabBarInactive: string;
}

export const lightColors: ColorTokens = {
  primary: "#6D4AFF",
  primaryPressed: "#5734E6",
  primarySoft: "#EEEBFF",
  primaryMuted: "#D9D2FF",
  onPrimary: "#FFFFFF",
  secondary: "#EDE9FE",
  onSecondary: "#3B2A8C",
  accent: "#F59E0B",
  background: "#F7F5FF",
  surface: "#FFFFFF",
  surfaceElevated: "#FFFFFF",
  surfaceMuted: "#F4F2FB",
  card: "#FFFFFF",
  foreground: "#17123B",
  foregroundMuted: "#625D78",
  foregroundSubtle: "#8C87A3",
  mutedForeground: "#6F6A85",
  border: "#E7E2F4",
  borderStrong: "#C9C2DF",
  input: "#F6F4FC",
  success: "#15803D",
  successBackground: "#ECFDF3",
  successBorder: "#BBF7D0",
  warning: "#B45309",
  warningBackground: "#FFF7E6",
  warningBorder: "#FDE68A",
  destructive: "#DC2626",
  destructiveBackground: "#FEF2F2",
  destructiveBorder: "#FECACA",
  error: "#DC2626",
  errorBackground: "#FEF2F2",
  errorBorder: "#FECACA",
  info: "#2563EB",
  infoBackground: "#EFF6FF",
  infoBorder: "#BFDBFE",
  disabled: "#EDEAF6",
  disabledForeground: "#A29DB8",
  focusRing: "rgba(109, 74, 255, 0.18)",
  overlay: "rgba(23, 18, 59, 0.48)",
  shadowColor: "#2E1A6B",
  tabBar: "#FFFFFF",
  tabBarBorder: "#ECE7F8",
  tabBarInactive: "#746D8B",
};

export const darkColors: ColorTokens = {
  primary: "#9B8CFF",
  primaryPressed: "#8A79FF",
  primarySoft: "#2A2350",
  primaryMuted: "#3B3268",
  onPrimary: "#150F33",
  secondary: "#2A2348",
  onSecondary: "#DDD6FF",
  accent: "#FBBF24",
  background: "#0E0B1A",
  surface: "#171327",
  surfaceElevated: "#1F1A33",
  surfaceMuted: "#211B36",
  card: "#1A1530",
  foreground: "#F5F2FF",
  foregroundMuted: "#B7B0D0",
  foregroundSubtle: "#8F88A8",
  mutedForeground: "#A9A3C2",
  border: "#2C2644",
  borderStrong: "#443B63",
  input: "#211B36",
  success: "#6EE7A0",
  successBackground: "#10261A",
  successBorder: "#1F5133",
  warning: "#FBBF24",
  warningBackground: "#2B1F0B",
  warningBorder: "#5B4310",
  destructive: "#F87171",
  destructiveBackground: "#2A1218",
  destructiveBorder: "#5B2029",
  error: "#F87171",
  errorBackground: "#2A1218",
  errorBorder: "#5B2029",
  info: "#7DB4FF",
  infoBackground: "#12213D",
  infoBorder: "#274270",
  disabled: "#241E3A",
  disabledForeground: "#6F6889",
  focusRing: "rgba(155, 140, 255, 0.28)",
  overlay: "rgba(5, 3, 12, 0.7)",
  shadowColor: "#000000",
  tabBar: "#141022",
  tabBarBorder: "#2B2442",
  tabBarInactive: "#8B84A6",
};

export interface Theme {
  dark: boolean;
  colors: ColorTokens;
}

export const lightTheme: Theme = { dark: false, colors: lightColors };
export const darkTheme: Theme = { dark: true, colors: darkColors };

export function getTheme(mode: ResolvedThemeMode): Theme {
  return mode === "dark" ? darkTheme : lightTheme;
}

/** Backwards-compatible light palette. Prefer `useTheme().colors`. */
export const colors = lightColors;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
} as const;

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  xxl: 28,
  pill: 999,
  card: 20,
  button: 14,
  input: 14,
} as const;

export const typography = {
  display: { fontSize: 32, lineHeight: 40, fontWeight: "800" as const },
  h1: { fontSize: 26, lineHeight: 34, fontWeight: "700" as const },
  h2: { fontSize: 22, lineHeight: 30, fontWeight: "700" as const },
  h3: { fontSize: 18, lineHeight: 26, fontWeight: "700" as const },
  body: { fontSize: 15, lineHeight: 23, fontWeight: "400" as const },
  bodySmall: { fontSize: 13, lineHeight: 20, fontWeight: "400" as const },
  caption: { fontSize: 12, lineHeight: 18, fontWeight: "400" as const },
  label: { fontSize: 13, lineHeight: 18, fontWeight: "600" as const },
  button: { fontSize: 15, lineHeight: 20, fontWeight: "700" as const },
  // Legacy aliases kept for existing screens and tests.
  title: { fontSize: 30, lineHeight: 38, fontWeight: "700" as const },
  subtitle: { fontSize: 15, lineHeight: 24, fontWeight: "400" as const },
  input: { fontSize: 16, lineHeight: 22, fontWeight: "400" as const },
  small: { fontSize: 13, lineHeight: 20, fontWeight: "400" as const },
  brand: { fontSize: 17, lineHeight: 22, fontWeight: "700" as const },
} as const;

export const shadows = {
  card: "0 10px 30px rgba(46, 26, 107, 0.08)",
  elevated: "0 18px 44px rgba(46, 26, 107, 0.14)",
  fab: "0 12px 28px rgba(109, 74, 255, 0.34)",
  focus: "0 0 0 3px rgba(109, 74, 255, 0.18)",
} as const;

export const layout = {
  maxContentWidth: 480,
  minTouchTarget: 48,
  tabBarHeight: 64,
} as const;

export const categoryPalette = [
  { key: "teal", value: "#0F766E" },
  { key: "blue", value: "#1D4ED8" },
  { key: "violet", value: "#7C3AED" },
  { key: "pink", value: "#DB2777" },
  { key: "orange", value: "#EA580C" },
  { key: "amber", value: "#B45309" },
  { key: "green", value: "#15803D" },
  { key: "slate", value: "#475569" },
] as const;

export type CategoryColorKey = (typeof categoryPalette)[number]["key"];

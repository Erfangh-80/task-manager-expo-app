import type { TextStyle, ViewStyle } from "react-native";

/**
 * React Native Web rejects the `direction` style property and maps
 * `writingDirection` to CSS direction. Native supports `writingDirection` on
 * text, so this is the single source of truth for both platforms.
 */
export function textDirectionStyle(isRtl: boolean): TextStyle {
  return {
    textAlign: isRtl ? "right" : "left",
    writingDirection: isRtl ? "rtl" : "ltr",
  };
}

/**
 * Inputs that contain machine-readable values (email, password) stay LTR even
 * when the surrounding interface is Persian. Everything else follows the UI.
 */
export function inputDirectionStyle(
  isRtl: boolean,
  forceLtr = false,
): TextStyle {
  if (forceLtr) {
    return { textAlign: "left", writingDirection: "ltr" };
  }

  return textDirectionStyle(isRtl);
}

export function rowDirectionStyle(isRtl: boolean): ViewStyle {
  return { flexDirection: isRtl ? "row-reverse" : "row" };
}

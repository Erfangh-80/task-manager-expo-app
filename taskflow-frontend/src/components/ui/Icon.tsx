import { StyleSheet, Text, View } from "react-native";
import type { ReactNode } from "react";

export type IconName =
  | "home"
  | "tasks"
  | "categories"
  | "more"
  | "plus"
  | "search"
  | "filter"
  | "trash"
  | "chevron"
  | "close"
  | "check"
  | "calendar"
  | "flag"
  | "user"
  | "moon"
  | "sun"
  | "settings"
  | "logout"
  | "inbox"
  | "alert"
  | "clock"
  | "lock"
  | "eye"
  | "eyeOff";

interface IconProps {
  name: IconName;
  color: string;
  size?: number;
  strokeWidth?: number;
  /** For directional icons such as `chevron`. */
  direction?: "start" | "end";
  testID?: string;
}

/**
 * Small dependency-free icon set. Shapes are composed from native views so the
 * icons inherit theme colours and never depend on emoji or platform fonts.
 */
export function Icon({
  name,
  color,
  size = 24,
  strokeWidth = 2,
  direction = "end",
  testID,
}: IconProps) {
  const unit = size / 24;
  const stroke = Math.max(1.5, strokeWidth * unit);

  let content: ReactNode;

  switch (name) {
    case "home":
      content = (
        <>
          <View
            style={{
              position: "absolute",
              bottom: 3 * unit,
              width: 16 * unit,
              height: 11 * unit,
              borderWidth: stroke,
              borderTopWidth: 0,
              borderColor: color,
              borderBottomLeftRadius: 3 * unit,
              borderBottomRightRadius: 3 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 5 * unit,
              width: 11 * unit,
              height: 11 * unit,
              borderLeftWidth: stroke,
              borderTopWidth: stroke,
              borderColor: color,
              transform: [{ rotate: "45deg" }],
            }}
          />
        </>
      );
      break;
    case "tasks":
      content = (
        <>
          <View
            style={{
              width: 17 * unit,
              height: 17 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 4 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 6 * unit,
              height: stroke,
              backgroundColor: color,
              borderRadius: stroke,
              transform: [{ rotate: "45deg" }],
              left: 7 * unit,
              top: 12 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 3 * unit,
              height: stroke,
              backgroundColor: color,
              borderRadius: stroke,
              transform: [{ rotate: "-45deg" }],
              left: 5.5 * unit,
              top: 13.5 * unit,
            }}
          />
        </>
      );
      break;
    case "categories":
      content = (
        <View style={[styles.grid, { gap: 3 * unit }]}>
          {[0, 1, 2, 3].map((cell) => (
            <View
              key={cell}
              style={{
                width: 7.5 * unit,
                height: 7.5 * unit,
                borderWidth: stroke,
                borderColor: color,
                borderRadius: 2 * unit,
              }}
            />
          ))}
        </View>
      );
      break;
    case "more":
      content = (
        <View style={[styles.row, { gap: 3 * unit }]}>
          {[0, 1, 2].map((dot) => (
            <View
              key={dot}
              style={{
                width: 4 * unit,
                height: 4 * unit,
                borderRadius: 2 * unit,
                backgroundColor: color,
              }}
            />
          ))}
        </View>
      );
      break;
    case "plus":
      content = (
        <>
          <View
            style={{
              position: "absolute",
              width: 16 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: stroke,
              height: 16 * unit,
              borderRadius: stroke,
              backgroundColor: color,
            }}
          />
        </>
      );
      break;
    case "search":
      content = (
        <>
          <View
            style={{
              width: 14 * unit,
              height: 14 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 7 * unit,
              marginRight: 3 * unit,
              marginBottom: 3 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 7 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
              transform: [{ rotate: "45deg" }],
              right: 2 * unit,
              bottom: 5 * unit,
            }}
          />
        </>
      );
      break;
    case "filter":
      content = (
        <View style={{ width: 18 * unit, gap: 2 * unit }}>
          {[3, 10, 6].map((offset, index) => (
            <View
              key={index}
              style={{
                height: 4 * unit,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <View
                style={{
                  width: offset * unit,
                  height: stroke,
                  backgroundColor: color,
                }}
              />
              <View
                style={{
                  width: 4 * unit,
                  height: 4 * unit,
                  borderWidth: stroke,
                  borderColor: color,
                  borderRadius: 2 * unit,
                  backgroundColor: "transparent",
                }}
              />
              <View
                style={{
                  flex: 1,
                  height: stroke,
                  backgroundColor: color,
                }}
              />
            </View>
          ))}
        </View>
      );
      break;
    case "trash":
      content = (
        <>
          <View
            style={{
              position: "absolute",
              top: 5 * unit,
              width: 16 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 3 * unit,
              width: 7 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 8 * unit,
              width: 13 * unit,
              height: 12 * unit,
              borderWidth: stroke,
              borderTopWidth: 0,
              borderColor: color,
              borderBottomLeftRadius: 3 * unit,
              borderBottomRightRadius: 3 * unit,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 3 * unit,
            }}
          >
            <View
              style={{
                width: stroke,
                height: 6 * unit,
                backgroundColor: color,
              }}
            />
            <View
              style={{
                width: stroke,
                height: 6 * unit,
                backgroundColor: color,
              }}
            />
          </View>
        </>
      );
      break;
    case "chevron":
      content = (
        <View
          style={{
            width: 10 * unit,
            height: 10 * unit,
            borderTopWidth: stroke,
            borderRightWidth: stroke,
            borderColor: color,
            transform: [
              { rotate: "45deg" },
              { scaleX: direction === "start" ? -1 : 1 },
            ],
          }}
        />
      );
      break;
    case "close":
      content = (
        <>
          <View
            style={{
              position: "absolute",
              width: 15 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
              transform: [{ rotate: "45deg" }],
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 15 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
              transform: [{ rotate: "-45deg" }],
            }}
          />
        </>
      );
      break;
    case "check":
      content = (
        <>
          <View
            style={{
              position: "absolute",
              width: 11 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
              transform: [{ rotate: "45deg" }],
              left: 5 * unit,
              top: 14 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 5 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
              transform: [{ rotate: "-45deg" }],
              left: 3.5 * unit,
              top: 15.5 * unit,
            }}
          />
        </>
      );
      break;
    case "calendar":
      content = (
        <>
          <View
            style={{
              width: 17 * unit,
              height: 15 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 3 * unit,
              marginTop: 3 * unit,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 4 * unit,
            }}
          >
            <View
              style={{
                width: 2.5 * unit,
                height: 2.5 * unit,
                borderRadius: 1 * unit,
                backgroundColor: color,
              }}
            />
            <View
              style={{
                width: 2.5 * unit,
                height: 2.5 * unit,
                borderRadius: 1 * unit,
                backgroundColor: color,
              }}
            />
          </View>
          <View
            style={{
              position: "absolute",
              top: 1 * unit,
              width: stroke,
              height: 5 * unit,
              backgroundColor: color,
              left: 7 * unit,
              borderRadius: stroke,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 1 * unit,
              width: stroke,
              height: 5 * unit,
              backgroundColor: color,
              right: 7 * unit,
              borderRadius: stroke,
            }}
          />
        </>
      );
      break;
    case "flag":
      content = (
        <>
          <View
            style={{
              width: stroke,
              height: 18 * unit,
              borderRadius: stroke,
              backgroundColor: color,
              marginRight: 10 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 3 * unit,
              left: 12 * unit,
              width: 9 * unit,
              height: 7 * unit,
              borderWidth: stroke,
              borderLeftWidth: 0,
              borderColor: color,
              borderTopRightRadius: 3 * unit,
              borderBottomRightRadius: 3 * unit,
            }}
          />
        </>
      );
      break;
    case "user":
      content = (
        <>
          <View
            style={{
              width: 8 * unit,
              height: 8 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 4 * unit,
              marginBottom: 2 * unit,
            }}
          />
          <View
            style={{
              width: 15 * unit,
              height: 7 * unit,
              borderWidth: stroke,
              borderBottomWidth: 0,
              borderColor: color,
              borderTopLeftRadius: 8 * unit,
              borderTopRightRadius: 8 * unit,
            }}
          />
        </>
      );
      break;
    case "moon":
      content = (
        <Text
          style={{
            fontSize: 19 * unit,
            lineHeight: 23 * unit,
            color,
            fontWeight: "600",
          }}
        >
          ☾
        </Text>
      );
      break;
    case "sun":
      content = (
        <>
          <View
            style={{
              width: 9 * unit,
              height: 9 * unit,
              borderRadius: 4.5 * unit,
              borderWidth: stroke,
              borderColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 20 * unit,
              height: 20 * unit,
              alignItems: "center",
              justifyContent: "space-between",
              transform: [{ rotate: "45deg" }],
            }}
          >
            <View style={{ width: 2 * unit, height: stroke, backgroundColor: color }} />
            <View style={{ width: 2 * unit, height: stroke, backgroundColor: color }} />
            <View style={{ width: 2 * unit, height: stroke, backgroundColor: color }} />
            <View style={{ width: 2 * unit, height: stroke, backgroundColor: color }} />
          </View>
        </>
      );
      break;
    case "settings":
      content = (
        <View style={{ gap: 4 * unit, width: 18 * unit }}>
          {[0, 1, 2].map((line) => (
            <View
              key={line}
              style={{
                height: stroke,
                borderRadius: stroke,
                backgroundColor: color,
                width: "100%",
                justifyContent: "center",
              }}
            >
              <View
                style={{
                  position: "absolute",
                  width: 4 * unit,
                  height: 4 * unit,
                  borderRadius: 2 * unit,
                  backgroundColor: color,
                  left: (line === 0 ? 3 : line === 1 ? 10 : 6) * unit,
                  top: -1.5 * unit,
                }}
              />
            </View>
          ))}
        </View>
      );
      break;
    case "logout":
      content = (
        <>
          <View
            style={{
              width: 9 * unit,
              height: 16 * unit,
              borderWidth: stroke,
              borderRightWidth: 0,
              borderColor: color,
              borderTopLeftRadius: 3 * unit,
              borderBottomLeftRadius: 3 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              right: 2 * unit,
              width: 9 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              right: 2 * unit,
              width: 5 * unit,
              height: 5 * unit,
              borderTopWidth: stroke,
              borderRightWidth: stroke,
              borderColor: color,
              transform: [{ rotate: "45deg" }],
            }}
          />
        </>
      );
      break;
    case "inbox":
      content = (
        <>
          <View
            style={{
              width: 17 * unit,
              height: 14 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 3 * unit,
              marginTop: 3 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              bottom: 5 * unit,
              width: 9 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
            }}
          />
        </>
      );
      break;
    case "alert":
      content = (
        <>
          <View
            style={{
              width: 18 * unit,
              height: 16 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 4 * unit,
              transform: [{ rotate: "45deg" }],
            }}
          />
          <View
            style={{
              position: "absolute",
              width: stroke,
              height: 6 * unit,
              borderRadius: stroke,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 2 * unit,
              height: 2 * unit,
              borderRadius: 1 * unit,
              backgroundColor: color,
              top: 15 * unit,
            }}
          />
        </>
      );
      break;
    case "clock":
      content = (
        <>
          <View
            style={{
              width: 17 * unit,
              height: 17 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 9 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: stroke,
              height: 5 * unit,
              borderRadius: stroke,
              backgroundColor: color,
              top: 8 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 4 * unit,
              height: stroke,
              borderRadius: stroke,
              backgroundColor: color,
              left: 12 * unit,
              top: 12 * unit,
            }}
          />
        </>
      );
      break;
    case "lock":
      content = (
        <>
          <View
            style={{
              width: 15 * unit,
              height: 12 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 3 * unit,
              marginTop: 4 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 1 * unit,
              width: 9 * unit,
              height: 9 * unit,
              borderWidth: stroke,
              borderBottomWidth: 0,
              borderColor: color,
              borderTopLeftRadius: 5 * unit,
              borderTopRightRadius: 5 * unit,
            }}
          />
        </>
      );
      break;
    case "eye":
    case "eyeOff":
      content = (
        <>
          <View
            style={{
              width: 19 * unit,
              height: 12 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 10 * unit,
              transform: [{ scaleY: 0.78 }],
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 5 * unit,
              height: 5 * unit,
              borderWidth: stroke,
              borderColor: color,
              borderRadius: 3 * unit,
            }}
          />
          {name === "eyeOff" ? (
            <View
              style={{
                position: "absolute",
                width: 24 * unit,
                height: stroke,
                borderRadius: stroke,
                backgroundColor: color,
                transform: [{ rotate: "-42deg" }],
              }}
            />
          ) : null}
        </>
      );
      break;
  }

  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.container, { width: size, height: size }]}
    >
      {content}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    width: 18,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
});

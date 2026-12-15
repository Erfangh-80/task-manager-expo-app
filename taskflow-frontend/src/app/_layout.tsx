import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { I18nProvider } from "../i18n/I18nProvider";
import { PersonalStoreProvider } from "../features/local-data/PersonalStoreProvider";
import { ThemeProvider, useTheme } from "../theme/ThemeProvider";

function RootNavigator() {
  const { isDark } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false }} />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PersonalStoreProvider>
        <ThemeProvider>
          <I18nProvider>
            <RootNavigator />
          </I18nProvider>
        </ThemeProvider>
      </PersonalStoreProvider>
    </SafeAreaProvider>
  );
}

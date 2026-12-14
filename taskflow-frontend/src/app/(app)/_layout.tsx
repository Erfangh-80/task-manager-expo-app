import { Redirect, Tabs } from "expo-router";
import { View } from "react-native";

import { AppBottomNavigation } from "../../components/AppBottomNavigation";
import { LoadingScreen } from "../../components/LoadingScreen";
import { useAuth } from "../../features/auth/state/AuthProvider";
import { useNotificationInboxSync } from "../../features/notifications/useNotificationInboxSync";
import { useTheme } from "../../theme/ThemeProvider";

export default function AppLayout() {
  const { state, requestWithAuth } = useAuth();
  const { theme } = useTheme();
  useNotificationInboxSync(requestWithAuth, state.status === "authenticated");

  if (state.status === "restoring") {
    return <LoadingScreen />;
  }

  if (state.status !== "authenticated") {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={() => <AppBottomNavigation />}
      >
        <Tabs.Screen name="home" />
        <Tabs.Screen name="tasks" />
        <Tabs.Screen name="categories" />
        <Tabs.Screen name="more" />
      </Tabs>
    </View>
  );
}

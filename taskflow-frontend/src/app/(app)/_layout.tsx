import { Tabs } from "expo-router";
import { View } from "react-native";

import { AppBottomNavigation } from "../../components/AppBottomNavigation";
import { useNotificationInboxSync } from "../../features/notifications/useNotificationInboxSync";
import { useTheme } from "../../theme/ThemeProvider";

export default function AppLayout() {
  const { theme } = useTheme();
  useNotificationInboxSync(true);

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

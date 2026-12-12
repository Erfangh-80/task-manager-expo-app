import { Redirect, Stack } from "expo-router";
import { View } from "react-native";

import { AppBottomNavigation } from "../../components/AppBottomNavigation";
import { LoadingScreen } from "../../components/LoadingScreen";
import { useAuth } from "../../features/auth/state/AuthProvider";
import { useTheme } from "../../theme/ThemeProvider";

export default function AppLayout() {
  const { state } = useAuth();
  const { theme } = useTheme();

  if (state.status === "restoring") {
    return <LoadingScreen />;
  }

  if (state.status !== "authenticated") {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <Stack screenOptions={{ headerShown: false }} />
      <AppBottomNavigation />
    </View>
  );
}

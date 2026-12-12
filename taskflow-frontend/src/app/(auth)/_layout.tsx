import { Redirect, Stack } from "expo-router";

import { LoadingScreen } from "../../components/LoadingScreen";
import { useAuth } from "../../features/auth/state/AuthProvider";

export default function AuthLayout() {
  const { state } = useAuth();

  if (state.status === "restoring") {
    return <LoadingScreen />;
  }

  if (state.status === "authenticated") {
    return <Redirect href="/(app)/home" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}

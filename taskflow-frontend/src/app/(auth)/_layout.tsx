import { Redirect, Stack, useSegments } from "expo-router";

import { LoadingScreen } from "../../components/LoadingScreen";
import { useAuth } from "../../features/auth/state/AuthProvider";

export default function AuthLayout() {
  const { state } = useAuth();
  const segments = useSegments() as string[];
  const isPasswordRecoveryRoute =
    segments[0] === "(auth)" &&
    (segments[1] === "password-reset" ||
      segments[1] === "password-reset-confirm");

  if (state.status === "restoring") {
    return <LoadingScreen />;
  }

  if (state.status === "authenticated" && !isPasswordRecoveryRoute) {
    return <Redirect href="/(app)/home" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}

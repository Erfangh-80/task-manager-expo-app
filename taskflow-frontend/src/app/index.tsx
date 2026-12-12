import { Redirect } from "expo-router";

import { LoadingScreen } from "../components/LoadingScreen";
import { useAuth } from "../features/auth/state/AuthProvider";

export default function IndexScreen() {
  const { state } = useAuth();

  if (state.status === "restoring") {
    return <LoadingScreen />;
  }

  return (
    <Redirect
      href={state.status === "authenticated" ? "/(app)/home" : "/(auth)/login"}
    />
  );
}

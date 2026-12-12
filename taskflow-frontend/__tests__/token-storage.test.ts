import * as SecureStore from "expo-secure-store";

import { createTokenStorage } from "../src/features/auth/storage/token-storage";

describe("token storage", () => {
  const storage = createTokenStorage("ios");

  it("reads, writes, and clears the refresh token through SecureStore", async () => {
    await storage.setRefreshToken("refresh-token");

    await expect(storage.getRefreshToken()).resolves.toBe("refresh-token");
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      "taskflow.auth.refreshToken",
      "refresh-token",
      expect.anything(),
    );

    await storage.clear();
    await expect(storage.getRefreshToken()).resolves.toBeNull();
  });

  it("returns null when SecureStore read fails", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error("locked"));

    await expect(storage.getRefreshToken()).resolves.toBeNull();
  });
});

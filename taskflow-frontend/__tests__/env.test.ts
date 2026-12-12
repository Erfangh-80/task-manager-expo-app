import {
  resolveApiBaseUrl,
  resolveExpoDevApiBaseUrl,
} from "../src/config/env";

const androidEmulatorDev = {
  platform: "android",
  devHostUri: null,
  isDev: true,
  isDevice: false,
} as const;

const physicalAndroidDev = {
  platform: "android",
  devHostUri: null,
  isDev: true,
  isDevice: true,
} as const;

describe("resolveExpoDevApiBaseUrl", () => {
  it("reuses the Metro LAN host with the API port", () => {
    expect(resolveExpoDevApiBaseUrl("192.168.0.9:8081")).toBe(
      "http://192.168.0.9:3000",
    );
  });

  it("accepts a hostUri with a scheme", () => {
    expect(resolveExpoDevApiBaseUrl("http://192.168.0.9:8081")).toBe(
      "http://192.168.0.9:3000",
    );
  });

  it("preserves IPv6 literal brackets", () => {
    expect(resolveExpoDevApiBaseUrl("[fe80::1]:8081")).toBe(
      "http://[fe80::1]:3000",
    );
  });

  it("rejects missing, loopback, and tunnel hosts", () => {
    expect(resolveExpoDevApiBaseUrl(undefined)).toBeNull();
    expect(resolveExpoDevApiBaseUrl("   ")).toBeNull();
    expect(resolveExpoDevApiBaseUrl("localhost:8081")).toBeNull();
    expect(resolveExpoDevApiBaseUrl("127.0.0.1:8081")).toBeNull();
    expect(resolveExpoDevApiBaseUrl("abc.exp.direct:80")).toBeNull();
    expect(resolveExpoDevApiBaseUrl("abc.ngrok.io:80")).toBeNull();
  });
});

describe("resolveApiBaseUrl", () => {
  it("prefers an explicit API base URL", () => {
    expect(
      resolveApiBaseUrl("  https://api.example.com///  ", {
        platform: "web",
        devHostUri: "192.168.0.9:8081",
        isDev: true,
      }),
    ).toBe("https://api.example.com");
  });

  it("uses a same-origin relative base for web when unset", () => {
    expect(
      resolveApiBaseUrl("", {
        platform: "web",
        devHostUri: "192.168.0.9:8081",
        isDev: true,
      }),
    ).toBe("");
  });

  it.each([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
  ])("ignores loopback API URL %s on web so requests stay same-origin", (url) => {
    expect(
      resolveApiBaseUrl(url, {
        platform: "web",
        isDev: true,
      }),
    ).toBe("");
  });

  it("maps a configured loopback host to the Android emulator bridge", () => {
    expect(resolveApiBaseUrl("http://localhost:3100", androidEmulatorDev)).toBe(
      "http://10.0.2.2:3100",
    );
  });

  it("rejects an explicitly configured loopback URL on a physical device", () => {
    expect(() =>
      resolveApiBaseUrl("http://localhost:3000", physicalAndroidDev),
    ).toThrow(/loopback.*physical device/i);
  });

  it("uses the Metro host for a physical device in development", () => {
    expect(
      resolveApiBaseUrl("", {
        platform: "android",
        devHostUri: "192.168.0.9:8081",
        isDev: true,
        isDevice: true,
      }),
    ).toBe("http://192.168.0.9:3000");
  });

  it("uses the Android emulator bridge when Metro has no usable host", () => {
    expect(resolveApiBaseUrl("", androidEmulatorDev)).toBe(
      "http://10.0.2.2:3000",
    );
  });

  it("uses loopback for an iOS simulator when Metro has no usable host", () => {
    expect(
      resolveApiBaseUrl("", {
        platform: "ios",
        devHostUri: null,
        isDev: true,
        isDevice: false,
      }),
    ).toBe("http://localhost:3000");
  });

  it("requires an explicit reachable API URL for a physical device without a usable host", () => {
    expect(() => resolveApiBaseUrl("", physicalAndroidDev)).toThrow(
      /EXPO_PUBLIC_API_BASE_URL.*physical device/i,
    );
  });

  it("does not use a loopback Metro host for a physical device", () => {
    expect(() =>
      resolveApiBaseUrl("", {
        ...physicalAndroidDev,
        devHostUri: "localhost:8081",
      }),
    ).toThrow(/EXPO_PUBLIC_API_BASE_URL.*physical device/i);
  });

  it("requires an explicit API URL for a physical device using a tunnel", () => {
    expect(() =>
      resolveApiBaseUrl("", {
        ...physicalAndroidDev,
        devHostUri: "abc.exp.direct:80",
      }),
    ).toThrow(/EXPO_PUBLIC_API_BASE_URL.*physical device/i);
  });

  it("requires an explicit URL for production builds", () => {
    expect(() =>
      resolveApiBaseUrl("", {
        platform: "android",
        devHostUri: "192.168.0.9:8081",
        isDev: false,
      }),
    ).toThrow(/EXPO_PUBLIC_API_BASE_URL is required/);
  });

  it("ignores blank explicit values on an Android emulator", () => {
    expect(resolveApiBaseUrl("   ", androidEmulatorDev)).toBe(
      "http://10.0.2.2:3000",
    );
  });
});

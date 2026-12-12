import {
  resolveApiBaseUrl,
  resolveExpoDevApiBaseUrl,
} from "../src/config/env";

const nativeDev = {
  platform: "android",
  devHostUri: null,
  isDev: true,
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

  it("rejects missing or tunnel hosts", () => {
    expect(resolveExpoDevApiBaseUrl(undefined)).toBeNull();
    expect(resolveExpoDevApiBaseUrl("   ")).toBeNull();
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
      resolveApiBaseUrl(undefined, {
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

  it("uses the Metro host for a physical device in development", () => {
    expect(
      resolveApiBaseUrl(undefined, {
        platform: "android",
        devHostUri: "192.168.0.9:8081",
        isDev: true,
      }),
    ).toBe("http://192.168.0.9:3000");
  });

  it("falls back to localhost for native development without a hostUri", () => {
    expect(resolveApiBaseUrl(undefined, nativeDev)).toBe(
      "http://localhost:3000",
    );
  });

  it("does not derive the API URL from a tunnel host", () => {
    expect(
      resolveApiBaseUrl(undefined, {
        platform: "android",
        devHostUri: "abc.exp.direct:80",
        isDev: true,
      }),
    ).toBe("http://localhost:3000");
  });

  it("requires an explicit URL for production builds", () => {
    expect(() =>
      resolveApiBaseUrl(undefined, {
        platform: "android",
        devHostUri: "192.168.0.9:8081",
        isDev: false,
      }),
    ).toThrow(/EXPO_PUBLIC_API_BASE_URL is required/);
  });

  it("ignores blank explicit values", () => {
    expect(resolveApiBaseUrl("   ", nativeDev)).toBe(
      "http://localhost:3000",
    );
  });
});

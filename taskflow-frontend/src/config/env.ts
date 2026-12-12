import Constants from "expo-constants";
import { Platform } from "react-native";

const DEFAULT_API_PORT = 3000;
const LOCAL_API_BASE_URL = `http://localhost:${DEFAULT_API_PORT}`;
const LOOPBACK_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
  "0.0.0.0",
]);
const TUNNEL_HOST_SUFFIXES = [
  ".exp.direct",
  ".ngrok.io",
  ".ngrok-free.app",
] as const;

function trimTrailingSlashes(value: string): string {
  return value.replace(/\/+$/, "");
}

function isLoopbackUrl(value: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(value).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Extracts the host from Expo's development `hostUri` (for example
 * `192.168.0.9:8081` or `[fe80::1]:8081`), without assuming a specific
 * computer or network. Returns `null` when the value is missing or unusable.
 */
function extractHostname(hostUri: string | null | undefined): string | null {
  const raw = hostUri?.trim();

  if (!raw) {
    return null;
  }

  const withoutScheme = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");

  if (!withoutScheme) {
    return null;
  }

  // Preserve brackets for IPv6 literals so the result is a valid URL host.
  if (withoutScheme.startsWith("[")) {
    const closingBracket = withoutScheme.indexOf("]");

    return closingBracket > 1
      ? withoutScheme.slice(0, closingBracket + 1)
      : null;
  }

  const hostname = withoutScheme.split("/")[0]?.split(":")[0]?.trim();

  return hostname ? hostname : null;
}

function isTunnelHost(hostname: string): boolean {
  const plain = hostname.replace(/^\[|\]$/g, "").toLowerCase();

  return TUNNEL_HOST_SUFFIXES.some(
    (suffix) => plain === suffix.slice(1) || plain.endsWith(suffix),
  );
}

/**
 * Derives the API URL from the Metro host in Expo Go. A physical device loads
 * the app from the development computer's LAN address (for example
 * `192.168.0.9:8081`), so reusing that host with the API port reaches the same
 * computer without hardcoding a LAN IP. Tunnel hosts are rejected because they
 * only expose the Metro port, not the local API port.
 */
export function resolveExpoDevApiBaseUrl(
  hostUri: string | null | undefined,
  apiPort: number = DEFAULT_API_PORT,
): string | null {
  const hostname = extractHostname(hostUri);

  if (!hostname || isTunnelHost(hostname)) {
    return null;
  }

  return `http://${hostname}:${apiPort}`;
}

export interface ApiBaseUrlOptions {
  /** Overrides `Platform.OS` in tests. */
  platform?: string;
  /** Overrides `Constants.expoConfig?.hostUri` in tests. */
  devHostUri?: string | null;
  /** Overrides the development-build check in tests. */
  isDev?: boolean;
}

/**
 * Resolves the TaskFlow API base URL.
 *
 * Priority:
 * 1. A non-loopback `EXPO_PUBLIC_API_BASE_URL` when set (required for a
 *    separate production API host, tunnels, or a non-default API port/host).
 * 2. Web: same-origin relative requests. Metro proxies `/api/*` and `/health`
 *    to the backend in development; production hosting must provide the same
 *    reverse-proxy routes. Loopback API URLs are ignored on web so browser
 *    requests never target the user's own machine.
 * 3. Native development in Expo Go: the Metro host with port 3000, which is
 *    the development computer's reachable LAN address.
 *
 * The value is inlined at build time, so the variable must be prefixed with
 * `EXPO_PUBLIC_`. It is a public value and must never contain secrets.
 */
export function resolveApiBaseUrl(
  value: string | undefined = process.env.EXPO_PUBLIC_API_BASE_URL,
  options: ApiBaseUrlOptions = {},
): string {
  const configured = value?.trim();
  const platform = options.platform ?? Platform.OS;

  if (configured) {
    if (platform === "web" && isLoopbackUrl(configured)) {
      return "";
    }

    return trimTrailingSlashes(configured);
  }

  if (platform === "web") {
    return "";
  }

  const isDev =
    options.isDev ?? (typeof __DEV__ === "undefined" ? true : __DEV__);

  if (isDev) {
    const hostUri =
      options.devHostUri !== undefined
        ? options.devHostUri
        : Constants.expoConfig?.hostUri ?? null;
    const derived = resolveExpoDevApiBaseUrl(hostUri);

    return derived ?? LOCAL_API_BASE_URL;
  }

  throw new Error(
    "EXPO_PUBLIC_API_BASE_URL is required for production builds. " +
      "Set it to the public API URL before building.",
  );
}

export const env = {
  apiBaseUrl: resolveApiBaseUrl(),
} as const;

// Public configuration only; never log tokens or secrets. This makes it easy to
// confirm the URL a physical device is using in the Expo/Metro console.
if (__DEV__) {
  console.log(
    `[taskflow-frontend] API base URL: ${env.apiBaseUrl || "same-origin"}`,
  );
}

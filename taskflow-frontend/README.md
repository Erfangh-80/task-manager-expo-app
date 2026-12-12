# TaskFlow Frontend

Expo + React Native + TypeScript app for TaskFlow, using Expo Router. This is
an independent npm project in the same Git repository as `taskflow-backend/` and
`taskflow-docs/`. The app currently contains authentication, categories, tasks, Trash, and More
(preferences) flows with Persian/English localization.

## Requirements

- Node.js 24
- npm 11+
- Expo Go, an Android emulator, or an iOS simulator (optional, for device runs)

## Getting started

```bash
npm install
npm start
```

Copy `.env.example` to `.env` only if you need to override the API URL (see
below). Then press `a` for Android, `i` for iOS, or `w` for web in the Expo CLI.

## Environment

Copy `.env.example` to `.env` only if you need to override the API URL. By
default:

- **Expo Web** uses same-origin relative API requests. The Metro dev server
  proxies `/api/*` and `/health` to `TASKFLOW_API_PROXY_TARGET`, which defaults
  to `http://127.0.0.1:3000` on the development computer. The browser never
  calls localhost directly. For a static web deployment, provide a same-origin
  reverse proxy for those paths or set `EXPO_PUBLIC_API_BASE_URL` to the public
  API origin.
- **Expo Go on a physical device** derives the API host from the Metro host.
  For example, if Expo Go loaded the app from `192.168.0.9:8081`, API requests
  go to `http://192.168.0.9:3000` — the development computer's LAN address.
  This avoids hardcoding a LAN IP that changes between networks.

Set `EXPO_PUBLIC_API_BASE_URL` explicitly when a native app's API is not
reachable through the Metro host (Expo tunnel, a different API host/port), or
when a web deployment uses a separate public API origin:

```
EXPO_PUBLIC_API_BASE_URL=https://api.example.com
```

A loopback URL configured for web is ignored in favor of same-origin requests;
this avoids making a user's browser call its own machine. For native apps, an
Android emulator's configured loopback host is redirected to `10.0.2.2` with
its port preserved. A physical device fails fast if its configured API URL is a
loopback address; use the development computer's reachable LAN IP instead.
`localhost` on a physical phone means the phone itself, not the development
computer.

`EXPO_PUBLIC_*` variables are inlined into the client bundle at build time.
They are public values and must never contain secrets. `.env` is ignored by Git.
The optional Metro proxy target is server-side configuration and is not inlined.

### Physical Android device through Expo Go

1. Start the backend on the development computer and confirm it logs a
   `LAN: http://<ip>:3000` line.
2. Connect the phone and computer to the same Wi-Fi/LAN.
3. Allow inbound TCP port `3000` in the computer firewall if prompted.
4. Start Expo with `npm start` and scan the QR code with Expo Go. The Metro
   console prints `[taskflow-frontend] API base URL: ...`; confirm it points at
   the computer's LAN IP with port `3000`.
5. If Expo has no usable LAN host (for example when using `expo start --tunnel`),
   set `EXPO_PUBLIC_API_BASE_URL` to the computer's reachable LAN URL, restart
   Expo with `npx expo start -c`, and confirm the logged URL again. A physical
   device now fails fast instead of silently using its own `localhost`; Android
   emulators use `10.0.2.2` and iOS simulators use `localhost` when Metro does
   not provide a host.


## Authentication storage

Native builds store only the refresh token in Expo SecureStore
(`taskflow.auth.refreshToken`); the access token stays in memory. The selected
locale is persisted under `taskflow.locale`. Neither value is written to
AsyncStorage, localStorage, files, or logs.

Expo web is a development preview: SecureStore is unavailable, so refresh
tokens and locale are memory-only and a page reload requires signing in again.
Native iOS/Android are the supported authentication targets.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm start` | Start the Expo development server |
| `npm run android` | Start Expo and open Android |
| `npm run ios` | Start Expo and open iOS |
| `npm run web` | Start Expo for web |
| `npm run lint` | Lint with Expo's ESLint config |
| `npm run typecheck` | Type-check with TypeScript |
| `npm test` | Run Jest tests |
| `npm run test:watch` | Run Jest in watch mode |
| `npm run build` | Export a production web bundle to `dist/` |

## Structure

```
metro.config.js        Metro web dev-server API proxy and Expo Metro defaults
src/
  app/                  Expo Router auth/app route groups and guards
  components/           Shared app-shell navigation and UI primitives
  config/env.ts         Public API URL resolution for native/web
  features/auth/        Auth API, state, storage, screens, validation
  features/categories/  Category API, hooks, screens, components, validation
  features/tasks/       Task API, hooks, screens, filters, Trash, Jalali helper
  i18n/                 Persian/English dictionaries and provider
  theme/                Tokens and ThemeProvider implementation
  lib/api-client.ts     Typed JSON client and ApiError envelope
__tests__/              Jest unit, component, auth, category, and task tests
assets/                 Icons and splash images
```

Features should be self-contained under `src/features/<feature>` and may talk to
the backend only through the HTTP API. The backend and frontend remain separate
npm projects with no shared runtime package or workspace.

## Backend

The API is a separate project. Start it from `../taskflow-backend`; its health
endpoint is available at `http://localhost:3000/health` on the development
computer and at `http://<dev-computer-lan-ip>:3000/health` from a physical
device on the same network. The backend binds to `0.0.0.0` by default and logs
its reachable LAN URL at startup.

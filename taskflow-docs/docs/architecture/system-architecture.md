# TaskFlow System Architecture

## 1. System Overview

TaskFlow is currently bootstrapped as two independent applications plus a separate documentation/harness repository. The implemented system is a technical skeleton only: it provides a runnable Expo frontend shell, a runnable Express backend with health endpoints, and a local PostgreSQL/Prisma connectivity path. No TaskFlow product features (authentication, tasks, categories, dashboard, or profile flows) are implemented.

```mermaid
flowchart LR
    User[Developer / User] --> FE[taskflow-frontend\nExpo + React Native + Expo Router]
    FE -->|HTTP JSON\nEXPO_PUBLIC_API_BASE_URL| BE[taskflow-backend\nExpress 5 + TypeScript]
    BE -->|Prisma Client + pg adapter| DB[(PostgreSQL 16\nDocker Compose)]
    Docs[taskflow docs repo\nspec + AGENTS + architecture] -. documents .-> FE
    Docs -. documents .-> BE
```

**Implemented now**
- Frontend app shell (`/` route) and minimal API client/config helpers.
- Backend app factory, server entrypoint, env validation, health routes, Prisma client, DB connectivity check.
- Local PostgreSQL Docker Compose configuration.
- Independent lint/typecheck/test/build workflows in each project.

**Planned (not implemented)**
- All product domain features and API endpoints defined in `docs/specification.md` (auth, tasks, categories, dashboard, profile/settings behavior).
- Prisma data models and migrations for product entities.

## 2. Repository Boundaries and Responsibilities

| Repository | Path | Responsibility | Implemented contents |
|---|---|---|---|
| Documentation & harness | `../taskflow/` | Product/spec and agent instructions; architecture documentation | `AGENTS.md`, `docs/specification.md`, `.opencode/agents/reviewer.md`, this architecture document |
| Frontend app | `../taskflow-frontend/` | Mobile/web client application (Expo) | Expo Router app shell, env/config helper, minimal HTTP client, Jest tests, Expo config/assets |
| Backend app | `../taskflow-backend/` | HTTP API and persistence access (Express/Prisma/PostgreSQL) | Express app/server, health module, env validation, Prisma/Postgres setup, Vitest/Supertest tests, Docker Compose |

**Boundary rules (verified):**
- Each app has its own `.git` repository, `package.json`, lockfile, TypeScript config, scripts, tests, and dependencies.
- No root workspace/monorepo config was found (`pnpm-workspace.yaml`, `turbo.json`, `nx.json`, `lerna.json`, root `package.json` absent).
- No cross-project source imports/file references were found in frontend/backend source or tests. The frontend README mentions the backend path only as developer guidance.

## 3. Frontend Architecture

**Technology (from `taskflow-frontend/package.json`):**
- Expo SDK `~58.1.1` (`expo`)
- React Native `0.88.1`, React `19.3.0`, React DOM `19.3.0`
- Expo Router `~58.0.34` (entry: `expo-router/entry`)
- TypeScript `~6.0.3` (`strict: true`, extends `expo/tsconfig.base`)
- Jest `^30.5.2` + `jest-expo` `~58.0.16` + `@testing-library/react-native` `^14.1.1`
- ESLint `^9.0.0` + `eslint-config-expo` `~58.0.4`
- Node engine: `>=24`

**Implemented structure:**

```text
taskflow-frontend/
├── app.json
├── package.json / package-lock.json / tsconfig.json
├── eslint.config.js / jest.config.js
├── .env.example / .gitignore
├── assets/...
├── src/
│   ├── app/                 # Expo Router routes
│   │   ├── _layout.tsx      # Root layout (SafeAreaProvider + Stack)
│   │   └── index.tsx        # Skeleton home screen
│   ├── config/env.ts        # Public env resolution (API base URL)
│   ├── features/README.md   # Placeholder for feature modules (none implemented)
│   └── lib/api-client.ts    # Minimal JSON HTTP client
└── __tests__/               # Unit/component tests
```

**Runtime behavior (implemented):**
- `src/app/_layout.tsx` provides `SafeAreaProvider`, `StatusBar`, and an Expo Router `Stack` with hidden headers.
- `src/app/index.tsx` renders a static "TaskFlow" skeleton message; it does not call the backend.
- `src/config/env.ts` resolves `EXPO_PUBLIC_API_BASE_URL` when set (trims trailing slashes). Otherwise Web uses `http://localhost:3000`, and native development derives the API host from Expo's Metro `hostUri` so a physical device uses the development computer's LAN IP with port `3000`. Production requires an explicit URL.
- `src/lib/api-client.ts` provides `apiRequest<T>()` that builds a URL from the configured base URL, sets JSON headers, and throws `ApiError` for non-OK responses. No product-specific API calls are implemented.

**Not implemented (planned):** auth screens, task/category/dashboard screens, navigation beyond the skeleton route, localization/date/gesture libraries, API feature modules, and state/data-fetching architecture beyond the minimal client helper.

## 4. Backend Architecture

**Technology (from `taskflow-backend/package.json`):**
- Node.js `>=24` (`.nvmrc`: `24`), CommonJS package (`"type": "commonjs"`)
- Express `5.3.0`
- TypeScript `5.9.3` (`strict: true`, `noUncheckedIndexedAccess: true`, NodeNext module resolution)
- Prisma `7.10.1` + `@prisma/client` `7.10.1` + `@prisma/adapter-pg` `7.10.1` + `pg` `8.23.1`
- Zod `4.6.7`, dotenv `18.0.10`
- Vitest `5.1.2`, Supertest `7.3.2`, ESLint `9.39.5`, typescript-eslint `8.74.0`, tsx `4.23.15`

**Implemented structure:**

```text
taskflow-backend/
├── docker-compose.yml
├── package.json / package-lock.json / tsconfig*.json
├── prisma.config.ts
├── prisma/schema.prisma
├── .env.example / .gitignore / .nvmrc
├── src/
│   ├── app.ts                 # Express app factory
│   ├── server.ts              # process entrypoint + graceful shutdown
│   ├── config/env.ts          # Zod-validated environment
│   ├── db/prisma.ts           # Prisma client singleton + pingDatabase()
│   ├── db/check-connection.ts # standalone DB connectivity check
│   ├── middleware/            # not-found + error handler
│   ├── modules/health/        # routes -> controller -> service
│   └── shared/http-error.ts   # HTTP error primitive
└── tests/                     # env + health HTTP tests
```

**Request flow (implemented):**

```mermaid
flowchart TD
    Req[HTTP request] --> App[src/app.ts\nExpress app]
    App --> Json[express.json limit 1mb]
    Json --> Health[src/modules/health/health.routes.ts]
    Health --> Ctrl[src/modules/health/health.controller.ts]
    Ctrl --> Svc[src/modules/health/health.service.ts]
    Svc --> DBPing[src/db/prisma.ts\npingDatabase SELECT 1]
    DBPing --> PG[(PostgreSQL)]
    App --> NF[src/middleware/not-found.ts]
    App --> Err[src/middleware/error-handler.ts]
```

**Implemented endpoints:**
- `GET /health` - returns service health JSON (`status`, `service`, `uptimeSeconds`, `timestamp`); does not touch the database.
- `GET /health/db` - runs `SELECT 1` through Prisma; returns `200` with `{status:"ok",database:"up"}` or `503` with `{status:"degraded",database:"down"}`.

**Operational behavior (implemented):**
- `src/server.ts` starts listening on `env.HOST:env.PORT` (default `0.0.0.0:3000`), logs reachable LAN IPv4 URLs, and handles `SIGINT`/`SIGTERM` with `server.close()`.
- `src/middleware/not-found.ts` returns JSON 404 (`NOT_FOUND`).
- `src/middleware/error-handler.ts` returns JSON errors; known `HttpError`s preserve status/code/message, unknown errors return 500 `INTERNAL_SERVER_ERROR` and are logged for 5xx.
- `src/db/prisma.ts` creates a singleton Prisma client (global cached outside production) using `PrismaPg` adapter.

**Not implemented (planned):** authentication, user/task/category/dashboard modules, business validation, auth middleware, migrations/models, CORS/rate-limiting/security hardening beyond current minimal middleware, and all product API endpoints.

## 5. API Communication Boundary

- **Boundary:** The frontend is expected to communicate with the backend only through HTTP JSON requests. `taskflow-frontend/src/lib/api-client.ts` is the minimal client boundary and uses `env.apiBaseUrl` (`EXPO_PUBLIC_API_BASE_URL`).
- **Current state:** The frontend skeleton does not make runtime API calls; the API client is present but unused by screens. The backend exposes only health endpoints.
- **Contract status:** No product API contract is implemented. The approved product API contract exists only in `docs/specification.md` (planned, not implemented).
- **CORS/auth headers:** No CORS middleware and no auth/session handling are implemented in backend code. The frontend client sets `Accept: application/json` and `Content-Type: application/json` when sending a body.

## 6. Database and Persistence Architecture

**Implemented:**
- PostgreSQL is provisioned locally by `taskflow-backend/docker-compose.yml` using `postgres:16-alpine`, container `taskflow-postgres`, db/user `taskflow`, host port `5433` mapped to container `5432`, named volume `taskflow_postgres_data`, and a `pg_isready` healthcheck.
- Prisma is configured for PostgreSQL (`taskflow-backend/prisma/schema.prisma`) with generator `prisma-client` outputting to `../src/generated/prisma` (`moduleFormat=cjs`, `runtime=nodejs`).
- Prisma config (`taskflow-backend/prisma.config.ts`) loads dotenv and supplies `datasource.url` from `env("DATABASE_URL")`; migration path is `prisma/migrations`.
- Runtime DB access is limited to Prisma client initialization and `pingDatabase()` (`SELECT 1`).

**Not implemented (planned):**
- No Prisma models/entities.
- No migrations committed.
- No repositories/services for users, tasks, categories, sessions, or dashboard data.
- No seed data.

## 7. Configuration and Environment Management

**Frontend (`taskflow-frontend/.env.example`, `src/config/env.ts`):**
- `EXPO_PUBLIC_API_BASE_URL` (optional explicit override; Web development defaults to `http://localhost:3000`, native development derives the Metro host with port `3000`).
- Public Expo variables are build-time/client-visible by design; `.env` files are gitignored (`.env`, `.env.*`, `!.env.example`).

**Backend (`taskflow-backend/.env.example`, `src/config/env.ts`):**
- `NODE_ENV` (`development|test|production`, default `development`).
- `HOST` (bind interface, default `0.0.0.0`; use `127.0.0.1` to restrict to the local computer).
- `PORT` (integer 1-65535, default `3000`).
- `DATABASE_URL` (required, must start with `postgresql://` or `postgres://`).
- Auth-related secrets/TTLs are present only as commented placeholders in `.env.example`; they are not read by code.
- `.env` files are gitignored (`.env`, `.env.*`, `!.env.example`); the example file documents “Never commit a real `.env`”.

**Secret handling:** No real secrets are committed in tracked config/example files. Database credentials in `.env.example`/Compose are local-development defaults for the local container; production secrets are unknown/not configured.

## 8. Testing Architecture

**Frontend:**
- Runner: Jest (`jest --runInBand`) with `jest-expo` preset (`taskflow-frontend/jest.config.js`).
- Location: `taskflow-frontend/__tests__`.
- Implemented tests:
  - `__tests__/env.test.ts` - validates API base URL fallback/trim/trailing-slash handling.
  - `__tests__/api-client.test.ts` - validates URL composition and `ApiError` behavior using mocked `fetch`.
  - `__tests__/home-screen.test.tsx` - renders the skeleton home screen and asserts the title.

**Backend:**
- Runner: Vitest (`vitest run`) with Node environment (`taskflow-backend/vitest.config.mts`).
- Location: `taskflow-backend/tests`.
- Implemented tests:
  - `tests/env.test.ts` - validates env defaults/coercion and rejects missing/invalid DB URL or port.
  - `tests/health.test.ts` - uses Supertest against `createApp()`; mocks `pingDatabase()` to cover `/health`, `/health/db` success/degraded, and 404 JSON responses.

**Validation status (executed during this documentation pass):** frontend lint/typecheck/test passed; backend lint/typecheck/test passed. Backend DB connectivity check also passed against the local Docker Compose PostgreSQL.

## 9. Build and Development Workflow

**Frontend commands (`taskflow-frontend/package.json`):**

| Command | Purpose |
|---|---|
| `npm start` / `npm run android` / `npm run ios` / `npm run web` | Start Expo dev server / platform targets |
| `npm run lint` | Expo ESLint check |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` / `npm run test:watch` | Jest tests |
| `npm run build` | `expo export --platform web` (static web export) |

**Backend commands (`taskflow-backend/package.json`):**

| Command | Purpose |
|---|---|
| `npm run dev` | Start API with `tsx watch src/server.ts` |
| `npm run build` | `prisma generate && tsc -p tsconfig.build.json` |
| `npm start` | Run compiled `dist/server.js` |
| `npm run lint` | ESLint |
| `npm run typecheck` | `prisma generate && tsc --noEmit` |
| `npm test` / `npm run test:watch` | Vitest |
| `npm run prisma:generate` / `npm run prisma:validate` | Prisma client generation / schema validation |
| `npm run db:up` / `npm run db:down` | Start/stop PostgreSQL Docker Compose service |
| `npm run db:check` | Generate Prisma client and run real DB connectivity check |

**Local development flow (implemented):**
1. Start backend DB: `npm run db:up` in `taskflow-backend`.
2. Verify DB: `npm run db:check`.
3. Start backend API: `npm run dev` (default `0.0.0.0:3000`; use the logged LAN URL for a physical phone).
4. Start frontend: `npm start` in `taskflow-frontend` (Expo CLI; web export/build also available).

## 10. Current Implementation Status

| Area | Status | Evidence |
|---|---|---|
| Repository separation | Implemented | Separate folders/repos, separate package/lock/tsconfig/git metadata |
| Frontend runnable skeleton | Implemented | `src/app/_layout.tsx`, `src/app/index.tsx`, Expo scripts/config |
| Frontend API boundary helper | Implemented (minimal) | `src/config/env.ts`, `src/lib/api-client.ts`, tests |
| Backend runnable skeleton | Implemented | `src/app.ts`, `src/server.ts`, health module, env validation |
| PostgreSQL local provisioning | Implemented | `docker-compose.yml`, `db:up/db:down` scripts |
| Prisma/Postgres connectivity | Implemented | `prisma/schema.prisma` (no models), `src/db/prisma.ts`, `src/db/check-connection.ts`, `/health/db` |
| Product domain/API/features | Not implemented | No product modules/routes/models beyond health and skeleton UI |
| Auth/sessions/security product behavior | Not implemented | Only commented env placeholders; no auth code/endpoints |
| Migrations/product schema | Not implemented | No models in Prisma schema; no migrations |

## 11. Architectural Constraints and Rules

- Keep frontend and backend as independent projects (no monorepo/workspace/shared runtime package).
- Keep API as the only frontend-backend integration boundary.
- Do not implement product features before the relevant approved docs/tasks exist; keep skeleton changes minimal.
- Keep backend layering clear: routes/controllers/services/db access/config/middleware/shared concerns separated.
- Validate environment/config explicitly; do not hardcode secrets.
- Do not commit `.env` files or secrets; keep `.env.example` files non-secret.
- Prisma schema must remain credential-free; connection URL comes from runtime/config (`prisma.config.ts` / env).
- Prefer focused tests for behavior being added; current tests avoid requiring a real DB by mocking DB ping for HTTP tests.

## 12. Future Extension Points

These are extension points supported by the current structure; they are **not implemented features**.

- **Frontend feature modules:** add `src/features/<feature>/` modules (screens/components/hooks/API calls) and wire routes under `src/app/` using Expo Router.
- **Frontend API layer:** extend `src/lib/api-client.ts` with typed request/response handling and auth/session handling when specified.
- **Backend domain modules:** add `src/modules/<domain>/` with `routes -> controller -> service -> db` separation, mounted in `src/app.ts`.
- **Persistence model:** add Prisma models/migrations in `taskflow-backend/prisma/` after product implementation is approved; keep DB access behind backend modules.
- **Configuration:** add new env vars through Zod schemas and `.env.example` placeholders (no secrets committed).
- **Testing:** extend Vitest/Supertest for backend modules and Jest/RNTL for frontend feature screens/components.
- **Operational hardening (when specified):** CORS, auth, logging, rate limits, and deployment configuration can be added at the backend app boundary without collapsing repo separation.

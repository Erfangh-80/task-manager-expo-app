# TaskFlow Backend

Independent Node.js + Express 5 + TypeScript API for TaskFlow. The first
feature slice implements authentication: registration, login, access JWTs,
rotating refresh tokens, reuse detection, sessions, and logout.

## Requirements

- Node.js 24 (see `.nvmrc`)
- npm 11+
- Docker + Docker Compose (for the local PostgreSQL instance)

## Getting started

```bash
npm install
cp .env.example .env
docker compose up -d postgres
npm run db:check
npm run dev
```

The API listens on `0.0.0.0:3000` by default, so it is reachable from the
development computer at `http://localhost:3000` and from a physical phone on the
same network at `http://<dev-computer-lan-ip>:3000`. The server logs the exact
LAN URL(s) at startup.

## Environment

Copy `.env.example` to `.env` and adjust values. `.env` is ignored by Git.

Runtime settings:

```
NODE_ENV=development
HOST=0.0.0.0
PORT=3000
```

`HOST=0.0.0.0` binds the API to all interfaces so a physical Android/iOS device
on the same LAN can reach it. Set `HOST=127.0.0.1` to restrict the API to the
development computer only. The startup log prints each reachable LAN URL.

### Physical Android device through Expo Go

Native React Native requests do not need CORS. The phone must be on the same
Wi-Fi/LAN as the computer, and the computer firewall must allow inbound TCP
port `3000`. Verify from another device before debugging the app:

```bash
curl http://<dev-computer-lan-ip>:3000/health
```

If the phone cannot open that URL in its browser, the problem is the network or
firewall, not the app. A `localhost`/`127.0.0.1` URL on the phone points at the
phone itself.

Required authentication settings:

```
AUTH_ACCESS_TOKEN_SECRET=<at least 32 characters, different from the refresh secret>
AUTH_REFRESH_TOKEN_SECRET=<at least 32 characters>
AUTH_ACCESS_TOKEN_TTL=15m
```

The TTL accepts an integer followed by `s`, `m`, or `h` and is capped at 15
minutes. Access JWTs use HS256; refresh tokens are opaque 256-bit values stored
only as HMAC-SHA256 hashes. Never commit real secrets.

Browser access uses an explicit CORS allowlist:

```
CORS_ALLOWED_ORIGINS="http://localhost:8081,http://127.0.0.1:8081"
```

Values are exact origins separated by commas; wildcards are rejected. The Expo
web development server defaults to `http://localhost:8081`. If it starts on a
different port, add that exact origin (for example
`http://localhost:8082`). If you open Expo Web through the computer's LAN IP,
add that origin too (for example `http://<dev-computer-lan-ip>:8081`). When
`CORS_ALLOWED_ORIGINS` is omitted, development and test use the two localhost
origins above; production requires an explicit allowlist. Native mobile requests
do not send an `Origin` header, so CORS is not the cause of native connectivity
failures.

## PostgreSQL

```bash
# Start the local database (host port 5433)
docker compose up -d postgres

# Stop it, keeping data
docker compose down

# Stop it and delete the data volume (destructive)
docker compose down -v
```

Connection string used by the example environment:

```
postgresql://taskflow:taskflow_dev_password@localhost:5433/taskflow?schema=public
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start the API with file watching (tsx) |
| `npm run build` | Generate Prisma Client and compile to `dist/` |
| `npm start` | Run the compiled API |
| `npm run lint` | Lint TypeScript sources |
| `npm run typecheck` | Generate Prisma Client and type-check |
| `npm test` | Run unit and integration tests (requires `taskflow_test`) |
| `npm run test:unit` | Run unit tests without a database |
| `npm run test:integration` | Run HTTP/integration tests against `taskflow_test` |
| `npm run test:watch` | Run tests in watch mode |
| `npm run prisma:generate` | Generate Prisma Client |
| `npm run prisma:validate` | Validate the Prisma schema |
| `npm run db:up` / `db:down` | Start/stop PostgreSQL via Docker Compose |
| `npm run db:check` | Verify PostgreSQL connectivity |

## Structure

```
src/
  app.ts                 Express application factory
  server.ts              Process entry point and graceful shutdown
  config/env.ts          Validated environment configuration
  db/prisma.ts           Single Prisma Client instance and database ping
  db/check-connection.ts Standalone connectivity check
  middleware/            Cross-cutting HTTP middleware (auth, errors)
  modules/auth/          Registration, login, refresh, logout
  modules/health/        Health module (routes -> controller -> service)
  shared/                Small shared primitives
  generated/prisma/      Generated Prisma Client (ignored by Git)
prisma/
  schema.prisma          Users, sessions, refresh tokens
  migrations/            Committed auth schema migrations
tests/                   Vitest + Supertest unit and integration tests
```

Route handlers stay thin: routing, HTTP mapping, business logic, and database
access live in separate files. New product modules should follow the same
`routes -> controller -> service -> db` direction.

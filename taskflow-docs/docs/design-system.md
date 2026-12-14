# TaskFlow frontend design system

| Field | Value |
|---|---|
| Status | Implemented in the current frontend; palette values are provisional pending the supplied visual reference. |
| Scope | Existing authentication, home, categories, tasks, Trash and app-shell UI. This is a presentation-layer harmonization; no backend API, schema, migration or task/category business behavior is changed. |
| Sources | `taskflow-frontend/src/theme/tokens.ts`, `ThemeProvider.tsx`, `components/ui/`, and the existing `src/i18n/` provider. |
| Last updated | 2026-12-12 |

## 1. Visual direction and reference status

TaskFlow uses a calm productivity aesthetic: a purple/indigo primary, soft lavender canvas, clear white/dark surfaces, readable text hierarchy, restrained borders and elevation, and generous spacing. Green and teal are not the product identity. The existing category swatch palette still permits user-selected teal/green tags; those colors describe category metadata and are not applied as brand accents.

The multi-screen visual reference described in the request was not present in the message payload or repository assets during this implementation. Exact pixel or color matching to that image therefore cannot be verified. The values below are explicit provisional choices based on the requested purple/indigo direction and the existing centralized token module. Replace/tune them against the source mockup when it is available; do not describe these values as extracted from it.

## 2. Color tokens

Components consume semantic colors through `useTheme()` / `useThemedStyles()` rather than fixed light colors. `ThemeProvider` supports `system`, `light`, and `dark`; the preference is persisted through the existing preferences store. The root status bar follows the resolved theme.

| Semantic token | Light | Dark | Intended use |
|---|---|---|---|
| `primary` | `#6D4AFF` | `#9B8CFF` | Main actions, selected states, links |
| `primaryPressed` | `#5734E6` | `#8A79FF` | Pressed primary action |
| `primarySoft` | `#EEEBFF` | `#2A2350` | Selected/quiet accent surface |
| `background` | `#F7F5FF` | `#0E0B1A` | Screen canvas |
| `surface` | `#FFFFFF` | `#171327` | Cards, fields and dialog surfaces |
| `surfaceElevated` | `#FFFFFF` | `#1F1A33` | Menus and elevated surfaces |
| `surfaceMuted` | `#F4F2FB` | `#211B36` | Inputs and secondary surfaces |
| `foreground` | `#17123B` | `#F5F2FF` | Primary text |
| `foregroundMuted` | `#625D78` | `#B7B0D0` | Supporting text |
| `border` | `#E7E2F4` | `#2C2644` | Subtle separators and outlines |
| `success` | `#15803D` | `#6EE7A0` | Success feedback |
| `warning` | `#B45309` | `#FBBF24` | Warning feedback |
| `destructive` | `#DC2626` | `#F87171` | Destructive actions and errors |
| `focusRing` | `rgba(109, 74, 255, 0.18)` | `rgba(155, 140, 255, 0.28)` | Keyboard/web focus treatment |

The complete semantic palette, including info, disabled, overlay and tab-bar colors, is defined in `src/theme/tokens.ts`. Task status and priority continue to use text labels and borders/surfaces; color is not the sole signal.

## 3. Type, spacing, shape and elevation

The system uses the platform/system font stack so Persian glyphs retain native fallback coverage; no font dependency or font asset was added.

- **Type scale:** display 32/40, heading 26/34 and 22/30, section heading 18/26, body 15/23, small 13/20, caption 12/18; button and label weights are semibold/bold. Values are font-size/line-height in React Native logical units.
- **Spacing:** `xxs 2`, `xs 4`, `sm 8`, `md 12`, `lg 16`, `xl 20`, `xxl 24`, `xxxl 32`, `huge 40`.
- **Radii:** `sm 10`, `md 14`, `lg 18`, `xl 22`, `xxl 28`; pills use a large circular radius. Cards use a continuous 20 px radius and controls use 14 px by default.
- **Elevation:** restrained card shadow `0 10px 30px rgba(46, 26, 107, 0.08)`, elevated surface `0 18px 44px rgba(46, 26, 107, 0.14)`, and FAB shadow `0 12px 28px rgba(109, 74, 255, 0.34)`. Theme-specific surfaces/borders provide separation in dark mode.
- **Content width:** forms use a 480 px maximum width on wide viewports while remaining full-width on mobile.

All tokens are centralized in `src/theme/tokens.ts`; component style factories consume the active `ColorTokens` object.

## 4. Shared components and icon strategy

The frontend reuses `FormField`, `SubmitButton`, `FormError`, `ConfirmDialog`, `LoadingScreen`, `Brand` and the existing `Icon` component. `IconButton` is the shared theme-aware icon-only control. `Icon` remains the platform-independent local icon set; it now includes eye/eye-off symbols for password visibility and the existing navigation/action glyphs are reused for the app shell. The installed `expo-symbols` package was inspected; no additional icon package or duplicate icon system was introduced.

Every password field owns its own reveal state. The accessible button swaps eye/eye-off icons and localized “Show password” / “Hide password” names, without changing the input value, focus, validation or submission behavior. Passwords are not logged or placed in accessibility labels.

## 5. App shell and navigation

The authenticated shell provides four localized destinations:

| Destination | Route | Purpose |
|---|---|---|
| Home | `/(app)/home` | Existing authenticated landing page and entry points |
| Tasks | `/(app)/tasks` | Existing task list and filters |
| Categories | `/(app)/categories` | Existing category list |
| More | `/(app)/more` | Language, appearance, notification settings/inbox and existing sign-out action |

A floating create action is shown on the task list (new task) and category list (new category), not on unrelated pages. The bar is omitted on nested forms, task detail, Trash and auth routes so the existing back/keyboard/safe-area behavior remains intact. Route names, auth redirects, task/category API calls and deep-link paths are unchanged. More exposes app preferences, notification settings, and the notification inbox. This More screen is not a Dashboard or Feature 04 implementation.

### Presentation follow-up — 2026-12-12

- Home keeps the existing dashboard summary and metrics unchanged. The greeting aligns to the active reading direction (Persian right, English left); the account identity and Logout action now live in a localized user-icon menu, with the language switch beside the icon.
- Task search, status and priority remain easy to reach. Category/date filters, Today/Overdue and sorting are progressively disclosed in an accessible collapsible panel. Selected filters and category checkboxes use the same soft semantic accent surfaces in light and dark themes.
- Task and category rows share the same bordered card hierarchy. Task metadata (status, priority, Jalali due/overdue date, and category labels) and category task-count navigation remain visible and operable; category colors are small accents rather than the product identity.
- The account popover uses shared Pressable/menu semantics across web and native because the installed native menu fallback does not invoke actions on web. Outside press, Escape on web, and the Android hardware Back action dismiss it.

## 6. Localization, direction and date invariants

- Persian (`fa`) remains the default regardless of device locale and uses RTL; English (`en`) uses LTR.
- The existing `I18nProvider` and translations remain the only localization system. The More page exposes accessible Persian/English radio choices; the existing compact language switch remains on auth/home surfaces.
- Locale (`fa`/`en`) and appearance (`system`/`light`/`dark`) remain app-local preferences. Native platforms store them through the existing SecureStore-backed preferences store; Expo Web remains an in-memory preview. Providers render Persian/system defaults immediately, then restore saved choices; read failures leave those defaults in place. No locale field, persistence, or preferences API is added to the backend.
- Text direction uses `textDirectionStyle`, machine-readable inputs retain their LTR override, and horizontal navigation/rows mirror through `rowDirectionStyle`.
- Account timezone is distinct from app language: registration exposes no timezone selector or request field; the strict backend applies `Asia/Tehran` and rejects an unexpected timezone. More does not edit account/profile fields or timezone after registration.
- Task dates use a localized calendar picker in the current implementation (Jalali/RTL in Persian; Gregorian/LTR in English); API and storage remain Gregorian `YYYY-MM-DD`. The picker choice is tracked under Feature 03 `OQ-TASK-11`. Account date calculations use the stored IANA timezone, defaulting to `Asia/Tehran`.
- Notification settings enable native local task reminders only after explicit permission; the inbox is authenticated and owner-scoped. Expo Web does not schedule local notifications, and remote push is not implemented.
- Authentication restore, protected routes, redirects, API contracts, and Task Management routes remain unchanged.

## 7. Accessibility and interaction

- Shared icon-only controls expose a localized accessibility name, button role, selected/disabled state where appropriate, and a minimum 48 logical-unit target.
- Navigation uses tab/tablist semantics, localized labels and a selected state. The FAB has a localized action name and a 56 × 56 target.
- Language/theme choices expose radio roles and selected states. Form errors remain alerts/live regions; fields retain their labels, hints and validation feedback.
- Direction is conveyed by layout/text direction rather than color. Status/priority continue to include text. Pressed, disabled, loading, empty and error states remain present.
- Theme changes recompute component styles; dialogs, loading, forms, categories, tasks, navigation and auth screens use the active palette instead of a module-level light-only color object.

## 8. Validation and remaining review

Latest checks ran on Node.js `22.22.3` with npm `10.9.8`; this Node version is below both projects' declared `>=24` requirement. Backend generation/typecheck/build used `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true` and a test-only `taskflow_test` URL because the sandbox could not reach `binaries.prisma.sh`; this is static generated-client/TypeScript evidence only, not Prisma engine behavior or a live database.

| Check | Result |
|---|---|
| Frontend `npm test -- --watch=false` | **Passed:** 55 suites / 305 tests, including registration timezone omission/rejection, localized calendar date selection, notification preferences/inbox/listener/scheduler, language direction, theme changes, and existing feature regressions. |
| Frontend `npm run typecheck` | **Passed.** |
| Frontend `npm run lint` | **Passed** with no warnings. |
| Frontend `npm run build` | **Passed:** Expo web export; no Android/iOS build or device run was performed. |
| API URL resolver | Explicit configured loopback maps to same-origin on web, `10.0.2.2` on Android emulators, and fails fast on physical devices. Resolver tests pass; device/LAN reachability has not been verified. |
| Backend `npm run test:unit` | **Passed:** 37 files / 374 tests after generating the missing Prisma client with the schema-engine stub. |
| Backend `npm run lint` | **Passed.** |
| Backend `npm run typecheck` and `npm run build` | **Passed** with the Prisma schema-engine override described above; no database connection was made. |
| Backend PostgreSQL integration tests / migration checks | **Not run:** no dedicated `TEST_DATABASE_URL` was configured, so the guarded `taskflow_test` target was not verified. No migration, reset, or database modification was performed. |

Automated checks do not replace iOS/Android device review or confirmation against the missing source mockup. Exact palette values remain provisional until reviewed against that image.

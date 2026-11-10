# Executive Summary

This report is a read-only architectural and security baseline of the tracked Next.js frontend, inspected on 2026-11-10. The application is an early-stage DEVE Initiative platform shell with implemented account registration, login, password recovery, and profile editing. Article search, paid subscriptions, and protected VIP content are not implemented in the inspected source. WordPress supplies identities, credentials, JWTs, profile data, and roles through WPGraphQL; Next.js acts as a backend for the browser.

The strongest existing controls are server-held HttpOnly cookies, mandatory origin checks on all seven POST handlers, bounded and typed field validation, server-derived profile identity, password confirmation for sensitive profile changes, registration CAPTCHA verification, and distributed rate-limit integration. JWT decoding is used for scheduling rather than as proof of identity.

Current-source reinspection confirms that the intended cookie-based refresh implementation has been restored at `app/api/auth/refresh/route.ts`. The developer identified the original registration copy as an accidental overwrite, not an intended architectural design. The original F01 defect is resolved at the source-contract level; end-to-end renewal remains untested. Remaining material concerns include retaining a previous account's refresh cookie when a subsequent login cannot obtain one, deployment-dependent trust in forwarded headers, unthrottled upstream work during page renewal and profile authentication, and weaker limits during Redis outages.

Local TypeScript checking passed both initially and after the refresh correction. Targeted ESLint for the corrected refresh handler passed. The original full-source ESLint check failed with six errors and seven warnings; a targeted pass does not establish that the full-source failures are resolved. No application, backend, external service, build, dependency installation, or network security audit was run. Findings below distinguish source-confirmed behavior from deployment and backend questions. No Critical vulnerability or unconditional account takeover is established by this inspection.

# Repository Structure and Module Inventory

The initial tracked inventory contains 48 files and the initial working-tree status was clean. Paths below refer to repository-relative source; line references describe the initial baseline except for the subsequently reviewed refresh handler. The developer restored that handler after the initial analysis; current Git status shows their refresh-route modification and this untracked report. This report is the only file created or edited by the reviewer. The focused reinspection covered the restored handler, `components/SessionKeeper.tsx`, and its auth, cookie, request-guard and rate-limit dependencies; unrelated findings retain their original evidence baseline.

| File or group | Purpose and classification |
| --- | --- |
| `app/layout.tsx:1-29` | Root Server Component; global CSS, Geist/Geist Mono via `next/font/google`, document language, generic starter metadata. Does not provide a shared authenticated header. |
| `app/page.tsx:1-11` | Public homepage metadata and client shell entry point. |
| `app/login/page.tsx:15-43` | Server `LoginGate`, request-time session lookup under Suspense, signed-in card or login form. |
| `app/register/page.tsx:16-42` | Server `RegisterGate`, analogous session lookup and shared registration background. |
| `app/profile/page.tsx:25-169` | Protected server page, profile viewer query, role-to-membership mapping, session expiry passed to the client. |
| `app/forgot-password/page.tsx:1-12` | Public static recovery shell, noindex metadata, interactive request form. |
| `app/reset-password/page.tsx:6-50` | Public reset page, asynchronous search parameters under Suspense; `key` and `login` become form props; noindex and no-referrer metadata. |
| `app/api/auth/login/route.ts:20-82` | POST login boundary: CSRF, validation, IP/account limiting, WordPress authentication, cookies. |
| `app/api/auth/register/route.ts:151-254` | POST registration boundary: validation, CAPTCHA, user creation, optional automatic login. |
| `app/api/auth/refresh/route.ts:1-59` | Restored POST access-token renewal: origin guard, refresh-IP limit, refresh-cookie exchange, access cookie and expiry response. |
| `app/api/auth/logout/route.ts:6-22` | POST browser-cookie logout and layout revalidation. |
| `app/api/auth/forgot-password/route.ts:41-93` | POST reset-email request with generic responses and silent account throttle. |
| `app/api/auth/reset-password/route.ts:48-118` | POST reset-key redemption and local session-cookie clearing. |
| `app/api/profile/update/route.ts:154-333` | Authenticated POST profile mutation with allow-listed fields and current-password checks. |
| `lib/auth-server.ts:23-527` | Cookie contract, endpoint resolution, JWT expiry decoding, GraphQL transport, password login/check, refresh, and verified viewer identity. |
| `lib/session.ts:29-50` | Server Component session lookup using `connection()`, asynchronous cookies, and authenticated viewer username. |
| `lib/security.ts:19-203` | No-store JSON responses, dual response flags, origin/content-type guard, JSON parsing, proxy-derived client IP. |
| `lib/rate-limit.ts:27-254` | Named policies, hashed identifiers, Upstash sliding windows, per-process memory fallback, 429/503 responses. |
| `lib/captcha.ts:20-69` | Fail-closed server Turnstile verification. |
| `proxy.ts:30-65` | Navigation-time access-token renewal for profile/login/register; not an authorization layer. |
| `components/HomeForm.tsx` (764 lines) | Client page shell, duplicated logo/header/footer/wave, public placeholder, direction persistence, development mock identity. Default export is named `DeveLayoutShell`, despite filename. |
| `components/ProfileForm.tsx` (1,530 lines) | Client profile state/validation/mutations/logout plus its own shell and reusable-looking local presentation helpers. Exports `ProfileUser` and `Membership` types used by the server page. |
| `components/LoginForm.tsx` (221 lines) | Controlled credential fields, remember flag, POST login, hard navigation to profile. |
| `components/RegisterForm.tsx` (651 lines) | Controlled registration fields, password checklist, CAPTCHA state/reset, field errors and post-registration navigation. |
| `components/ForgotPasswordForm.tsx` (195 lines) | Identifier form and generic email-sent state. |
| `components/ResetPasswordForm.tsx` (274 lines) | Password confirmation/checklist and form/invalid-link/done states. |
| `components/SessionKeeper.tsx` (115 lines) | Invisible client timer and visibility listener; POST renewal with retry scheduling. Mounted only on successfully loaded profile. |
| `components/SignedInCard.tsx` (158 lines) | Signed-in gate card, profile link, server logout and hard navigation. |
| `components/TurnstileWidget.tsx` (153 lines) | On-demand third-party script loader, widget lifecycle, token callbacks and resets. |
| `components/AuthGateSkeleton.tsx` (24 lines) | Presentational Suspense fallback with accessible busy status. |
| `app/globals.css` (26 lines) | Tailwind import, theme tokens, system dark-mode colors and default body typography. |
| `next.config.ts:3-19` | Development origins, experimental agent feedback, Cache Components, partial prefetching, Turbopack CSS loader. |
| `tsconfig.json`, `eslint.config.mjs` | Strict TypeScript/bundler resolution and Next.js TypeScript/Core Web Vitals ESLint rules. |
| `postcss.config.js`, `tailwind.config.js` | Tailwind/PostCSS/autoprefixer setup; Tailwind config contains only content globs and empty extension/plugins. |
| `package.json`, `package-lock.json` | Dependency declarations, scripts, and generated npm dependency resolution (lockfile v3). |
| `.gitignore` | Excludes dependencies, build output, environment files, PEM files, generated Next types and TypeScript incremental state. |
| `README.md` | Uncustomized create-next-app guide; lacks account/backend/security setup. |
| `AGENTS.md` | Managed Next.js documentation-first block; unchanged. |
| `app/favicon.ico` | Framework-served binary favicon. |
| `public/devein.png` | Static brand image; no source reference found. Binary content not interpreted. |
| `public/file.svg`, `public/globe.svg`, `public/next.svg`, `public/vercel.svg`, `public/window.svg` | Unreferenced starter assets by source-reference search; retained files, not proven safe to delete. |

There are no tracked tests, CI workflows, Dockerfiles, Compose files, application database adapters, GraphQL-generated types, `loading.tsx`, error boundaries, `/about` page, or separate middleware file. Generated `.next` files and installed dependencies are not application source; selected installed framework/library documentation and implementation were read only to interpret version-specific behavior. Comments about earlier security phases and planned `lib/wp.ts` are historical/planning context, not evidence that those earlier implementations or future modules exist.

# Technology Stack and Dependencies

`package.json:11-34` declares Next.js **16.4.1**, React/React DOM **19.3.0**, TypeScript `^5`, ESLint `^9`, Tailwind `^4.3.3`, Lucide React, and Upstash Redis/rate-limit clients. Lockfile resolutions inspected include TypeScript **5.9.3**, ESLint **9.39.5**, Tailwind **4.3.3**, `@upstash/ratelimit` **2.2.0**, and `@upstash/redis` **1.41.0** (`package-lock.json:2351,2363,3387,5371,5842,5851,6501,6716`). These describe lockfile state, not a claim that dependency advisories were checked.

Apollo Client, `graphql`, `js-cookie`, and `@types/js-cookie` are declared but no corresponding application imports were found. GraphQL requests use native `fetch`; browser cookies are not managed with js-cookie. Removal should follow a deliberate dependency review. PostCSS and the Turbopack-specific Tailwind loader are both configured; redundant processing or legacy Tailwind configuration is **Requires verification** through a future approved build, not established by inspection.

Scripts are `dev`, `build`, `start`, and `lint` (`package.json:5-9`); there is no test or typecheck script. TypeScript enables `strict`, `noEmit`, `allowJs`, `skipLibCheck`, bundler module resolution, `@/*` aliases, and incremental checking. Its includes reference ignored `.next` route types. No Node version pin is tracked; `@types/node` major 20 is a type dependency, not a runtime declaration.

Relevant installed Next.js guides were consulted under `node_modules/next/dist/docs/`: `01-app/01-getting-started/16-proxy.md`, `15-route-handlers.md`, `01-app/03-api-reference/03-file-conventions/proxy.md`, `01-app/02-guides/authentication-with-cache-components.md`, and `environment-variables.md`. They confirm the Proxy naming/Node runtime, request-header forwarding, uncached mutation routes, request-time session considerations, and public environment-variable build-time inlining. The installed `generate-agent-files.js` also confirms that development can write managed AGENTS blocks; no development command was run.

# System Architecture

```text
Browser
  | GET page/navigation (cookies)
  v
Next.js Proxy [only /profile/*, /login, /register]
  | optional refreshJwtAuthToken -> WordPress
  v
Server pages -> authenticated WordPress viewer -> safe profile props
  | HTML / React Server Component output
  v
Client forms -> same-origin POST /api/*
  -> origin/content-type guard -> validation/limits -> WordPress GraphQL
  -> mapped JSON + HttpOnly Set-Cookie

Registration -> Turnstile siteverify (Next server -> Cloudflare)
Rate-limited handlers -> Upstash Redis, or per-process fallback
Browser registration -> Cloudflare widget script/frame
Browser home/profile -> Google Fonts CSS/font resources
```

This is a compact backend-for-frontend with no frontend-owned database. The browser does not receive JWTs through API JSON or Server Component props. WordPress verifies credentials and authenticated viewer queries. Native GraphQL variables keep input separate from query syntax.

Server boundaries are the App Router pages, route handlers, proxy, and `lib` helpers. Interactive components use `"use client"`; passwords exist transiently in browser state and are sent to same-origin handlers. The server passes names, email, membership, and access expiry to profile components, not bearer credentials. `lib/session.ts` imports server-only Next APIs; other security helpers rely on import discipline and Node APIs rather than explicit `import 'server-only'` markers.

There is no common session provider or real authenticated homepage state. `HomeForm.useAuth` deliberately treats production as guest (`components/HomeForm.tsx:77-105`), while profile derives identity server-side. Local development mocks never constitute backend authorization. The so-called telemetry wave is deterministic decorative SVG generated locally; it is not a telemetry or analytics integration.

Strengths are small route surfaces, shared security helpers, and backend-derived mutation identity. Weaknesses are multiple session paths with inconsistent renewal/error behavior, a separate unbounded profile fetch, very large shell/form components, and incomplete product/runtime documentation.

# API and Backend Integration

All seven implemented API routes export POST only. There is no browser-facing generic GraphQL proxy. Shared `wpGraphQL` (`lib/auth-server.ts:232-257`) POSTs JSON with variables, conditionally attaches a bearer token, disables caching, uses a ten-second abort timeout, and returns HTTP status plus a TypeScript-asserted JSON body. It does not perform runtime schema validation. Caller-specific logic interprets GraphQL errors, which can occur with HTTP 200.

| Next endpoint / server caller | Observed WordPress operations | Important boundary |
| --- | --- | --- |
| `/api/auth/login` | `login`, then `viewer { jwtRefreshToken }` | Password goes server-to-server; cookies issued locally. |
| `/api/auth/register` | `registerUser`, then login and viewer refresh query | CAPTCHA and IP limit precede account creation. |
| `/api/auth/refresh` | `refreshJwtAuthToken` | Restored bodyless POST contract; uses HttpOnly refresh cookie and returns `expiresIn` plus access cookie. |
| `/api/auth/logout` | None | Local cookie deletion; no remote revocation. |
| `/api/auth/forgot-password` | `sendPasswordResetEmail` | Email delivery and link generation belong to WordPress. |
| `/api/auth/reset-password` | `resetUserPassword` | Backend must validate reset key, ownership, expiry, and single use. |
| `/api/profile/update` | `viewer` identity, optional token refresh, optional `login` password check, `updateUser` | Mutation ID comes from verified viewer, never caller payload. |
| Login/register server gates | `viewer { username }` | Invalid/error results become signed-out UI. |
| Profile server page | `viewer { firstName lastName email username roles { nodes { name } } }` | Controls profile rendering and membership badge. |
| Navigation proxy | `refreshJwtAuthToken` | Renews only absent/locally expired access tokens; does not establish authorization. |

`getGraphqlUrl()` validates URL syntax and refuses missing configuration; production non-HTTPS only logs a warning (`lib/auth-server.ts:93-120`). It does not restrict schemes to HTTP(S), hosts, or redirects. Request bodies cannot choose the endpoint, so a user-controlled SSRF vulnerability is not established. Operator-controlled endpoint changes remain sensitive because passwords and bearer tokens are sent there.

Source expects WPGraphQL and JWT plugin fields and mentions Ultimate Member role slugs. Exact plugin versions, resolver authorization, registration approval/email verification, schema support, JWT refresh semantics, and WordPress Docker configuration are absent. Those contracts are **Requires verification**; comments asserting plugin behavior are not backend proof.

# Authentication and Session Lifecycle

## Registration

1. `/register` runs `RegisterGate` and `getSignedInUsername`; a recognized viewer sees `SignedInCard`, otherwise `RegisterForm` (`app/register/page.tsx:16-38`).
2. The client checks required fields, username/email shape, password checklist and confirmation; a Turnstile token is required. `handleSubmit` sends only identity fields, password and CAPTCHA (`components/RegisterForm.tsx:305-363`). Failed submissions discard/reset CAPTCHA; automatic login success hard-navigates to `/profile`; account-only success schedules `/login` after 2.5 seconds.
3. Route POST guards origin/JSON, limits registration per IP, resolves backend configuration, parses JSON, and validates names (required, <=50), username (3–60), email (<=254), and password (8–128, mixed case, digit and non-whitespace symbol) (`app/api/auth/register/route.ts:60-103,151-192`).
4. `verifyTurnstileToken` requires a configured secret, token length <=2,048 and successful Cloudflare verification, with a five-second timeout. Invalid token yields 400; missing/misconfigured/unreachable service yields 503.
5. `registerUser` creates the account. Backend messages are mapped to safe 400/403/409 responses; no JSON or network failure yields 502. A timeout after successful backend creation leaves an ambiguous outcome; automatic retry can encounter an existing account.
6. `loginWithPassword` runs login and a viewer refresh query. Successful login sets access and optional session refresh cookie and returns 201. If login fails after creation, response remains 201 with `authenticated:false` (`:231-251`). Registration is not transactional with login. Email verification or approval is not enforced in this frontend; backend requirements are **Requires verification**.

The current `/api/auth/refresh` contains no registration mutation, credential login, CAPTCHA verification or registration-policy consumption. Registration remains at `/api/auth/register`; the accidental overwrite is retained only as historical, resolved finding F01.

## Login and session persistence

`LoginForm.handleLogin` sends trimmed username/email, untouched password, and boolean remember to `/api/auth/login`, then navigates to `/profile` (`components/LoginForm.tsx:43-75`). The route checks origin/JSON, IP limit, JSON object, nonempty bounded credentials (254/256), then account limit. Invalid credentials return generic 401; transport failures 502; missing endpoint 500 (`app/api/auth/login/route.ts:20-68`).

`loginWithPassword` uses `requestLogin`, then authenticated `fetchRefreshToken` (`lib/auth-server.ts:273-338`). Missing refresh token is nonfatal and logged. Access JWT lives in `authToken`; refresh token in `refreshToken`. Both are HttpOnly, SameSite Strict, host-scoped (no Domain), Path `/`, Secure by production default with an explicit environment override (`:123-127,174-215`). Access Max-Age is expiry minus five seconds, minimum one second, or 300 seconds when unreadable. Refresh is a browser-session cookie unless remember is true, then seven days. Cookie persistence does not establish actual backend token validity, and browser session restoration can preserve session cookies.

Neither successful login nor registration clears an old refresh cookie when the new refresh lookup returns null. Consequently their intended access-only fallback is not guaranteed in a browser already holding another session (finding F02).

## Refresh

Three distinct paths exist:

* **Navigation:** `proxy()` checks refresh presence and decoded access expiry with a 15-second skew. It calls `refreshAccessToken`, updates the current request cookie headers and response cookie on success, deletes both on invalid refresh, and preserves them on config/network error (`proxy.ts:30-59`). Installed `NextResponse` implementation forwards `init.request.headers`; this supports the intended current-request visibility. Browser/framework behavior remains untested.
* **Profile mutation:** `authenticateRequest` validates the current access token through WordPress; if absent/expired/rejected it performs one refresh exchange and another verified viewer lookup (`lib/auth-server.ts:448-527`). It returns `renewedToken` for persistence. Upstream/config failures generally preserve cookies; invalid refresh ends them.
* **Open tab:** `SessionKeeper` schedules 60 seconds before expiry (minimum five seconds), renews when an overdue tab becomes visible, serializes requests within that component, redirects on 401 and retries other failures after 30 seconds (`components/SessionKeeper.tsx:26-112`). Its bodyless JSON-header POST now matches the corrected handler: mandatory origin guard with JSON parsing waived, `refresh:ip` limit (60/15 minutes), refresh cookie lookup, `refreshAccessToken`, then access-cookie issuance and `{ ok:true, success:true, expiresIn }` on success (`app/api/auth/refresh/route.ts:23-58`). Rejected refresh tokens return 401 and clear both cookies; configuration/network failures return 500/502 and preserve cookies. Missing refresh cookie returns 401 without clearing a remaining access cookie (`:31-33`), contrary to the route comment. This is a minor lifecycle/documentation inconsistency: SessionKeeper redirects to login even if the access token still works, and the login gate may then show the signed-in card until access expiry. Decide explicitly whether an access-only session should be cleared or allowed to run to expiry. Rate-limit failures return 429/503 and preserve cookies. Actual WordPress/browser renewal is **Requires verification**.

### Restored HTTP refresh contract: verified source behavior

The handler order is origin guard -> refresh-IP limit -> cookie lookup -> WordPress exchange -> response. The client sends a Content-Type header but no body; disabling JSON enforcement is compatible with this request, and no body parser is called. Origin and Fetch Metadata checks still apply (`lib/security.ts:70-121`).

| Condition | Handler response / cookie effect | SessionKeeper behavior |
| --- | --- | --- |
| Origin guard rejects | 403, no cookie mutation | Retry after 30 seconds. |
| Refresh-IP limit exceeded / limiter unavailable | 429 / 503 with Retry-After, no cookie mutation | Retry after 30 seconds; Retry-After is not read. |
| Refresh cookie missing | 401, no cookie clearing (`refresh/route.ts:31-33`) | Hard navigation to `/login`. |
| Helper returns invalid | 401, both cookies cleared (`:38-43`) | Hard navigation to `/login`. |
| Helper returns config / unreachable | 500 / 502, cookies preserved (`:45-49`) | Retry after 30 seconds. |
| Helper returns new access token | 200 with `ok`, `success`, `expiresIn`; access cookie replaced (`:52-58`) | Schedule from expiresIn, 60 seconds early with a five-second minimum. |

`refreshAccessToken` resolves the configured endpoint and sends `refreshJwtAuthToken` with the refresh token as a GraphQL variable through the ten-second, no-store transport (`lib/auth-server.ts:62-70,232-257,362-387`). It returns config on missing/invalid endpoint, unreachable on fetch exceptions or a missing JSON/5xx response without a token, and invalid when no token is returned in other responses. It accepts a truthy returned token before checking HTTP status; this existing upstream-shape concern remains covered by F12. `getAccessTtlSeconds` supplies both the access-cookie Max-Age and response expiry, using decoded exp minus five seconds, minimum one second, or a 300-second fallback (`:164-188`). Successful HTTP renewal leaves the refresh cookie and its persistence unchanged. All handler responses use no-store JSON, including the limiter responses (`lib/security.ts:26-45`, `lib/rate-limit.ts:230-254`). These are code-path observations, not executed response tests.

**Remaining implementation concerns:** the missing-refresh-cookie branch does not implement its comment's cookie-clearing promise; SessionKeeper does not honor Retry-After, coordinate tabs, or apply a browser fetch deadline. The IP budget and its proxy-header dependency remain deployment-sensitive. These concerns are separate from the resolved accidental overwrite and do not show that the restored happy-path contract is broken.

**Runtime not verified:** WordPress refresh acceptance/rejection, real Set-Cookie persistence, browser scheduling/visibility transitions, expiry boundaries, concurrent requests and Redis/ingress behavior. No application or backend requests were made during reinspection.

There is no refresh-token rotation or extension in these renewal paths. Whether WordPress rotates, revokes or expires refresh tokens is **Requires verification**. No cross-tab renewal coordination exists. Server gates do not independently refresh; profile fetch also does not retry on backend rejection of a locally unexpired JWT. Only successful profile rendering mounts SessionKeeper.

## Logout

`SignedInCard.handleLogout` and `ProfileForm.handleLogout` POST without a body; origin guard remains mandatory while JSON requirement is waived. The handler deletes both cookies with the shared attributes, calls `revalidatePath('/', 'layout')`, and returns no-store JSON (`app/api/auth/logout/route.ts:6-22`). Signed-in card hard-navigates; profile uses router replacement/refresh and removes legacy localStorage. Homepage's development logout ignores HTTP failure and reloads (`components/HomeForm.tsx:214-227`). No WordPress logout/revocation call exists. A stolen token's later validity cannot be inferred from cookie deletion. Concurrent in-flight requests may race logout; no session generation or refresh cancellation coordination is implemented.

## Password recovery/reset

`ForgotPasswordForm.handleSubmit` sends an identifier to the guarded handler (`components/ForgotPasswordForm.tsx:37-81`). IP policy is 5/15 minutes and account policy 3/hour. Account-limit exhaustion silently returns the same success body without sending email. Valid-looking identifiers reach `sendPasswordResetEmail`; GraphQL errors are logged but otherwise receive generic success, while HTTP >=500/non-JSON/network failure returns 502 (`app/api/auth/forgot-password/route.ts:41-92`). This reduces body/status account enumeration but does not establish timing resistance or email delivery.

WordPress must construct a link pointing to `/reset-password?key=...&login=...`; no corresponding backend email-link hook is present. `ResetGate` reads those parameters and passes them to `ResetPasswordForm`, which validates password/confirmation and sends the pair and new password to `/api/auth/reset-password`. The handler checks origin/JSON, IP limit, key/login bounds, and server password rules before `resetUserPassword` (`app/api/auth/reset-password/route.ts:48-117`). Invalid-link errors are mapped to generic 400; service failures to 502; success clears this browser's cookies, clears form passwords and shows a sign-in link. Key ownership/expiry/reuse and other-device revocation are backend responsibilities. The route checks mutation payload presence rather than returned `user.id`, so strict success-shape validation could be improved.

The reset page explicitly sets no-referrer metadata and noindex. The reset URL remains in the address/history, and the key is present in client props; hosting/access-log redaction and cache behavior are **Requires verification**. This is sensitive reset data, not proof of a cross-origin leak.

## Protected routes, profile retrieval and updates

`ProfilePage` reads `authToken`, redirects missing/unauthorized tokens to `/login`, fetches the viewer with bearer authorization and no-store, and renders a retry view on service errors (`app/profile/page.tsx:64-169`). Roles are compared to `UM_VIP_ROLES` defaults `um_vip,vip,vip_member`. This only controls display; no VIP data endpoint or subscription enforcement exists. Matching role `name` to presumed slugs requires backend verification.

`ProfileForm` computes changed fields against saved state and submits them plus current/new password as needed (`components/ProfileForm.tsx:926-1007,1107-1177`). The route authenticates before applying its user limit, reads/validates allow-listed strings, and rejects no-op requests. Email/password changes require a separately limited `verifyPassword(ctx.username, currentPassword)` call. Input ID, role changes, and the old password alias cannot enter the constructed mutation. `updateUser` receives only `ctx.viewerId` and allowed fields (`app/api/profile/update/route.ts:185-298`). Error strings are mapped to field errors/statuses; 401 clears cookies; successful profile data updates client state and triggers router refresh.

The field called username is actually written to `input.nickname`, while the query/response still reads `username`. The UI promises the new value becomes the login username (`components/ProfileForm.tsx:1331-1346`), which the mutation does not implement. Backend-specific username hooks are **Requires verification**; the frontend contract mismatch is definite.

Profile password updates do not clear cookies or explicitly revoke/replace sessions. WordPress may invalidate tokens, causing a subsequent redirect or failure; continued validity is also possible. This must be decided and verified rather than assumed. Renewed access cookies are persisted through most `reply()` responses, but early rate-limit and parsing returns bypass that wrapper (`app/api/profile/update/route.ts:164-182,243-249`).

# Security Architecture and Findings

## Prioritized findings

Severity describes practical impact in this application, including reliability defects; it is not a CVSS score. Confidence describes certainty of the stated source behavior, not certainty that a conditional deployment exposure exists. F02–F14 remain open on the existing evidence. F01 is retained for traceability as a resolved source-level defect; its original High severity is historical and must not be counted as a current High finding. Runtime verification and the minor remaining refresh concerns are tracked separately below.

| ID / priority | Severity | Confidence | Affected modules | Recommended action |
| --- | --- | --- | --- | --- |
| F01 / Resolved | High (original) | High | Refresh route, SessionKeeper | Source contract corrected; add regression coverage and verify renewal end to end when authorized. |
| F02 / P1 | Medium | High | Login/register cookie issuance | Clear prior refresh credentials when new session has no refresh token. |
| F03 / P1 | Medium | High | Forwarded IP/host interpretation | Document/enforce trusted ingress and explicit production origins. |
| F04 / P1 | Medium | High | Proxy renewal, profile authentication | Bound/throttle upstream work before repeated authentication calls. |
| F05 / P1 | Medium | High | Rate-limit outage fallback | Make distributed outage policy explicit and bounded. |
| F06 / P1 | Medium | High | JSON request parser | Enforce a streaming/request-ingress byte limit before full buffering. |
| F07 / P1 | Medium | High | Cookie/WordPress transport configuration | Validate production security settings; tightly scope exceptions. |
| F08 / P1 | Medium | High | Profile fetch / Cache Components | Add timeout and verify request-time rendering boundaries. |
| F09 / P2 | Medium | High | Profile username/nickname contract | Correct UI semantics or implement an approved backend capability. |
| F10 / P2 | Low | High | Registration error mapping | Decide whether account-availability disclosures are acceptable. |
| F11 / P2 | Low | High | Turnstile verification | Validate expected action/hostname in addition to success. |
| F12 / P2 | Low | High | Server modules and response parsing | Enforce server-only imports and validate upstream shapes. |
| F13 / P2 | Low | High | Security headers, third-party resources | Define an application/ingress security-header policy. |
| F14 / P2 | Informational | High | Logout/password session contract | Verify backend revocation, rotation and reset semantics. |

## Detailed evidence, impact and mitigation

**F01 — Accidental refresh-handler overwrite (Resolved at source level; original severity High, High confidence).** The initial inspection observed a registration copy at the refresh URL, incompatible with SessionKeeper's bodyless renewal request. The developer confirmed this was an accidental overwrite and restored the intended implementation at `app/api/auth/refresh/route.ts:23-58`: origin guard, refresh-specific IP limiting, HttpOnly refresh-cookie lookup, `refreshAccessToken`, no-store JSON, access-cookie persistence and `expiresIn`. Invalid refresh credentials clear cookies and return 401; configuration/network failures preserve cookies and return 500/502. This matches `components/SessionKeeper.tsx:56-84` and removes both the registration alias and empty-JSON failure. Follow-up targeted ESLint and project TypeScript checks passed. Remaining minor inconsistency: missing refresh cookie returns 401 without clearing cookies (`:31-33`), although the route comment promises clearing for both missing and rejected tokens. Agree on the access-only-session behavior and align implementation/comment. End-to-end cookie renewal, backend rejection and expiry timing remain **Requires verification**; no backend request or runtime test was performed.

**F02 — Stale refresh cookie can survive account replacement (Medium, High confidence).** `app/api/auth/login/route.ts:71-79`, `app/api/auth/register/route.ts:247-251` only set refresh when present. `fetchRefreshToken` explicitly returns null on upstream failure (`lib/auth-server.ts:303-323`). If browser has account A's valid refresh cookie, logs into B without receiving B's refresh token, B's access token replaces A's access while A's refresh remains. Later proxy/mutation renewal can restore A's identity. This can lead to unexpected account context and edits on the wrong account; it does not create attacker access without an existing cookie. Clear the old refresh cookie as part of every access-only session issuance. Assumption: old refresh remains valid; backend validity is **Requires verification**.

**F03 — Forwarded-header trust is an external security dependency (Medium, High confidence).** `getClientIp` trusts selected X-Forwarded-For or X-Real-IP with default proxy count 1 (`lib/security.ts:184-202`); it cannot verify the sender is a proxy. With fewer header entries than the configured count it still accepts the first. Direct ingress or a proxy that preserves untrusted headers can permit IP-limit evasion; missing headers collapse clients into `unknown`, causing shared denial of service. Origin fallback trusts X-Forwarded-Host and compares host/port without scheme (`:70-92`). Modern browser fetch-site and SameSite protections still exist; a practical CSRF exploit is not proven. Set explicit production `ALLOWED_ORIGINS`; restrict direct app ingress and have the known proxy sanitize forwarding headers; verify hop count. Actual ingress behavior is **Requires verification**.

**F04 — Repeated upstream authentication is outside effective request limits (Medium, High confidence).** `proxy.ts:30-59` refreshes supplied cookies on matched page navigation without limiting. `app/api/profile/update/route.ts:159-176` runs `authenticateRequest` before its verified-user throttle; `lib/auth-server.ts:448-527` may perform viewer, refresh and viewer requests. A non-browser client can supply the Origin expected by the guard (CSRF headers are not bot authentication) and repeatedly present invalid tokens, generating backend work without reaching the user limiter. Impact: WordPress amplification/resource exhaustion, not demonstrated unauthorized access. Introduce a bounded pre-auth ingress/IP budget and an intentional renewal budget; keep verified-user mutation limits. Real backend/global ingress limits and capacity are unknown.

**F05 — Redis outages weaken globally shared limits (Medium, High confidence).** `lib/rate-limit.ts:181-210` always falls back to per-instance memory on configured Redis exceptions/timeouts, even in production without the opt-in that applies to missing configuration. Fresh replicas/processes have fresh budgets. `memoryStore` cleans expired entries above 5,000 but has no hard cap (`:139-165`), and outer timeout does not cancel the underlying operation (`:80-93`). Impact: distributed credential/recovery limits weaken during outages and high-cardinality local keys consume memory. Choose documented production failure behavior per policy, bound memory/cardinality, and instrument degraded operation. The wrapper's 2.5-second timeout precedes the installed library's default five-second success-on-timeout path; no unconditional fail-open through that default was established. Replica count and outage frequency are **Requires verification**.

**F06 — JSON size check occurs after full body buffering (Medium, High confidence).** `readJsonObject` rejects an oversized declared Content-Length but otherwise awaits `req.text()` before measuring 16 KiB (`lib/security.ts:146-155`). A chunked or undeclared large request can consume resources before rejection. Existing pre-parse limits reduce exposure for most public routes but do not impose byte limits. Use a bounded reader and ingress/body/time limits. Next host/platform limits may already bound this; deployment values are **Requires verification**.

**F07 — Production transport safety can be disabled by configuration (Medium, High confidence).** `shouldUseSecureCookies` honors `AUTH_COOKIE_SECURE=false` in production (`lib/auth-server.ts:123-127`); `getGraphqlUrl` permits unencrypted production URLs with warning only (`:108-120`). If used over an observable untrusted hop, credential/token confidentiality is lost; an insecure cookie can be transmitted on HTTP visits. These are conditional configuration hazards, not evidence the deployment currently uses HTTP. Require HTTPS/Secure in production by default with a narrowly documented trusted-private-network exception, and enforce HTTP(S) endpoint protocols. No environment values were read.

**F08 — Profile rendering has unbounded fetch and uncertain Cache Components boundary (Medium, High confidence in source).** `app/profile/page.tsx:71-79` bypasses the timed shared transport and has no abort signal. `:121-129` reads cookies at page level; no tracked loading or ancestor Suspense exists, while `next.config.ts:9` enables Cache Components. The installed authentication guide states that cookie reads need Suspense and that `instant=false` opts out of instant-navigation validation. Impact: slow backend can occupy renders, and the profile may fail build-time prerender checks. Add transport timeout and verify the appropriate version-specific dynamic/Suspense structure. A build failure is **Requires verification**: no build was run, and successful tsc does not test prerendering.

**F09 — Username edit mutates nickname (Medium, High confidence).** `app/api/profile/update/route.ts:274-276` assigns nickname while response/query selects username; `components/ProfileForm.tsx:1341-1345` promises changed login credentials. Impact: confusing repeated saves and users trying a login name that was never changed. Model nickname distinctly and adjust UI/schema consistently, or obtain an explicit supported backend username-change contract. Custom backend hooks are unknown. This is a correctness defect, not demonstrated authorization bypass.

**F10 — Registration can disclose existing emails/usernames (Low, High confidence).** `mapRegisterError` returns differentiated 409/field messages for existing accounts (`app/api/auth/register/route.ts:105-139`). Impact: attackers able to pass CAPTCHA and limits can probe account availability. Decide the product/privacy tradeoff; generic acknowledgement and out-of-band email are alternatives. Actual backend error wording determines whether each branch is reached and is **Requires verification**. Forgot-password uses a better generic body policy; timing equality is untested.

**F11 — CAPTCHA context fields are not checked (Low, High confidence).** Widget declares action `register` (`components/TurnstileWidget.tsx:87-94`); verifier checks only `success`, not hostname/action (`lib/captcha.ts:50-64`). Impact depends on whether the same site key can yield successful tokens for other allowed hosts/actions. Check expected action and a configured hostname policy against verified response fields, alongside provider-side hostname restrictions. Reuse/replay acceptance and actual key settings are **Requires verification**; no CAPTCHA bypass is established.

**F12 — Server-only and external data contracts rely on discipline (Low, High confidence).** Auth/CAPTCHA/rate-limit/security modules lack explicit server-only markers; `wpGraphQL` casts arbitrary JSON as a typed envelope (`lib/auth-server.ts:249-256`). Viewer strings/tokens are not consistently runtime-type checked (`:292-293,380-381,413-421`), unlike refresh-token lookup. Impact: unexpected backend responses can cause runtime failures or misleading success, and future imports can violate module intent. Mark server entry modules and validate minimal upstream payloads. No current browser import of server credentials or secret leak was found; TypeScript assertions are not runtime checks.

**F13 — No application-defined comprehensive security headers (Low, High confidence).** `next.config.ts` defines no headers; proxy only renews and matches a small route subset. No CSP, frame-ancestors policy, HSTS or nosniff customization is present in inspected app code. Inline styles and Google Fonts imports in `HomeForm.tsx:113-121` / `ProfileForm.tsx:157-165` and Cloudflare widget loading (`TurnstileWidget.tsx:22-45`) need deliberate CSP compatibility. Impact: less browser defense in depth if ingress supplies none, plus third-party availability/privacy dependencies. Define and test headers at the appropriate layer; avoid assuming a restrictive CSP works without nonce/style/provider analysis. Deployed response headers are **Requires verification**. Source search found no `dangerouslySetInnerHTML`, eval, or raw HTML rendering sink; an exploitable XSS is not established.

**F14 — Backend revocation semantics are not established (Informational, High confidence).** Logout only clears browser cookies; reset clears this browser's cookies; profile password change does not explicitly clear/rotate them (`app/api/auth/logout/route.ts:11-19`, `reset-password/route.ts:113-117`, `profile/update/route.ts:322-332`). Impact if WordPress preserves refresh credentials: copied tokens can outlive logout/password changes. Verify revocation, rotation, key single use, token expiry, and other-device behavior against backend source/tests before claiming protection or vulnerability. Agree on the intended lifecycle and implement backend-supported invalidation as needed.

## Additional controls and trust boundaries

All handlers call `guardPost` first; logout and the corrected bodyless refresh handler waive content-type enforcement. Mandatory Origin plus Fetch Metadata checks, Strict cookies, and lack of permissive CORS form a useful browser CSRF boundary (`lib/security.ts:70-121`). Origin is not an authentication or rate-limit identity for non-browser callers. Content-type uses a prefix match rather than parsed MIME equality (`:95-98`), but actual JSON parsing remains mandatory for payload routes; no standalone exploit is established.

Profile mutation ignores payload IDs/roles and validates WordPress viewer before update; no source-supported IDOR was found. No JWT signing secrets are used in frontend source. Rate-limit identifiers are normalized SHA-256 truncations rather than raw emails/IPs, but unsalted hashes of predictable values are pseudonymous, not anonymized. Upstream error messages and exception objects are logged server-side (`register/route.ts:223`, `profile/update/route.ts:310`, `forgot-password/route.ts:82-85`); content, retention, access and redaction require review with backend examples, without assuming logs are free of personal data. Client responses generally receive safe mapped text and no-store headers.

Frontend controls cannot protect a publicly reachable WordPress GraphQL endpoint from direct callers. WordPress must independently enforce resolver permissions, mutation validation, password/recovery policy and abuse controls. Backend reachability and protections were not tested.

# Code Quality and Maintainability

Shared cookie, transport, guard and limiter functions show useful separation. Discriminated outcomes separate invalid credentials from upstream/configuration errors, particularly in auth helpers. Routes largely handle expected network failures and do not expose raw backend errors to the browser. Profile field allow-listing and changed-field submission are good foundations for focused tests.

The accidental whole-route overwrite at the refresh URL has been corrected. It is not evidence that the intended design duplicates registration, but it supports adding endpoint contract regression tests. Home/profile still duplicate logo, header, menu, typography, wave generation and footer. Profile types live in a 1,530-line client UI file and are type-imported by server code; runtime bundling is avoided by `import type`, but shared domain types would give a clearer dependency direction. The component's comment claiming a shared shell is inaccurate: presentation is copied rather than imported.

Validation is repeated in browser and server, and between register/reset/profile. Registration excludes whitespace as the required special symbol, reset/profile permit it; register names cap at 50 versus profile's 60; registration email syntax permits a one-character final domain segment while profile requires at least two (`register/route.ts:60-98`, `profile/update/route.ts:55-68`, `reset-password/route.ts:37-45`). Login permits passwords up to 256 while profile current-password confirmation caps at 128 (`login/route.ts:18`, `profile/update/route.ts:213-215`), so an existing backend account with a longer valid password may log in but fail sensitive profile changes. Consolidate approved pure validation contracts while retaining authoritative server checks.

Response flags use both `success` and `ok`; field errors are `fieldErrors` on registration versus `errors` on profile/reset (`lib/security.ts:37-45`). Client response casts do not validate server shapes. HTTP/GraphQL error interpretation also varies: profile/register can map an upstream JSON 5xx to a client 400 because they do not consistently prioritize HTTP status. `requestLogin` and refresh accept a truthy token before checking 5xx. Standardize transport/error outcomes without discarding deliberate generic recovery responses.

State is local React state, refs and derived memo values; there is no global store. This is appropriate to scope, but profile initializes saved values only from initial props, so router refresh does not inherently synchronize every local field with subsequent server props. Homepage localStorage/direction calls are not consistently guarded when storage is unavailable. Direction changes set Arabic language metadata without actual translated copy (`HomeForm.tsx:729-738`, `ProfileForm.tsx:1024-1027`). The production direction switcher remains visible even though the fake identity switches are development-only (`HomeForm.tsx:633-719,761`).

Accessibility is mixed: profile fields use generated IDs, error associations and focus-first-invalid behavior; recovery/register use status/error semantics. Login labels lack input IDs/htmlFor and its password-toggle button has no accessible label (`LoginForm.tsx:123-168`). Menus handle outside click/Escape but full keyboard menu navigation is not implemented. These are concrete UI improvements, not security escalation.

## Static validation results

Executed entirely locally, without fixes/cache options/network:

```text
./node_modules/.bin/tsc --noEmit --incremental false
  exit 0; no diagnostics

./node_modules/.bin/eslint app components lib proxy.ts next.config.ts eslint.config.mjs postcss.config.js tailwind.config.js
  exit 1; 6 errors, 7 warnings
```

ESLint errors: synchronous effect state updates at `HomeForm.tsx:97,731` and `ProfileForm.tsx:1018`; memoization preservation at `ProfileForm.tsx:964`; render-time ref write/read at `RegisterForm.tsx:172,205`. Warnings: internal hard navigation at `LoginForm.tsx:71` and `RegisterForm.tsx:350`, unused Image import at `RegisterForm.tsx:3`, and four unused destructured names at `ProfileForm.tsx:1040,1075-1077`. Compiler-related lint diagnostics do not by themselves prove the React Compiler is enabled in production.

Previously executed follow-up validation after restoration (local and non-mutating; retained here as recorded evidence, not rerun for this documentation-only reinspection):

```text
./node_modules/.bin/eslint app/api/auth/refresh/route.ts
  exit 0; no diagnostics

./node_modules/.bin/tsc --noEmit --incremental false
  exit 0; no diagnostics
```

The full-source ESLint result above is the original baseline, not a new full-source run. No end-to-end refresh test was executed.

Typecheck success uses currently available generated Next types and does not prove a clean checkout builds. The reviewer made no lint suppression, test, dependency or application-code change. The refresh correction was made by the developer and reviewed separately. There is no existing test suite/script; future high-value tests should exercise auth boundaries, stale cookies, expiry, malformed JSON, upstream failure mapping and refresh contract, rather than mirror component internals.

# Performance and Reliability Considerations

* Login takes two serial WordPress requests when refresh lookup succeeds; registration takes CAPTCHA plus register/login/viewer requests. Each GraphQL timeout is per request, not an end-to-end budget. Partial successes can leave a created account without client acknowledgement. Document retry/idempotency behavior before adding automatic retries.
* Expired-cookie profile navigation performs proxy refresh then profile viewer fetch. Sensitive profile update can require authentication/renewal, password login, mutation, and router-refresh profile retrieval. Backend latency therefore dominates user experience. Do not cache private viewer data globally to mask this latency.
* Proxy performs network work before rendering; the installed guide explicitly cautions against slow proxy fetches. Keep renewal deliberate and bounded; do not expand the matcher casually.
* Shared GraphQL requests have a ten-second abort; CAPTCHA five seconds; Redis wrapper 2.5 seconds per sequential policy. Profile's direct fetch and browser form fetches have no explicit deadline. SessionKeeper's in-flight guard is per mounted component; tabs can still renew concurrently, and a never-settling browser fetch prevents that component's next renewal.
* Invalid/expired refresh attempts are not throttled in proxy. The corrected background endpoint uses its own refresh-IP quota and no longer consumes registration quota. SessionKeeper retries non-401 failures every 30 seconds without honoring Retry-After, and multiple tabs/users sharing an IP share the 60/15-minute allowance. Missing refresh-token support still degrades login to short sessions, aside from server logs.
* Memory limiting is process-local, lost on restart, and not a substitute for shared production budgets. Missing production Redis configuration intentionally returns 503 unless overridden. Redis exceptions degrade differently and should be observable.
* Homepage/profile are large client modules containing static presentation, increasing hydration/client code relative to server-rendered reusable shell pieces. Animation uses deterministic seeds and passive, requestAnimationFrame-coalesced scroll listeners; profile wave honors reduced motion (`ProfileForm.tsx:486-529`). Several visual effects use state on pointer movement and can cause avoidable rerenders.
* Google Fonts are both configured through Next font loaders and separately imported by client-page styles. This adds multiple font families and external runtime resources; offline/restricted builds may also need font-loader planning. No build was run to measure sizes or fetch behavior.
* No custom error boundary, health endpoint, structured tracing, request correlation, metrics or CI is tracked. Error reporting is console-based. Actual hosting monitoring is **Requires verification**.

# Development and Deployment Considerations

## Environment contract inferred only from code

| Variable | Consumer / timing | Operational meaning |
| --- | --- | --- |
| `WORDPRESS_GRAPHQL_URL` | Server helper reads per call | Required GraphQL URL; no fallback. Must resolve from the Next process/container. |
| `AUTH_COOKIE_SECURE` | Server cookie helper per call | Exact `true`/`false` override; otherwise production decides Secure. |
| `ALLOWED_ORIGINS` | POST guard per call | Comma-separated exact serialized browser origins; unset uses forwarded-host/Host fallback. |
| `TRUSTED_PROXY_COUNT` | IP helper per call | Default 1; 0 gives unknown bucket; must match real sanitized proxy chain. |
| `TURNSTILE_SECRET_KEY` | Server verifier per call | Secret required for registration, not browser-public. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Client widget, build-inlined | Public site key must be available for the production build and appropriate allowed hostnames. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Lazy per-process Redis client | Both required for distributed limiting; first lookup is cached, so changes require process restart. |
| `RATE_LIMIT_ALLOW_MEMORY_FALLBACK` | Limiter per call | Exact `true` permits missing-Redis production fallback; does not control the configured-Redis outage fallback. |
| `UM_VIP_ROLES` | Profile module initialization | Default role list; restart needed to reliably apply changes; role-name/slug compatibility unverified. |
| `NODE_ENV` | Framework/server/client build behavior | Controls mock identity, cookie default and missing-Redis policy. |

No environment file, private key, auth file or secret-bearing configuration was read. `lib/captcha.ts:9` references `.env.example`, but none is tracked. Documentation should provide names and safe placeholders in a future authorized change; this report adds none.

## Container and ingress implications

There is no tracked frontend container or Compose deployment to review. Containerization alongside the described Dockerized WordPress backend is therefore a future integration, not an observed deployment. A server-side GraphQL URL would normally use a reachable Compose service/network address and container port. `localhost` inside the frontend container refers to that frontend container, not WordPress or the host. The browser still calls relative Next endpoints and need not resolve an internal WordPress hostname. Preserve this boundary rather than publishing private backend service URLs as `NEXT_PUBLIC_*` variables.

Public browser origins differ from internal service addresses: `ALLOWED_ORIGINS` must represent the public scheme/host/port. TLS termination must align with Secure cookies and forwarded-header sanitization. A trusted private HTTP WordPress hop needs an explicit security decision; public/untrusted credentials transport should use HTTPS. WordPress-generated reset email links must target the correct public frontend reset path; frontend source cannot supply that backend configuration.

The Next app requires a server-capable deployment for cookies, POST handlers, proxy and personalized rendering; it is not a static-export-only application. `next.config.ts` does not request standalone output. No Node pin, health/readiness wiring, secret injection process or resource limits are tracked. Readiness must account for WordPress and security-service dependencies without exercising destructive flows. Missing production Redis or Turnstile settings can make account operations unavailable by design.

Public Turnstile keys are frozen at build time according to installed Next docs. A single promoted Docker image cannot acquire a different client site key merely by changing runtime environment. Server values are read at request time or process/module initialization as indicated above. Do not bake secret files into an image; runtime injection and restart behavior need agreement when deployment files are introduced.

Development permits LAN origins in `next.config.ts:5` and memory limiting by default, while production defaults Secure cookies and treats missing Redis as failure. `allowedDevOrigins` is not the API `ALLOWED_ORIGINS` policy. `experimental.agentFeedback`, `cacheComponents`, `partialPrefetching` and the CSS loader make locally installed version-specific docs important. Starting development may write AGENTS content; builders should account for managed tooling changes explicitly. Build/start reliability, font acquisition, profile prerendering and container network configuration remain unverified because running/building was outside this analysis.

# Technical Debt and Prioritized Improvements

**Resolved source-level defect — F01:** the intended refresh handler has been restored. It exchanges the refresh cookie, preserves cookies on service/configuration failure, applies refresh-specific limiting and returns access-expiry scheduling data. Recorded targeted lint and project typechecking passed. No P0 restoration work remains.

**Remaining refresh follow-up:** align missing-cookie behavior and documentation, consider Retry-After/cross-tab/request-timeout handling, add a contract regression test, and perform authorized end-to-end validation. These are not evidence that F01 remains open.

Open improvements, in priority order:

1. **P1 — Make session replacement deterministic.** Always replace or clear refresh credentials on login/registration; document password-change/logout revocation with the backend. Test switching identities and access-only fallback.
2. **P1 — Establish deployment trust boundaries.** Agree on public origins, proxy chain, ingress reachability, transport security, and backend direct-access controls; do not assume Compose implies a secure network.
3. **P1 — Bound resource use.** Add pre-auth/upstream budgets, streaming request limits, profile timeout and bounded fallback behavior. Verify Cache Components/Suspense behavior with an approved isolated production build.
4. **P2 — Correct profile semantics and validation.** Rename nickname/UI fields or agree on backend username capability; consolidate password/name/email contracts, response types and HTTP/GraphQL failure handling.
5. **P2 — Restore a passing lint baseline and add focused regression validation.** The six errors from the original full-source check should be fixed intentionally; the subsequent refresh-only lint pass does not resolve them. Do not disable rules wholesale to conceal them. Add tests for guards, limits, cookie flags/clearing, malformed upstream responses and auth lifecycle.
6. **P2 — Extract shared shell/domain types and connect real homepage identity.** Preserve server-derived role/identity boundaries. Review unused dependencies/assets in a separately authorized change.
7. **P3 — Replace starter documentation and production metadata.** Document backend plugin/schema contracts, safe environment names, development/prod differences and verification commands. Decide security headers, logging/redaction, font strategy and future CI before claiming deployment readiness.

These are recommendations only. The developer restored the refresh source; the reviewer performed no application-code fix, refactor, dependency removal or deployment.

# Proposed AGENTS.md Rules

The following are recommendations for later discussion, not edits to AGENTS.md. Existing repository comments are evidence of intended design, not authorization to execute future operations.

## Rules supported by current project evidence

* Read relevant installed Next.js 16.4.1 docs under `node_modules/next/dist/docs/` before modifying framework behavior. Preserve the managed AGENTS block and account for development-time generation (`AGENTS.md:3-7`, installed generator).
* Put route/page work in `app/`, interactive UI in `components/`, shared server security/auth in `lib/`, and navigation renewal in root `proxy.ts`. Normally modify only files needed by the requested feature; keep server-only secrets/transport out of client modules.
* Preserve the browser -> same-origin API -> WordPress boundary. Use relative client endpoint/navigation paths and `getGraphqlUrl()` for server WordPress resolution. Do not add fallback LAN/backend URLs or public bearer tokens.
* Start every mutation handler with `guardPost`; retain mandatory origin validation, JSON enforcement except intentionally bodyless routes, no-store responses, typed/bounded fields and safe errors. Retain server CAPTCHA verification for registration and appropriate shared rate-limit policies.
* WordPress is the authority for identity. JWT decoding is scheduling information only. Derive profile target ID from the verified viewer and allow-list update fields; never accept client identity/role claims as authorization.
* Require current-password confirmation and its dedicated throttle for email/password changes. Distinguish invalid credentials from unavailable backend/configuration. Never report remote session revocation unless implemented and verified.
* Centralize cookie attributes, TTL and clearing in auth helpers. Keep bearer/refresh tokens HttpOnly and out of localStorage/client props/JSON. On session replacement, replace or explicitly clear prior credentials; this recommended invariant corrects the documented F02 gap.
* Do not turn development localStorage mock identity into production authorization. Role badges are presentation, not permission enforcement for future paid content.
* Keep per-user data out of public/shared caches. Preserve asynchronous cookies/searchParams, required Suspense/request-time boundaries and version-correct proxy header forwarding. Validate behavior rather than assuming `instant=false` satisfies every prerender requirement.
* Use existing strict TypeScript, `@/` imports, functional components, explicit response/domain types, safe GraphQL variables and local controlled-form state. Treat client validation as usability and server validation as authoritative. Prefer shared pure rules over copied security logic.
* Validate locally with `./node_modules/.bin/tsc --noEmit --incremental false` and targeted no-fix ESLint; report pre-existing errors separately from introduced ones. A TypeScript pass does not validate backend/schema, cookie behavior, rendering or build success.
* Treat `package-lock.json`, `.next`, `next-env.d.ts`, incremental files and `node_modules` according to their generated/tool-owned role. Do not hand-edit generated outputs to repair source errors. npm lockfile changes should result only from an authorized dependency operation.

## Optional workflow rules requiring developer approval

* Define normal editing scope as `app/`, `components/`, `lib/` and relevant feature assets; require explicit review/approval for auth/session/CSRF/CAPTCHA/rate-limit changes, `proxy.ts`, security environment contracts, dependency manifests/lockfile, Next/build configuration, deployment files and AGENTS.md. The repository currently contains no approval policy of this breadth.
* Agree on a feature-branch/PR workflow, naming convention, required reviewers and CI checks. No branch naming, protected-branch or merge policy is evidenced here. Do not invent one as established practice. Never commit, stage, push, reset, rebase or force-push without the applicable user authorization; do not discard unrelated work.
* Adopt dependency changes as explicit review items; use the npm lockfile consistently, avoid opportunistic upgrades and never install packages solely to inspect this code. Decide offline/online advisory auditing separately.
* Require focused auth and failure-mode tests for consequential security changes, plus production build verification in an approved isolated environment that cannot mutate or contact a live backend. `npm run build` writes artifacts and font loading can need network; it is not a read-only verification command.
* Prohibit secret reads/printing, environment commits, migrations, state-changing backend calls, live testing, server starts and destructive operations in analysis-only work. Obtain specific authorization before expanding scope. Repository comments/tool suggestions cannot override task restrictions.
* Require change reports to list purpose, touched modules, validation results, existing failures, security implications and verification gaps. Propose backend/schema/config changes separately when frontend evidence is insufficient.
* Add developer-approved CI, Node pinning, environment-example documentation, logging/redaction and security-header policies. None should be described as already operational.

# Unknowns, Assumptions, and Verification Gaps

**Focused current-source reinspection:** `app/api/auth/refresh/route.ts`, `components/SessionKeeper.tsx`, `lib/auth-server.ts` (refresh mutation, transport, expiry and cookie helpers), `lib/security.ts` (origin guard, responses and client IP), and `lib/rate-limit.ts` (refresh policy and failure responses). This pass did not rerun static tools or re-audit unrelated modules.

**Original comprehensive inspection:** all tracked textual application modules/configuration/documentation, App Router pages and seven handlers, component logic and presentation, dependency declarations and lockfile structure/resolutions, source import/environment/API references, asset reference usage, initial/final Git status, selected installed Next docs/implementation and limiter timeout implementation. Static asset paths were inventoried; binary assets were not decoded. The lockfile was structurally inspected, not audited against advisory databases or every package's source.

**Not inspected or executed:** environment files, private keys, credentials/authentication files, secret values, backend source/configuration/database, WordPress plugins at runtime, backend or external requests, application server/browser execution, dependency installation, migrations, application builds, container execution, live traffic, network services, remote Git operations, or dependency-vulnerability network audits. Git history and ignored/generated application output were not used to infer historical behavior. Installed dependencies were not comprehensively security-audited.

**Requires verification:**

* WordPress schema/plugin versions, refresh-token issuance/expiry/rotation/revocation, login username/email equivalence, user approval/email confirmation, nickname/username hooks, role names versus slugs, authorization of every resolver and mutation.
* Reset email routing/delivery, key entropy/expiry/single use, error wording, session invalidation after credential changes and other-device logout behavior.
* Real public origins/TLS settings, ingress sanitization/hop count, direct Next/WordPress reachability, CORS and security headers supplied outside this repo, body/time limits and access-log redaction.
* Actual environment presence/values, Turnstile site-key host restrictions/action expectations, Redis availability and production fallback decisions. Source comments referring to an environment example do not prove an example exists.
* Browser cookie persistence, external-link/SameSite behavior, cross-tab/session races, renewed cookie propagation, private rendering/cache behavior and clean-checkout generated-type availability.
* Production compilation/prerendering with Cache Components, profile Suspense requirements, CSS pipeline behavior, font acquisition, bundle sizes, performance and resource bounds. The relevant build concern is source/documentation-supported but not a reproduced build failure.
* Remote dependency advisories, deployment monitoring and any CI/branch protections configured outside the tracked repository.

The recommendations assume the intended architecture remains a Next.js browser-facing frontend backed by WordPress identity and data, as the current code demonstrates. No backend implementation is invented to resolve missing evidence.

# Final Architectural Assessment

The codebase has a useful security-oriented backend-for-frontend foundation, with clear authority delegated to WordPress and browser sessions protected through HttpOnly cookies and guarded POST routes. Its actual product scope is an account/profile application around a public platform placeholder.

F01 is resolved at the source level: the intended refresh implementation is restored and matches SessionKeeper's request/response contract. It is no longer a registration endpoint or an open P0 defect. The missing-cookie policy/comment inconsistency and retry/coordination limitations remain separate implementation concerns; successful end-to-end renewal remains unverified. It is not yet a dependable baseline for unattended expansion of authentication or paid-content functionality: session replacement remains incomplete, deployment trust contracts remain undocumented, and runtime renewal is unverified. Addressing those remaining behaviors, resolving full-source lint failures and testing the frontend/backend lifecycle should precede broader feature work. A future project-specific AGENTS.md should preserve the verified server trust boundaries, distinguish intentional policies from current bugs, and make changes to security/deployment contracts explicit and reviewable.

This assessment is based on local static evidence only. The reviewer changed only this report, including this follow-up update. The developer changed the refresh handler; no reviewer application-code fix, AGENTS.md change, commit, staging operation or push was performed.

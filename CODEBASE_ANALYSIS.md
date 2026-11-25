# Executive Summary

Updated on 2026-11-18 against the `agent/development` working tree, including changes in review. The original 2026-11-10 audit remains the basis for unchanged security findings. The DEVE Initiative is a Next.js frontend and backend-for-frontend (BFF) with registration, login, logout, session renewal, password recovery, profile editing, and a public homepage with a session-aware header. WordPress/WPGraphQL supplies identity and roles. The homepage body is still a platform placeholder. Article search, subscriptions, and VIP content authorization remain future work.

Home and Profile share a verified viewer lookup and header presentation. Home presents Guest, authenticated Free/VIP, loading, and unavailable states. It no longer derives identity from a development toggle, localStorage, or a production Guest fallback. The Home shell remains eligible for partial prerendering while session lookup waits for a real request under Suspense. A request boundary in the shared lookup addresses the authenticated `Date.now()` prerender warning observed on both routes.

Existing security controls include HttpOnly cookies, guarded POST routes, bounded validation, backend-derived mutation identity, current-password confirmation, Turnstile, and rate limiting. The restored HTTP refresh handler remains in place. The profile viewer now uses the timed shared GraphQL transport. Open concerns include old refresh credentials surviving account replacement, ingress-dependent forwarded-header trust, upstream authentication work outside route quotas, and degraded rate limits during Redis outages.

The validation section distinguishes current static and mocked results from earlier framework-level reproduction and unsuccessful build attempts. Live WordPress session behavior, browser navigation, and generated production prerender output still require verification.

# Repository Structure and Module Inventory

The inventory describes current source, including the new session, header, and test files that were untracked at the start of this refresh. `design_an.md` is a separate design audit. The working tree also includes a development origin addition in `next.config.ts`. The base commit at inspection was `312bf42`.

| File or group | Purpose and classification |
| --- | --- |
| `app/layout.tsx:1-29` | Root Server Component; global CSS, Geist/Geist Mono via `next/font/google`, document language, generic starter metadata. Does not provide a shared authenticated header. |
| `app/page.tsx` | Public homepage metadata and prerenderable shell. Async `AccountHeader` resolves the request-specific session inside Suspense. |
| `app/login/page.tsx:15-43` | Server `LoginGate`, request-time session lookup under Suspense, signed-in card or login form. |
| `app/register/page.tsx:16-42` | Server `RegisterGate`, analogous session lookup and shared registration background. |
| `app/profile/page.tsx` | Protected request-time page (`instant = false`), shared account lookup, Guest redirect, unavailable retry view, and authenticated ProfileForm/SessionKeeper. |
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
| `lib/session.ts:29-50` | Separate username-only lookup for login/register gates, using `connection()`, asynchronous cookies, and authenticated WordPress viewer. |
| `lib/account-session.ts` | Server-only Home/Profile lookup that awaits `connection()`, validates viewer data, and derives display membership through WordPress roles. |
| `lib/account-presentation.ts` | Shared presentation types and name formatting. |
| `lib/security.ts:19-203` | No-store JSON responses, dual response flags, origin/content-type guard, JSON parsing, proxy-derived client IP. |
| `lib/rate-limit.ts:27-254` | Named policies, hashed identifiers, Upstash sliding windows, per-process memory fallback, 429/503 responses. |
| `lib/captcha.ts:20-69` | Fail-closed server Turnstile verification. |
| `proxy.ts` | Navigation-time access-token renewal for `/`, `/profile/:path*`, `/login`, and `/register`. WordPress verifies identity. |
| `components/HomeForm.tsx` | Home client shell, header slot, public placeholder, decorative wave/footer, and persisted LTR/RTL controls. |
| `components/SiteHeader.tsx` | Shared logo, navigation, loading/unavailable/Guest presentation, and authenticated menu with VIP styling. |
| `components/HomeHeader.tsx` | Home-specific logout, retry, and renewal UI state. |
| `components/ProfileForm.tsx` | Profile form, validation, save/logout coordination, and shared header fed from saved user state. |
| `components/LoginForm.tsx` (221 lines) | Controlled credential fields, remember flag, POST login, hard navigation to profile. |
| `components/RegisterForm.tsx` (651 lines) | Controlled registration fields, password checklist, CAPTCHA state/reset, field errors and post-registration navigation. |
| `components/ForgotPasswordForm.tsx` (195 lines) | Identifier form and generic email-sent state. |
| `components/ResetPasswordForm.tsx` (274 lines) | Password confirmation/checklist and form/invalid-link/done states. |
| `components/SessionKeeper.tsx` | Authenticated Home/Profile tab renewal, access-only expiration, visibility checks, retry scheduling, and public/protected expiration handling. |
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
| `AGENTS.md` | Next.js-managed docs-first block and project engineering, security, Git, and validation guidance. |
| `tests/account-header.test.mjs` | Node test suite using mocked framework/browser and WordPress inputs plus static React rendering. |
| `app/favicon.ico` | Framework-served binary favicon. |
| `public/devein.png` | Static brand image; no source reference found. Binary content not interpreted. |
| `public/file.svg`, `public/globe.svg`, `public/next.svg`, `public/vercel.svg`, `public/window.svg` | Unreferenced starter assets by source-reference search; retained files, not proven safe to delete. |

The application source has no CI workflows, Dockerfiles, Compose files, application database adapters, GraphQL-generated types, custom route loading/error files, `/about` page, or separate middleware file. Generated `.next` files and installed dependencies are not application source; selected installed framework/library documentation and implementation were read only to interpret version-specific behavior. Comments about earlier security phases and planned `lib/wp.ts` are historical/planning context, not evidence that those earlier implementations or future modules exist.

# Technology Stack and Dependencies

`package.json:11-34` declares Next.js **16.4.1**, React/React DOM **19.3.0**, TypeScript `^5`, ESLint `^9`, Tailwind `^4.3.3`, Lucide React, and Upstash Redis/rate-limit clients. Lockfile resolutions inspected include TypeScript **5.9.3**, ESLint **9.39.5**, Tailwind **4.3.3**, `@upstash/ratelimit` **2.2.0**, and `@upstash/redis` **1.41.0** (`package-lock.json:2351,2363,3387,5371,5842,5851,6501,6716`). These describe lockfile state, not a claim that dependency advisories were checked.

Apollo Client, `graphql`, `js-cookie`, and `@types/js-cookie` are declared but no corresponding application imports were found. GraphQL requests use native `fetch`; browser cookies are not managed with js-cookie. Removal should follow a deliberate dependency review. PostCSS and the Turbopack-specific Tailwind loader are both configured; redundant processing or legacy Tailwind configuration is **Requires verification** through a successful build.

Scripts are `dev`, `build`, `start`, and `lint` (`package.json:5-9`); run the test file and TypeScript directly because there are no dedicated npm scripts for those checks. TypeScript enables `strict`, `noEmit`, `allowJs`, `skipLibCheck`, bundler module resolution, `@/*` aliases, and incremental checking. Its includes reference ignored `.next` route types. No Node version pin is tracked; `@types/node` major 20 is a type dependency, not a runtime declaration.

Relevant installed Next.js guides were consulted under `node_modules/next/dist/docs/`: `01-app/01-getting-started/16-proxy.md`, `15-route-handlers.md`, `01-app/03-api-reference/03-file-conventions/proxy.md`, `01-app/02-guides/authentication-with-cache-components.md`, and `environment-variables.md`. They confirm the Proxy naming/Node runtime, request-header forwarding, uncached mutation routes, request-time session considerations, and public environment-variable build-time inlining. The follow-up also consulted the installed caching, streaming, instant-navigation and `connection()` guides, plus the framework runtime implementations of cookies, connection and clock tracking. The installed `generate-agent-files.js` confirms that development can write managed AGENTS blocks.

# System Architecture

```text
Browser
  | GET page/navigation (cookies)
  v
Next.js Proxy [/, /profile/*, /login, /register]
  | optional refreshJwtAuthToken -> WordPress
  v
Server pages -> verified WordPress viewer -> minimal Header or Profile props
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

The server boundaries are App Router pages, route handlers, Proxy, and `lib` helpers. Interactive components use `"use client"`. Passwords exist transiently in browser form state and go to same-origin handlers. Home receives a formatted display name, membership and renewal scheduling metadata. Profile additionally receives its editable fields. The server-only account lookup reads the cookies and roles. The client receives neither JWTs nor raw WordPress role lists. The username-only login/register lookup and the verified mutation identity helper remain separate.

## Shared Header and partial prerendering

* `app/page.tsx` supplies a Header slot to `HomeForm`. Its async `AccountHeader` is the child of Suspense. The fallback renders the same `SiteHeader` branding, layout, and logo link with a neutral account placeholder. When the session resolves, `HomeHeader` renders the appropriate state through `SiteHeader`. The full header lies inside the boundary while the fallback provides its static appearance. The public body, footer, and deterministic decorative wave are outside the session boundary.
* `getAccountSession()` awaits `connection()` before `cookies()` and JWT expiry checks. The installed Next.js runtime can resolve cookies during runtime prerendering or staged validation, before synchronous clock access is allowed. A readable access-token expiry plus a refresh cookie used to reach `Date.now()` through `isJwtExpired()` in that stage. Guest returned before the clock read. `connection()` suspends prerendering for that subtree and defers lookup until the dynamic request stage. The same fix covers Profile, which retains `instant = false` and its request-time rendering.
* The shared lookup uses the `no-store`, ten-second `wpGraphQL` transport. It distinguishes confirmed Guest, verified authenticated, and unavailable responses. HTTP 401/403 or a clean `viewer: null` means Guest. A refresh cookie left after unsuccessful renewal with missing or expired access, unexpected GraphQL errors, malformed viewer fields or roles, and upstream/config failures yield unavailable. Home stays public and offers Retry. Profile sends Guest to Login and shows a retry view on unavailable.
* `getHeaderUser()` formats full name with a username or `Member` fallback. `UM_VIP_ROLES` matches normalized WordPress role names. Administrator and Editor fall into Free unless they also match a configured VIP role. The badge is presentation. `SiteHeader` owns menu UI and logo routing, with Home linking to the `/about` placeholder and Profile linking to Home. `HomeHeader` owns Home actions, while `ProfileForm` owns its mutation state and updates the header from the saved profile. Each page resolves its own session and keeps it out of shared caches.

The Home direction switcher still persists `deveDir` and Profile reads it. The former simulated auth toggle, localStorage JWTs, and production Guest override were removed. The wave and footer remain page-local.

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
| Home/Profile session lookup | `viewer { firstName lastName email username roles { nodes { name } } }` | Validates response fields, derives membership, and exposes only the relevant display or profile props. |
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

* **Navigation:** `proxy()` checks refresh presence and decoded access expiry with a 15-second skew. It calls `refreshAccessToken`, updates the current request cookie headers and response cookie on success, deletes both on invalid refresh, and preserves them on config/network error (`proxy.ts:30-59`). Installed `NextResponse` implementation forwards `init.request.headers`; this supports the intended current-request visibility. The mocked test exercises request-cookie forwarding with `NextRequest` and `NextResponse`. Browser cookie persistence and actual navigation remain unverified.
* **Profile mutation:** `authenticateRequest` validates the current access token through WordPress; if absent/expired/rejected it performs one refresh exchange and another verified viewer lookup (`lib/auth-server.ts:448-527`). It returns `renewedToken` for persistence. Upstream/config failures generally preserve cookies; invalid refresh ends them.
* **Open tab:** Authenticated Home and Profile mount `SessionKeeper`. Refreshable sessions schedule renewal 60 seconds early (minimum five seconds), recheck when an overdue tab becomes visible, and retry non-401 failures after 30 seconds. Access-only sessions skip the POST and expire at the scheduled expiry, with a fallback when the JWT expiry cannot be decoded. Home reloads `/` on expiration and Profile navigates to `/login`. Home shows unavailable after renewal failure and refreshes the server viewer after recovery. Cleanup aborts the component's in-flight fetch. The endpoint uses `refresh:ip` limiting (60/15 minutes), exchanges the HttpOnly refresh cookie, and returns an access cookie and `expiresIn` without rotating the refresh cookie. Actual WordPress/browser renewal is **Requires verification**.

### Restored HTTP refresh contract: verified source behavior

The handler order is origin guard -> refresh-IP limit -> cookie lookup -> WordPress exchange -> response. The client sends a Content-Type header but no body; disabling JSON enforcement is compatible with this request, and no body parser is called. Origin and Fetch Metadata checks still apply (`lib/security.ts:70-121`).

| Condition | Handler response / cookie effect | SessionKeeper behavior |
| --- | --- | --- |
| Origin guard rejects | 403, no cookie mutation | Retry after 30 seconds. |
| Refresh-IP limit exceeded / limiter unavailable | 429 / 503 with Retry-After, no cookie mutation | Retry after 30 seconds; Retry-After is not read. |
| Refresh cookie missing | 401, no cookie clearing (`refresh/route.ts:31-33`) | Home reloads `/` and Profile navigates to `/login` on a 401. Known access-only sessions skip the POST. |
| Helper returns invalid | 401, both cookies cleared (`:38-43`) | Home reloads `/` and Profile navigates to `/login`. |
| Helper returns config / unreachable | 500 / 502, cookies preserved (`:45-49`) | Retry after 30 seconds. |
| Helper returns new access token | 200 with `ok`, `success`, `expiresIn`; access cookie replaced (`:52-58`) | Schedule from expiresIn, 60 seconds early with a five-second minimum. |

`refreshAccessToken` resolves the configured endpoint and sends `refreshJwtAuthToken` with the refresh token as a GraphQL variable through the ten-second, no-store transport (`lib/auth-server.ts:62-70,232-257,362-387`). It returns config on missing/invalid endpoint, unreachable on fetch exceptions or a missing JSON/5xx response without a token, and invalid when no token is returned in other responses. It accepts a truthy returned token before checking HTTP status; this existing upstream-shape concern remains covered by F12. `getAccessTtlSeconds` supplies both the access-cookie Max-Age and response expiry, using decoded exp minus five seconds, minimum one second, or a 300-second fallback (`:164-188`). Successful HTTP renewal leaves the refresh cookie and its persistence unchanged. All handler responses use no-store JSON, including the limiter responses (`lib/security.ts:26-45`, `lib/rate-limit.ts:230-254`). These are source observations. The current test suite covers Proxy and SessionKeeper outcomes with mocks. It does not execute this HTTP handler end to end.

**Remaining implementation concerns:** the missing-refresh-cookie branch does not implement its comment's cookie-clearing promise; SessionKeeper aborts on cleanup but does not honor Retry-After, coordinate tabs, or impose a browser fetch deadline. The IP budget and its proxy-header dependency remain deployment-sensitive. These concerns are separate from the resolved accidental overwrite and do not show that the restored happy-path contract is broken.

**Runtime not verified:** WordPress refresh acceptance/rejection, real Set-Cookie persistence, browser scheduling/visibility transitions, expiry boundaries, concurrent requests and Redis/ingress behavior. The current tests use synthetic requests and mocked upstream responses.

There is no refresh-token rotation or extension in these renewal paths. Whether WordPress rotates, revokes or expires refresh tokens is **Requires verification**. No cross-tab renewal coordination exists. Server gates do not independently refresh. Home/Profile viewer lookup also does not retry on backend rejection of a locally unexpired JWT. Authenticated Home and Profile mount SessionKeeper.

## Logout

`SignedInCard`, `ProfileForm`, and `HomeHeader` call the same bodyless `/api/auth/logout` POST. The origin guard remains mandatory. The handler expires both cookies, revalidates the root layout, and returns no-store JSON. Home checks HTTP success and blocks repeated logout requests while pending. On success it reloads Home. On failure it retains session presentation and shows an error. Home pauses its keeper during logout and aborts the fetch on keeper cleanup. Profile retains its save/logout busy-state coordination and navigates to Login after success. The signed-in card also hard-navigates after success. Logout clears browser cookies locally. WordPress token revocation and race outcomes across concurrent requests or tabs remain unverified.

## Password recovery/reset

`ForgotPasswordForm.handleSubmit` sends an identifier to the guarded handler (`components/ForgotPasswordForm.tsx:37-81`). IP policy is 5/15 minutes and account policy 3/hour. Account-limit exhaustion silently returns the same success body without sending email. Valid-looking identifiers reach `sendPasswordResetEmail`; GraphQL errors are logged but otherwise receive generic success, while HTTP >=500/non-JSON/network failure returns 502 (`app/api/auth/forgot-password/route.ts:41-92`). This reduces body/status account enumeration but does not establish timing resistance or email delivery.

WordPress must construct a link pointing to `/reset-password?key=...&login=...`; no corresponding backend email-link hook is present. `ResetGate` reads those parameters and passes them to `ResetPasswordForm`, which validates password/confirmation and sends the pair and new password to `/api/auth/reset-password`. The handler checks origin/JSON, IP limit, key/login bounds, and server password rules before `resetUserPassword` (`app/api/auth/reset-password/route.ts:48-117`). Invalid-link errors are mapped to generic 400; service failures to 502; success clears this browser's cookies, clears form passwords and shows a sign-in link. Key ownership/expiry/reuse and other-device revocation are backend responsibilities. The route checks mutation payload presence rather than returned `user.id`, so strict success-shape validation could be improved.

The reset page explicitly sets no-referrer metadata and noindex. The reset URL remains in the address/history, and the key is present in client props; hosting/access-log redaction and cache behavior are **Requires verification**. This is sensitive reset data, not proof of a cross-origin leak.

## Protected routes, profile retrieval and updates

`ProfilePage` uses `getAccountSession()`, redirects Guest to `/login`, displays a retry view on unavailable, and passes verified profile fields and membership to `ProfileForm`. The shared lookup now uses the same bounded transport as other WordPress calls. Profile updates its shared header name immediately from the successful save result.

`ProfileForm` computes changed fields against saved state and submits them plus current/new password as needed (`components/ProfileForm.tsx`). The route authenticates before applying its user limit, reads/validates allow-listed strings, and rejects no-op requests. Email/password changes require a separately limited `verifyPassword(ctx.username, currentPassword)` call. Input ID, role changes, and the old password alias cannot enter the constructed mutation. `updateUser` receives only `ctx.viewerId` and allowed fields (`app/api/profile/update/route.ts:185-298`). Error strings are mapped to field errors/statuses; 401 clears cookies; successful profile data updates client state and triggers router refresh.

The field called username is actually written to `input.nickname`, while the query/response still reads `username`. The UI promises the new value becomes the login username (`components/ProfileForm.tsx`), which the mutation does not implement. Backend-specific username hooks are **Requires verification**; the frontend contract mismatch is definite.

Profile password updates do not clear cookies or explicitly revoke/replace sessions. WordPress may invalidate tokens, causing a subsequent redirect or failure; continued validity is also possible. This must be decided and verified rather than assumed. Renewed access cookies are persisted through most `reply()` responses, but early rate-limit and parsing returns bypass that wrapper (`app/api/profile/update/route.ts:164-182,243-249`).

# Security Architecture and Findings

## Prioritized findings

Severity describes practical impact in this application, including reliability defects. Confidence describes certainty of the source behavior. F01 and F08 are resolved in source. Their original severity remains for traceability, and their production and integration verification gaps are listed separately. Other findings remain open.

| ID / priority | Severity | Confidence | Affected modules | Recommended action |
| --- | --- | --- | --- | --- |
| F01 / Resolved | High (original) | High | Refresh route, SessionKeeper | Restored cookie renewal contract. Mocked renewal coverage passes. Verify the HTTP endpoint and WordPress renewal end to end. |
| F02 / P1 | Medium | High | Login/register cookie issuance | Clear prior refresh credentials when new session has no refresh token. |
| F03 / P1 | Medium | High | Forwarded IP/host interpretation | Document/enforce trusted ingress and explicit production origins. |
| F04 / P1 | Medium | High | Proxy renewal, Home/Profile viewer, profile mutation authentication | Bound upstream authentication work before repeated requests. |
| F05 / P1 | Medium | High | Rate-limit outage fallback | Make distributed outage policy explicit and bounded. |
| F06 / P1 | Medium | High | JSON request parser | Enforce a streaming/request-ingress byte limit before full buffering. |
| F07 / P1 | Medium | High | Cookie/WordPress transport configuration | Validate production security settings; tightly scope exceptions. |
| F08 / Resolved | Medium (original) | High | Shared Home/Profile viewer and Cache Components | Timed transport and explicit request boundary are in place. Verify production output and browser navigation. |
| F09 / P2 | Medium | High | Profile username/nickname contract | Correct UI semantics or implement an approved backend capability. |
| F10 / P2 | Low | High | Registration error mapping | Decide whether account-availability disclosures are acceptable. |
| F11 / P2 | Low | High | Turnstile verification | Validate expected action/hostname in addition to success. |
| F12 / P2 | Low | High | Server modules and response parsing | Enforce server-only imports and validate upstream shapes. |
| F13 / P2 | Low | High | Security headers, third-party resources | Define an application/ingress security-header policy. |
| F14 / P2 | Informational | High | Logout/password session contract | Verify backend revocation, rotation and reset semantics. |

## Detailed evidence, impact and mitigation

**F01 — Accidental refresh-handler overwrite (Resolved in source).** The original refresh URL contained a registration copy incompatible with SessionKeeper's bodyless request. The restored handler applies the origin guard and a refresh-specific IP limit, exchanges the HttpOnly refresh cookie, issues the access cookie, and returns no-store JSON with `expiresIn`. The handler comment still overstates clearing behavior for a missing refresh cookie. Known access-only sessions now skip renewal and wait until expiry. The mocked renewal tests pass. The HTTP handler and real browser/WordPress session lifecycle still require end-to-end verification.

**F02 — Stale refresh cookie can survive account replacement (Medium, High confidence).** `app/api/auth/login/route.ts:71-79`, `app/api/auth/register/route.ts:247-251` only set refresh when present. `fetchRefreshToken` explicitly returns null on upstream failure (`lib/auth-server.ts:303-323`). If browser has account A's valid refresh cookie, logs into B without receiving B's refresh token, B's access token replaces A's access while A's refresh remains. Later proxy/mutation renewal can restore A's identity. This can lead to unexpected account context and edits on the wrong account; it does not create attacker access without an existing cookie. Clear the old refresh cookie as part of every access-only session issuance. Assumption: old refresh remains valid; backend validity is **Requires verification**.

**F03 — Forwarded-header trust is an external security dependency (Medium, High confidence).** `getClientIp` trusts selected X-Forwarded-For or X-Real-IP with default proxy count 1 (`lib/security.ts:184-202`); it cannot verify the sender is a proxy. With fewer header entries than the configured count it still accepts the first. Direct ingress or a proxy that preserves untrusted headers can permit IP-limit evasion; missing headers collapse clients into `unknown`, causing shared denial of service. Origin fallback trusts X-Forwarded-Host and compares host/port without scheme (`:70-92`). Modern browser fetch-site and SameSite protections still exist; a practical CSRF exploit is not proven. Set explicit production `ALLOWED_ORIGINS`; restrict direct app ingress and have the known proxy sanitize forwarding headers; verify hop count. Actual ingress behavior is **Requires verification**.

**F04 — Upstream authentication can run before route quotas (Medium, High confidence).** `proxy.ts` can renew sessions on Home, Profile, Login, and Register navigation outside the refresh endpoint's IP budget. Authenticated Home/Profile rendering performs a separate verified viewer lookup. The shared transport bounds each WordPress call to ten seconds. Profile mutation authentication can also perform upstream work before the verified-user throttle. Review pre-auth request budgets and ingress controls. Actual deployment limits and capacity require verification.

**F05 — Redis outages weaken globally shared limits (Medium, High confidence).** `lib/rate-limit.ts:181-210` always falls back to per-instance memory on configured Redis exceptions/timeouts, even in production without the opt-in that applies to missing configuration. Fresh replicas/processes have fresh budgets. `memoryStore` cleans expired entries above 5,000 but has no hard cap (`:139-165`), and outer timeout does not cancel the underlying operation (`:80-93`). Impact: distributed credential/recovery limits weaken during outages and high-cardinality local keys consume memory. Choose documented production failure behavior per policy, bound memory/cardinality, and instrument degraded operation. The wrapper's 2.5-second timeout precedes the installed library's default five-second success-on-timeout path; no unconditional fail-open through that default was established. Replica count and outage frequency are **Requires verification**.

**F06 — JSON size check occurs after full body buffering (Medium, High confidence).** `readJsonObject` rejects an oversized declared Content-Length but otherwise awaits `req.text()` before measuring 16 KiB (`lib/security.ts:146-155`). A chunked or undeclared large request can consume resources before rejection. Existing pre-parse limits reduce exposure for most public routes but do not impose byte limits. Use a bounded reader and ingress/body/time limits. Next host/platform limits may already bound this; deployment values are **Requires verification**.

**F07 — Production transport safety can be disabled by configuration (Medium, High confidence).** `shouldUseSecureCookies` honors `AUTH_COOKIE_SECURE=false` in production (`lib/auth-server.ts:123-127`); `getGraphqlUrl` permits unencrypted production URLs with warning only (`:108-120`). If used over an observable untrusted hop, credential/token confidentiality is lost; an insecure cookie can be transmitted on HTTP visits. These are conditional configuration hazards, not evidence the deployment currently uses HTTP. Require HTTPS/Secure in production by default with a narrowly documented trusted-private-network exception, and enforce HTTP(S) endpoint protocols. No environment values were read.

**F08 — Viewer timeout and request-time boundary (Resolved in source).** The original Profile viewer fetch bypassed the timed transport. Home/Profile now share `getAccountSession()` and its ten-second, no-store WordPress transport. Development logs from the header integration recorded `blocking-prerender-current-time` on both routes. A synthetic-cookie reproduction using installed Next.js prerender internals observed the clock warning before the change. Both route contexts suspended before the clock after `await connection()` was added. Home retains Suspense with the existing shared Header fallback. Profile retains request-time rendering with `instant = false`. Production generation and live browser behavior remain unverified because the build attempts did not reach prerender output.

**F09 — Username edit mutates nickname (Medium, High confidence).** `app/api/profile/update/route.ts:274-276` assigns nickname while response/query selects username; `components/ProfileForm.tsx` promises changed login credentials. Impact: confusing repeated saves and users trying a login name that was never changed. Model nickname distinctly and adjust UI/schema consistently, or obtain an explicit supported backend username-change contract. Custom backend hooks are unknown. This is a correctness defect, not demonstrated authorization bypass.

**F10 — Registration can disclose existing emails/usernames (Low, High confidence).** `mapRegisterError` returns differentiated 409/field messages for existing accounts (`app/api/auth/register/route.ts:105-139`). Impact: attackers able to pass CAPTCHA and limits can probe account availability. Decide the product/privacy tradeoff; generic acknowledgement and out-of-band email are alternatives. Actual backend error wording determines whether each branch is reached and is **Requires verification**. Forgot-password uses a better generic body policy; timing equality is untested.

**F11 — CAPTCHA context fields are not checked (Low, High confidence).** Widget declares action `register` (`components/TurnstileWidget.tsx:87-94`); verifier checks only `success`, not hostname/action (`lib/captcha.ts:50-64`). Impact depends on whether the same site key can yield successful tokens for other allowed hosts/actions. Check expected action and a configured hostname policy against verified response fields, alongside provider-side hostname restrictions. Reuse/replay acceptance and actual key settings are **Requires verification**; no CAPTCHA bypass is established.

**F12 — Some server-only and external data contracts still rely on discipline (Low, High confidence).** The shared Home/Profile lookup declares `server-only` and validates the viewer fields and role nodes it consumes. The generic `wpGraphQL` transport still casts the upstream JSON envelope, and other auth helpers do not consistently validate returned tokens and viewer strings. Several security helpers still rely on server-side import discipline. Continue validating the minimal payload each caller needs. The original audit found no client import of credentials or secret leak.

**F13 — No application-defined comprehensive security headers (Low, High confidence).** `next.config.ts` defines no headers; proxy only renews and matches a small route subset. No CSP, frame-ancestors policy, HSTS or nosniff customization is present in inspected app code. Inline styles and Google Fonts imports in `HomeForm.tsx` / `ProfileForm.tsx` and Cloudflare widget loading (`TurnstileWidget.tsx:22-45`) need deliberate CSP compatibility. Impact: less browser defense in depth if ingress supplies none, plus third-party availability/privacy dependencies. Define and test headers at the appropriate layer; avoid assuming a restrictive CSP works without nonce/style/provider analysis. Deployed response headers are **Requires verification**. Source search found no `dangerouslySetInnerHTML`, eval, or raw HTML rendering sink; an exploitable XSS is not established.

**F14 — Backend revocation semantics are not established (Informational, High confidence).** Logout only clears browser cookies; reset clears this browser's cookies; profile password change does not explicitly clear/rotate them (`app/api/auth/logout/route.ts:11-19`, `reset-password/route.ts:113-117`, `profile/update/route.ts:322-332`). Impact if WordPress preserves refresh credentials: copied tokens can outlive logout/password changes. Verify revocation, rotation, key single use, token expiry, and other-device behavior against backend source/tests before claiming protection or vulnerability. Agree on the intended lifecycle and implement backend-supported invalidation as needed.

## Additional controls and trust boundaries

All handlers call `guardPost` first; logout and the corrected bodyless refresh handler waive content-type enforcement. Mandatory Origin plus Fetch Metadata checks, Strict cookies, and lack of permissive CORS form a useful browser CSRF boundary (`lib/security.ts:70-121`). Origin is not an authentication or rate-limit identity for non-browser callers. Content-type uses a prefix match rather than parsed MIME equality (`:95-98`), but actual JSON parsing remains mandatory for payload routes; no standalone exploit is established.

Profile mutation ignores payload IDs/roles and validates WordPress viewer before update; no source-supported IDOR was found. No JWT signing secrets are used in frontend source. Rate-limit identifiers are normalized SHA-256 truncations rather than raw emails/IPs, but unsalted hashes of predictable values are pseudonymous, not anonymized. Upstream error messages and exception objects are logged server-side (`register/route.ts:223`, `profile/update/route.ts:310`, `forgot-password/route.ts:82-85`); content, retention, access and redaction require review with backend examples, without assuming logs are free of personal data. Client responses generally receive safe mapped text and no-store headers.

Frontend controls cannot protect a publicly reachable WordPress GraphQL endpoint from direct callers. WordPress must independently enforce resolver permissions, mutation validation, password/recovery policy and abuse controls. Backend reachability and protections were not tested.

# Code Quality and Maintainability

Shared cookie, transport, guard and limiter functions show useful separation. Discriminated outcomes separate invalid credentials from upstream/configuration errors, particularly in auth helpers. Routes largely handle expected network failures and do not expose raw backend errors to the browser. Profile field allow-listing and changed-field submission are good foundations for focused tests.

Home and Profile now share `SiteHeader`, account presentation types, and their server viewer lookup. The shared flow has mock coverage for Proxy and SessionKeeper renewal, invalid and unavailable sessions, membership, logout, and the rendering boundary. Home and Profile still duplicate typography, wave, and footer presentation. Profile remains the largest form module. `design_an.md` records the earlier, broader design audit.

Validation is repeated in browser and server, and between register/reset/profile. Registration excludes whitespace as the required special symbol, reset/profile permit it; register names cap at 50 versus profile's 60; registration email syntax permits a one-character final domain segment while profile requires at least two (`register/route.ts:60-98`, `profile/update/route.ts:55-68`, `reset-password/route.ts:37-45`). Login permits passwords up to 256 while profile current-password confirmation caps at 128 (`login/route.ts:18`, `profile/update/route.ts:213-215`), so an existing backend account with a longer valid password may log in but fail sensitive profile changes. Consolidate approved pure validation contracts while retaining authoritative server checks.

Response flags use both `success` and `ok`; field errors are `fieldErrors` on registration versus `errors` on profile/reset (`lib/security.ts:37-45`). Client response casts do not validate server shapes. HTTP/GraphQL error interpretation also varies: profile/register can map an upstream JSON 5xx to a client 400 because they do not consistently prioritize HTTP status. `requestLogin` and refresh accept a truthy token before checking 5xx. Standardize transport/error outcomes without discarding deliberate generic recovery responses.

State is local React state, refs, and derived values. Profile initializes saved values from its initial props, so a router refresh does not inherently synchronize every local field with subsequent server props. A successful save updates the header from the saved state immediately. Home's direction storage calls are not consistently guarded when storage is unavailable. The direction controls are available in production, and setting RTL changes language metadata without translating the copy.

Accessibility is mixed: profile fields use generated IDs, error associations and focus-first-invalid behavior; recovery/register use status/error semantics. Login labels lack input IDs/htmlFor and its password-toggle button has no accessible label (`LoginForm.tsx:123-168`). Menus handle outside click/Escape but full keyboard menu navigation is not implemented. These are concrete UI improvements, not security escalation.

## Validation results

Executed against the current working-tree source on 2026-11-18.

| Command | Result |
| --- | --- |
| `./node_modules/.bin/tsc --noEmit --incremental false` | Passed without diagnostics. |
| `node tests/account-header.test.mjs` | All 29 scenarios passed, including viewer states and membership, renewal and logout outcomes, Profile protection, request-boundary ordering, and rendering of the neutral Home fallback. |
| `./node_modules/.bin/eslint app components lib tests proxy.ts next.config.ts eslint.config.mjs postcss.config.js tailwind.config.js -f json` | Exit 1 with five errors and seven warnings, all in existing form code. |

Current ESLint errors are synchronous effect state updates in `HomeForm.tsx:377` and `ProfileForm.tsx:765`, memoization preservation in `ProfileForm.tsx:711`, and render-time refs in `RegisterForm.tsx:172,205`. Warnings are internal hard navigation in `LoginForm.tsx:71` and `RegisterForm.tsx:350`, an unused import in `RegisterForm.tsx:3`, and unused destructured values in `ProfileForm.tsx:787,822-824`. The original baseline had six errors and seven warnings. Removing the mock Homepage auth effect removed one error. The shared session, header, and test files had no lint diagnostics.

Earlier implementation validation reproduced the `Date.now()` warning for Home and Profile using the installed framework's runtime prerender context and synthetic cookies. After adding `connection()`, the lookup suspended without triggering the warning in either context. This tested the framework boundary in isolation. Earlier temporary dev-server attempts exited before a Guest HTTP check completed. A sandboxed `npm run build` failed to download the existing Geist fonts. The network-enabled retry exited with an illegal-instruction crash during compilation. The documentation refresh did not rerun the server or build.

The suite uses mocked inputs and React static rendering for the relevant UI states. A successful typecheck can use existing generated Next types. Browser navigation, WordPress acceptance of real refresh cookies, and generated production prerender output remain open verification items.

# Performance and Reliability Considerations

* Login takes two serial WordPress requests when refresh lookup succeeds; registration takes CAPTCHA plus register/login/viewer requests. Each GraphQL timeout is per request, not an end-to-end budget. Partial successes can leave a created account without client acknowledgement. Document retry/idempotency behavior before adding automatic retries.
* Expired-cookie navigation to Home or Profile can perform Proxy refresh followed by viewer lookup. Home's Suspense boundary allows the public shell to stream before viewer resolution, but Proxy runs before rendering. A slow refresh can still delay the initial response. Sensitive Profile saves can also require viewer verification, token renewal, password confirmation, mutation, and router refresh.
* Proxy performs network work before rendering; the installed guide explicitly cautions against slow proxy fetches. Keep renewal deliberate and bounded; do not expand the matcher casually.
* The shared GraphQL transport, including Home/Profile viewer reads, has a ten-second abort. CAPTCHA has five seconds and the Redis wrapper has 2.5 seconds per policy. Browser form fetches have no explicit deadline. SessionKeeper aborts on cleanup and guards each mounted instance. Tabs can still renew concurrently.
* Invalid/expired refresh attempts are not throttled in proxy. The corrected background endpoint uses its own refresh-IP quota and no longer consumes registration quota. SessionKeeper retries non-401 failures every 30 seconds without honoring Retry-After, and multiple tabs/users sharing an IP share the 60/15-minute allowance. Missing refresh-token support still degrades login to short sessions, aside from server logs.
* Memory limiting is process-local, lost on restart, and not a substitute for shared production budgets. Missing production Redis configuration intentionally returns 503 unless overridden. Redis exceptions degrade differently and should be observable.
* Homepage/profile are large client modules containing static presentation, increasing hydration/client code relative to server-rendered reusable shell pieces. Animation uses deterministic seeds and passive, requestAnimationFrame-coalesced scroll listeners; profile wave honors reduced motion (`components/ProfileForm.tsx:255`). Several visual effects use state on pointer movement and can cause avoidable rerenders.
* Next font loaders and page styles both refer to Google Fonts. Build-time font availability blocked the sandboxed production build. Bundle size, CSS processing, and isolated build behavior remain unverified.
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
| `UM_VIP_ROLES` | Shared account-session module initialization | Defaults to `um_vip,vip,vip_member`. Restart to apply changes reliably. Verify the role names returned by WordPress. |
| `NODE_ENV` | Framework/server/client build behavior | Controls the Secure cookie default and missing-Redis policy. |

No environment file, private key, auth file or secret-bearing configuration was read. `lib/captcha.ts:9` references `.env.example`, but none is tracked. Documentation should provide names and safe placeholders in a future authorized change; this report adds none.

## Container and ingress implications

There is no tracked frontend container or Compose deployment to review. Containerization alongside the described Dockerized WordPress backend is therefore a future integration, not an observed deployment. A server-side GraphQL URL would normally use a reachable Compose service/network address and container port. `localhost` inside the frontend container refers to that frontend container, not WordPress or the host. The browser still calls relative Next endpoints and need not resolve an internal WordPress hostname. Preserve this boundary rather than publishing private backend service URLs as `NEXT_PUBLIC_*` variables.

Public browser origins differ from internal service addresses: `ALLOWED_ORIGINS` must represent the public scheme/host/port. TLS termination must align with Secure cookies and forwarded-header sanitization. A trusted private HTTP WordPress hop needs an explicit security decision; public/untrusted credentials transport should use HTTPS. WordPress-generated reset email links must target the correct public frontend reset path; frontend source cannot supply that backend configuration.

The Next app requires a server-capable deployment for cookies, POST handlers, proxy and personalized rendering; it is not a static-export-only application. `next.config.ts` does not request standalone output. No Node pin, health/readiness wiring, secret injection process or resource limits are tracked. Readiness must account for WordPress and security-service dependencies without exercising destructive flows. Missing production Redis or Turnstile settings can make account operations unavailable by design.

Public Turnstile keys are frozen at build time according to installed Next docs. A single promoted Docker image cannot acquire a different client site key merely by changing runtime environment. Server values are read at request time or process/module initialization as indicated above. Do not bake secret files into an image; runtime injection and restart behavior need agreement when deployment files are introduced.

Development permits LAN origins, including an additional entry in the working tree's `next.config.ts`. This setting is separate from the API `ALLOWED_ORIGINS` policy. Production defaults to Secure cookies and treats missing Redis configuration as failure unless overridden. `experimental.agentFeedback`, `cacheComponents`, `partialPrefetching`, and the CSS loader make installed Next.js version-specific guidance relevant. The project `AGENTS.md` documents branch roles and validation practices. Production build completion and container networking remain unverified.

# Technical Debt and Prioritized Improvements

The refresh-route restoration and the Home/Profile viewer timeout and request-boundary fixes are implemented. The shared Header and account types replace the original recommendation to connect real Homepage identity. The remaining priorities follow the open findings above.

1. **P1 — Make session replacement deterministic.** Replace or clear refresh credentials on every successful login/registration and verify account switching and access-only fallback with WordPress.
2. **P1 — Establish deployment trust boundaries.** Verify public origins, forwarded-header sanitization, ingress reachability, transport settings, and direct backend exposure.
3. **P1 — Bound resource use.** Evaluate upstream request budgets, streaming body limits, and bounded limiter fallback. Verify production prerendering once a production build completes.
4. **P2 — Correct profile semantics and validation.** Resolve the nickname-versus-username contract and inconsistent validation/error handling.
5. **P2 — Restore a passing lint baseline and extend validation.** Fix the remaining form diagnostics and verify the HTTP refresh contract, browser session lifecycle, cookie flags, and failure paths. Review Retry-After, cross-tab coordination, and browser request deadlines if renewal failures become operational issues.
6. **P3 — Document runtime and deployment.** Replace starter README material with backend schema/plugin assumptions, safe environment names, local check commands, and deployment requirements. Review font availability, logging, headers, and CI separately.

# Repository Engineering Guidance

`AGENTS.md` now combines the Next.js-managed documentation block with project-specific architecture, security controls, branch workflow, runtime validation, and secret-handling rules. The observed branches are `main`, `agent/development`, and `developer`. The original audit's proposed rules are superseded where this guidance now applies. CI and remote branch protections remain outside the available evidence.

# Unknowns, Assumptions, and Verification Gaps

This refresh compared the documented baseline and current working-tree changes, reinspected the updated pages, components, session helpers, Proxy and configuration, and reran static checks and the local test suite. Unchanged security findings retain their original source evidence. The original comprehensive review also covered route handlers, dependency declarations, lockfile, and asset references. Binary assets and dependency advisories were outside that review.

This refresh did not inspect secret values, WordPress source, configuration, or data. It did not run live account or backend operations, browser checks, dependency installation, or deployment actions. The validation section records the earlier framework experiment and build attempts separately.

**Requires verification:**

* WordPress schema/plugin versions, refresh-token issuance/expiry/rotation/revocation, login username/email equivalence, user approval/email confirmation, nickname/username hooks, role names versus slugs, authorization of every resolver and mutation.
* Reset email routing/delivery, key entropy/expiry/single use, error wording, session invalidation after credential changes and other-device logout behavior.
* Real public origins/TLS settings, ingress sanitization/hop count, direct Next/WordPress reachability, CORS and security headers supplied outside this repo, body/time limits and access-log redaction.
* Actual environment presence/values, Turnstile site-key host restrictions/action expectations, Redis availability and production fallback decisions. Source comments referring to an environment example do not prove an example exists.
* Browser cookie persistence, external-link/SameSite behavior, cross-tab/session races, renewed cookie propagation, private rendering/cache behavior and clean-checkout generated-type availability.
* Successful production compilation and inspection of generated Home and Profile output. Confirm the public Home shell and neutral Header fallback are prerendered while viewer data stays request-specific. Also verify the CSS pipeline, font acquisition, bundle sizes, and deployment resource bounds.
* Remote dependency advisories, deployment monitoring and any CI/branch protections configured outside the tracked repository.

The recommendations assume the intended architecture remains a Next.js browser-facing frontend backed by WordPress identity and data, as the current code demonstrates. No backend implementation is invented to resolve missing evidence.

# Final Architectural Assessment

The DEVE Initiative now presents verified account state on its public Homepage and protected Profile through a shared Header. WordPress remains the identity authority, with Next.js keeping session tokens in HttpOnly cookies. The shared viewer timeout and explicit request boundary address the original Profile read concerns and the later clock warning. Mocked coverage gives a repeatable local check for the main session and rendering paths.

Live account and deployment validation remain the largest evidence gaps. Session replacement, trusted ingress configuration, rate-limit degradation, and WordPress token lifecycle remain the highest-priority security and reliability follow-ups.

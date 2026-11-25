# DEVE Initiative UI Architecture, Design System and Form Reusability Audit

Inspection date: 2026-11-15. Scope: static source analysis; recommendations only.

## 1. Executive Summary

The frontend has a sound small-application foundation: Server Component route entries, same-origin form requests, backend-derived profile data, controlled React forms, and an existing Tailwind setup. A significant visual redesign or replacement framework is unnecessary. Focused presentation extractions would substantially improve maintenance while retaining the current page designs.

The largest weakness is duplicated page infrastructure inside large Client Components. `HomeForm.tsx` has 764 lines and `ProfileForm.tsx` has 1,530; both implement fonts, branding, navigation, decorative telemetry, and footer content. The five account forms also repeat input classes, card treatments, submission feedback and password controls. These are opportunities for reuse, but their validation, navigation, and submission contracts are deliberately not identical.

The highest-value work is to share branding/footer/telemetry, introduce a small semantic token layer that preserves both existing palettes, reuse account-card presentation, and extract field composition without absorbing business logic. Accessibility improvements deserve separate review because they can change interaction and announcement behavior. A runtime theme switcher, universal form engine, global authentication provider, or new UI dependency is not justified by the inspected implementation.

Evidence and limitations:

- Read `AGENTS.md`, inspected the branch and status, all ten component modules, all six page entries, root layout/global CSS, styling/build declarations, relevant BFF validation code and session lookup, and the existing architecture report.
- Initial branch: `agent/development`. Initial `git status --short`: empty. A second check after the interrupted inspection was also clean.
- `CODEBASE_ANALYSIS.md` is a historical report dated 2026-11-10. Its recorded tests and security findings are not results of this audit. Current findings below use current source evidence.
- Consulted installed Next.js documentation under `node_modules/next/dist/docs/01-app/`: `01-getting-started/03-layouts-and-pages.md`, `05-server-and-client-components.md`, `11-css.md`, `13-fonts.md`, and `03-api-reference/03-file-conventions/route-groups.md`. These support the composition recommendations for the installed framework. No external framework advice or new dependencies are needed.
- No build, generated-state command, application server, browser session, backend request, dependency operation, or source modification was performed. No performance, contrast, screen-reader, production rendering, or end-to-end result is claimed. Source line references describe this inspection and may shift later.

## 2. Current Frontend Architecture

### Organization and interaction

`app/` contains route pages and the BFF handlers. `components/` is a flat directory of ten modules, with page-sized forms and a few specialized helpers. `lib/` owns server authentication, session lookup, request guards, CAPTCHA verification and rate limiting. `proxy.ts` handles navigation-time renewal. Browser forms call relative `/api/...` routes; WordPress/WPGraphQL remains the identity and persistent-data authority.

| Route/module | Current composition | Ownership considerations |
| --- | --- | --- |
| `app/layout.tsx:1-29` | Server root; Geist/Geist Mono variables, document structure, CSS, starter metadata | No common header/footer; keep document concerns here |
| `app/page.tsx` | Server entry renders `HomeForm` | Default component in that module is named `DeveLayoutShell`; it is a landing shell, not a form |
| `app/login/page.tsx:15-42` | Request-time `LoginGate` under Suspense; signed-in card or login form | Form owns its background; signed-in and loading branches have different wrappers |
| `app/register/page.tsx:16-42` | Request-time gate under a page-owned background | Three glows shared across skeleton, signed-in card and form; form is only a section |
| `app/forgot-password/page.tsx` | Server entry renders recovery client form | Form owns main/background and sent state |
| `app/reset-password/page.tsx:15-50` | Async search parameters inside Suspense, passed to client form | Preserve reset metadata, parameter parsing, invalid-link/done states |
| `app/profile/page.tsx:64-169` | Server viewer fetch and role mapping; redirects or error view; success mounts SessionKeeper and ProfileForm | Successful profile owns its full visual shell; error branch intentionally has a smaller layout |

All component modules except `AuthGateSkeleton` declare `use client`. This is appropriate for form handlers, CAPTCHA lifecycle and session scheduling, but Home/Profile also include static footer/branding/placeholder markup in their client graphs. A pure extracted module imported directly by a Client Component still belongs to that graph; file extraction alone does not make it a Server Component.

### Styling and forms

`app/globals.css` has 26 lines: Tailwind import, background/foreground variables, inline theme aliases, system-dark overrides and an Arial body stack. `tailwind.config.js` has empty theme extensions and plugins. PostCSS uses the Tailwind plugin; `next.config.ts` also declares a Turbopack CSS loader. The effective pipeline was not built or changed, and redundant compilation is not established.

Home/Profile inject identical global font imports/classes and focus styling. Both use a dark green-black shell with royal-blue accents; account pages use a navy background and different blue accents. Most presentation is long Tailwind strings with arbitrary colors/shadows. Inline styles are concentrated in dynamic spotlight gradients and the telemetry SVG filter rather than general layout.

Forms use local controlled state and native fetch. Registration has its own `Field`, inline rule/strength UI and Turnstile. Profile has local `TextField`, `PasswordField`, `PasswordStrength` and membership components, with saved-versus-edited state and changed-field submission. Login/recovery/reset repeat simpler presentation. There is no schema form engine, shared field package, general modal system, or runtime theme provider.

## 3. Detailed Findings

Priorities are relative to this UI maintenance task. High does not mean a confirmed security vulnerability. Classification: **R** = intended behavior-preserving refactor; **A** = accessibility/interaction fix requiring separate review; **V** = visual/content change; **F** = existing functional/contract issue outside automatic UI consolidation.

### UI-01 — Duplicate brand, footer and decorative telemetry

- **Category / priority / classification:** Component reuse; High; R.
- **Evidence:** `components/HomeForm.tsx:128-185,390-598`; `components/ProfileForm.tsx:173-232,415-652`. Both contain the same logo paths/gradient colors, seeded graph generation, scroll effect, social URLs/icons and contact/footer markup. Profile adds stacking/width classes to the footer; formatting also differs.
- **Problem and impact:** One branding or social-link change requires parallel edits. Deterministic graph generation and cleanup logic can drift despite having the same purpose.
- **Recommendation / benefit:** Extract `DeveLogo`, `SiteFooter` and `TelemetryWave`, preserving the small wrapper differences explicitly. Keep telemetry client-side for its scroll listener and refs; initially reuse the logo in both client contexts. This eliminates a large, well-established duplicate implementation without changing account logic.
- **Complexity / risks:** Medium. Preserve unique SVG IDs, seed, viewBox, masks, speed, reduced-motion early return, passive listener and RAF cleanup; preserve footer stacking and logical alignment.
- **Required verification:** Compare both pages at mobile/desktop widths and both directions; render multiple logo/wave instances to detect ID collisions; verify scrolling and unmount cleanup, all links, hover styles and footer centering.

### UI-02 — Header structure is reusable, identity and logout are not interchangeable

- **Category / priority / classification:** Layout/navigation; High; R with F boundaries.
- **Evidence:** `HomeForm.tsx:192-350` and `ProfileForm.tsx:240-408`. Both have a logo/header and account dropdown, but Home accepts guest/readiness states and owns a mock-aware logout; Profile receives a saved identity and a handler coordinated with saving/loading.
- **Problem and impact:** Large duplicate headers conceal meaningful differences. Naively sharing a logout hook could change failure handling, navigation or disabled behavior.
- **Recommendation / benefit:** Share header geometry with an account-area slot. Share menu presentation only with explicit callbacks/busy props; leave each existing identity source and logout handler with its current owner. This centralizes responsive branding while keeping behavioral contracts visible.
- **Complexity / risks:** Medium. Moving profile navigation above its form may lose the latest saved name, saving lockout or failure banner. Home logo targets `/about`, Profile targets `/` based on pathname; preserve those targets during extraction.
- **Required verification:** Guest/loading/member/VIP render states, saved-name updates, saving/logout overlap, outside-click/Escape closure and existing navigation outcomes. Review separately the functional issues in UI-12.

### UI-03 — Global tokens do not describe the actual visual system

- **Category / priority / classification:** Styling/theme; High; R initially, V if palette changes.
- **Evidence:** `app/globals.css:3-26`; Home shell at `HomeForm.tsx:745-752`; Profile shell/card at `ProfileForm.tsx:1213-1247`; account surfaces at `LoginForm.tsx:79-105`, `RegisterForm.tsx:386-405`. Values such as `#080A09`, `#0B0F0D`, `#F8FAFC`, `#94A3B8`, `#3B82F6`, `#070B14` and `#4A7BE0` recur outside the global aliases.
- **Problem and impact:** The global background/foreground pair is largely bypassed. Similar but distinct accents/surfaces can be accidentally normalized during future editing. Repeated shadows, input rings and panel treatments have no named ownership.
- **Recommendation / benefit:** Add semantic CSS-variable/Tailwind tokens for the observed values, scoped for platform and account surfaces. Tokenize repeated meanings, retaining exact existing values and alpha levels. Keep standard Tailwind spacing/breakpoints instead of copying its entire scale.
- **Complexity / risks:** Medium. Cascade, utility precedence and opacity composition can alter visual output; replacing all blue values with one color would be a redesign.
- **Required verification:** Computed-style and screenshot comparison for focus, hover, disabled, error and success states in both palettes and operating-system color schemes.

### UI-04 — Typography has three competing sources

- **Category / priority / classification:** Fonts/global CSS; Medium; R for deduplication, V for changing families/loading.
- **Evidence:** `app/layout.tsx:2-14`; `app/globals.css:8-12,22-26`; `HomeForm.tsx:113-121` and `ProfileForm.tsx:157-165` inject identical Google CSS imports and global `font-body`, `font-logo`, `font-display`, `deve-focus` classes. Root loads Geist families, body explicitly uses Arial, platform shells explicitly use Inter; Nunito is the wordmark and Playfair is used by the home heading.
- **Problem and impact:** Font ownership and fallback behavior depend on the route/cascade. Duplicate import declarations exist, though duplicate network downloads are not proven because browser caching may reuse requests.
- **Recommendation / benefit:** First centralize the existing font classes/focus rule with the same scope and values. Separately assess using `next/font` for the actual chosen families in a server font module; retain account typography until its appearance is explicitly reviewed. Do not silently replace everything with Geist or Inter.
- **Complexity / risks:** Small for deduplicating definitions; Medium for font-loader migration. Metrics, fallback selection, preload scope and build-time font acquisition can change wrapping/loading.
- **Required verification:** Font computed styles across direct loads and client navigation, slow/blocked-font rendering and heading/wordmark wrapping. Any later loader migration requires an approved isolated build; none ran here.

### UI-05 — Account background/card presentation is repeated with important variants

- **Category / priority / classification:** Page shells; Medium; R.
- **Evidence:** `LoginForm.tsx:79-111`, `ForgotPasswordForm.tsx:87-111`, `ResetPasswordForm.tsx:124-145` have matching main/two-glow/card structures; `app/register/page.tsx:27-40` owns a third glow and `RegisterForm.tsx:386-410` uses a wider card. Login/reset Suspense wrappers and signed-in states differ from the interactive form branch.
- **Problem and impact:** Repeated wrappers complicate alignment and make shell ownership inconsistent. Forcing one layout today would add glows or different padding to states that do not currently have them.
- **Recommendation / benefit:** Extract a server-capable `AuthPageFrame` with narrow, explicit visual variants and a separate interactive card effect. Adopt per page/branch before considering route groups. Keep exactly one main landmark and preserve width/padding/glow variants.
- **Complexity / risks:** Medium. Nested main elements, changed skeleton dimensions, registration max-width and stacking regressions are plausible.
- **Required verification:** Each loading/signed-out/signed-in/error/success branch, long content and mobile keyboards; confirm current spacing rather than assuming all cards should match.

### UI-06 — Field composition is already implemented twice

- **Category / priority / classification:** Form primitives; High; R, with separate A improvements.
- **Evidence:** Registration `Field` at `RegisterForm.tsx:141-216`; Profile `TextField` and `PasswordField` at `ProfileForm.tsx:684-788`. Login/recovery/reset duplicate input classes (`LoginForm.tsx:73-76`, `ForgotPasswordForm.tsx:82-85`, `ResetPasswordForm.tsx:116-119`).
- **Problem and impact:** Labels, trailing controls, errors and input appearance require repeated edits. The two existing helpers have different interfaces and UX: registration retains an error for collapse animation and uses fixed field IDs; Profile generates IDs, supports icons/hints and logical padding.
- **Recommendation / benefit:** Share a small field frame/input styling layer with optional leading/trailing content and description/error IDs. Retain feature adapters for touched/error timing and error animations. Forward native attributes, handlers and autocomplete; do not impose a schema or require an icon on every field.
- **Complexity / risks:** Medium. Losing descriptions, changing IDs/focus selectors, native attribute forwarding or error timing could regress usability. Avoid an interface full of page-specific booleans.
- **Required verification:** Labels, descriptions, errors, disabled state, password-manager behavior, field focus, hint/error transitions, icon padding and RTL. Treat new accessibility semantics as separate changes under UI-10.

### UI-07 — Password UI can share presentation without sharing one policy

- **Category / priority / classification:** Validation/reuse; High; R with F boundaries.
- **Evidence:** Rules in `RegisterForm.tsx:50-77`, `ResetPasswordForm.tsx:22-31`, `ProfileForm.tsx:111-130,790-856`; server rules in `app/api/auth/register/route.ts:60-103`, `app/api/auth/reset-password/route.ts:37-45`, `app/api/profile/update/route.ts:55-70`.
- **Problem and impact:** Rules are copied, but they are not identical: registration excludes whitespace from the symbol test; profile/reset do not. Registration has a four-segment strength mapping and a different checklist order, Profile five segments, Reset only a checklist. All three server policies cap passwords at 128; profile/reset client rule arrays omit that maximum.
- **Recommendation / benefit:** Share low-level pure predicates only where equal, and allow named per-flow rule arrays and presentation models. A checklist renderer can accept evaluated results without owning validation. Keep current labels/order, meter scoring and visibility behavior. Any policy alignment is a separate explicit decision.
- **Complexity / risks:** Medium. A shared universal rule constant would change which passwords pass; a universal strength meter would change visible functionality.
- **Required verification:** Boundary examples including 7/8/128/129 characters, spaces as the only symbol, Unicode, missing character classes and confirmation mismatch. Compare current client and server outcomes separately; do not remove server validation.

### UI-08 — Repeated spotlight and entrance effects broaden rerender scope

- **Category / priority / classification:** Local rendering/effects; Medium; R for equivalent extraction.
- **Evidence:** Login `mousePos`/hover/mounted state at `LoginForm.tsx:16-36`; analogous recovery/reset state at `ForgotPasswordForm.tsx:17-36`, `ResetPasswordForm.tsx:38-55`; identical ref-based spotlight hooks in `SignedInCard.tsx:18-39` and `ProfileForm.tsx:658-678`; registration CSS-coordinate handling at `RegisterForm.tsx:297-303`.
- **Problem and impact:** Pointer movement in three forms schedules React state updates for the whole component even though it changes only a decorative gradient. Multiple implementations complicate cleanup and effect changes. This is a source-confirmed rerender trigger, not a measured bottleneck.
- **Recommendation / benefit:** First share the identical ref-based hook. Then isolate account-card effects and preserve each radius/color/fade setting. A ref/CSS-coordinate implementation could avoid React updates per pointer move. Keep entrance behavior until independently reviewed.
- **Complexity / risks:** Small for the identical hook; Medium for unifying event models. Mouse-to-pointer changes affect touch/pen; changed gradient origin, opacity or layering can be visible.
- **Required verification:** Pointer enter/move/leave, keyboard focus and touch/pen behavior, unmount cleanup and visual parity. Use a future profiler comparison before claiming performance gains.

### UI-09 — Client page boundaries include static presentation

- **Category / priority / classification:** Server/client architecture; Medium; R with careful composition.
- **Evidence:** `HomeForm.tsx:1,359-384,725-764`; `ProfileForm.tsx:1,1212-1530`; both import all their shell implementations into client modules. Home/Profile graph generation already uses `useMemo`; wave scrolling already uses passive listeners and RAF coalescing.
- **Problem and impact:** Static shell content and constants are in the client dependency graph, and profile state changes traverse the enclosing component tree. Source line count alone does not establish transferred bundle size or hydration cost.
- **Recommendation / benefit:** Extract shared pieces for maintainability first. Later let Server Component pages compose static footer/placeholder and small client islands through children/slots. Keep menus, direction handling, telemetry, form state, session keeper and CAPTCHA client-side. Do not claim a server optimization from moving JSX to another client-imported file.
- **Complexity / risks:** Medium to Large for composition. Callbacks cannot cross server serialization boundaries; saved-profile header updates must remain in a compatible client ownership tree. Shared layout persistence can change remount/reset behavior.
- **Required verification:** Import graph review, hydration console, route transitions and saved-name updates; later approved bundle/profiler measurements. Preserve no-store personal data and existing request-time gates.

### UI-10 — Accessibility behavior is inconsistent between forms and menus

- **Category / priority / classification:** Accessibility; High; A, separate from R.
- **Evidence:** `LoginForm.tsx:118-175` has sibling labels without htmlFor/input IDs, an error block without alert/live semantics, and an SVG-only password button without an accessible name. Recovery/reset associate labels; Registration has field descriptions/errors; Profile has generated IDs, live messages and first-invalid focus (`ProfileForm.tsx:1100-1118`). Both profile menus use menu/menuitem roles but only implement outside-close/Escape, without explicit arrow-key focus navigation (`HomeForm.tsx:192-300`, `ProfileForm.tsx:240-361`).
- **Problem and impact:** Reusing current markup unchanged could propagate missing names/associations or incomplete menu interaction. The reset checklist hides its check/circle glyphs without the explicit met/not-met text used by registration/profile (`ResetPasswordForm.tsx:226-238`), leaving state dependent on color for assistive output.
- **Recommendation / benefit:** In separately reviewed accessibility changes, associate login labels, name its toggle, establish error announcements and expose checklist state. Decide whether account popovers are navigation disclosures or fully keyboard-managed menus; implement the selected semantics consistently. Shared fields can make these guarantees easier to maintain afterward.
- **Complexity / risks:** Small for label/name fixes; Medium for focus/menu behavior. New live announcements, focus movement and keyboard commands alter interaction; avoid duplicate announcements from nested live regions.
- **Required verification:** Keyboard-only navigation, accessible-name/description inspection, screen-reader error and checklist announcements, Escape and focus return, focus visibility and hidden-panel tab order. Static evidence does not substitute for assistive-technology testing.

### UI-11 — Responsive/direction and motion behavior need explicit ownership

- **Category / priority / classification:** Responsive/accessibility; Medium; R for extracting current behavior, A/V for corrections.
- **Evidence:** Home header/footer use `sm` and `lg` layouts (`HomeForm.tsx:313-340,568-595`); profile fields/actions use `sm` (`ProfileForm.tsx:1275,1458-1498`). Home/Profile mutate document dir and lang (`HomeForm.tsx:729-739`, `ProfileForm.tsx:1014-1027`). Account controls use physical right/pr positioning. Wave effects check reduced motion; registration only partially uses motion-reduce utilities; other entrance/spinner/pulse/hover animations remain unconditional.
- **Problem and impact:** Direction effects are global and not restored on leaving these pages. Authentication pages do not establish their own direction; route history may affect them. RTL changes document language to Arabic while much of the content remains English. Motion support is partial rather than absent.
- **Recommendation / benefit:** Preserve current direction/storage behavior in initial extraction, with one clearly identified owner per shell. Separately decide document language semantics and cross-route direction restoration. Audit logical padding for account pages and reduced-motion treatment without assuming new translation or mobile-menu functionality is required.
- **Complexity / risks:** Medium. Layout persistence, language announcements, physical toggle placement and animation timing can change. No observed mobile overflow or contrast failure is claimed from source alone.
- **Required verification:** 320/375/768/1024/1440px, 200% zoom, long names/email/error text, both directions, portrait/landscape, mobile keyboard and reduced-motion preference. Navigate Home → Login → Profile → Reset to expose inherited document state. Check Turnstile's actual narrow-screen footprint separately.

### UI-12 — Existing functional differences must not become hidden refactor fixes

- **Category / priority / classification:** Functional contract isolation; High; F, separate work.
- **Evidence:** Home production `useAuth` deliberately clears mock storage and renders guest state (`HomeForm.tsx:77-105`), while Profile receives verified server identity. Home menu logout reloads even on failed HTTP status/network failure (`HomeForm.tsx:214-226`); Profile checks success and preserves an error (`ProfileForm.tsx:1179-1207`); SignedInCard checks success then hard-replaces (`SignedInCard.tsx:48-69`). The profile UI says the edited username will be used to sign in (`ProfileForm.tsx:1341-1345`), but the route maps it to `nickname` (`app/api/profile/update/route.ts:274-277`). Home logo points to `/about`, absent from current route inventory; VIP links use `#`.
- **Problem and impact:** These mismatches affect what a user understands or experiences. They are not reasons to connect a shared header to localStorage identity, unify logout outcomes, invent subscription behavior, change GraphQL operations or silently repair account semantics.
- **Recommendation / benefit:** Track distinct follow-up decisions for homepage identity, logout failure UX, nickname/username wording and placeholder navigation. Preserve current handlers/targets in a UI extraction and make that limitation visible to reviewers.
- **Complexity / risks:** Unknown until requirements/backend capabilities are agreed; potentially High impact on authentication expectations. Backend hooks could affect nickname semantics, but are not verified here.
- **Required verification:** Separate approved contract review and test accounts before mutation testing. No backend or logout request was made in this audit; existing source differences alone are established.

### UI-13 — Feedback/button/icon reuse is useful only at a modest scale

- **Category / priority / classification:** Presentation primitives; Medium; R.
- **Evidence:** Identical gradient submit class strings in Login/Recovery/Reset; registration adds shine, stronger shadow and focus behavior (`RegisterForm.tsx:598-622`). Inline spinner/eye SVGs in Login and Register; Lucide spinner/eyes in Profile/SignedInCard. Feedback markup repeats red/green bordered panels, but registration animates notices, profile auto-dismisses success after five seconds, and recovery replaces the entire form.
- **Problem and impact:** Shared styles/icons can reduce maintenance; a universal stateful button/alert could erase deliberate differences.
- **Recommendation / benefit:** Extract the exact account submit style and common loading-content presentation, keeping submit type, disabled rules and messages explicit. Use a small presentational notice with caller-owned role/live behavior and timing. Preserve current icon appearance initially; adopting Lucide everywhere is a separate visual choice.
- **Complexity / risks:** Small to Medium. Default button types, disabled links, focus rings, announcement timing and loading labels can regress.
- **Required verification:** Enter submission, double-submit prevention, busy/success/error transitions, focus styling and exact loading/disabled behavior per flow. Do not add a polymorphic button system merely to style links.

### UI-14 — Organization and apparently unused presentation code

- **Category / priority / classification:** Readability/dead code; Low; R.
- **Evidence:** Flat `components/` mixes lifecycle helpers with page UI; HomeForm exports `DeveLayoutShell`; Profile exports domain types consumed by `app/profile/page.tsx`. `RegisterForm.tsx:3` imports `Image` but never renders it; its indentation and obsolete Logo comment make the file harder to scan. Source reference search found no uses of `public/devein.png` or starter SVGs, nor imports of Apollo/js-cookie/GraphQL packages in application modules.
- **Problem and impact:** Naming and module ownership obscure responsibilities. Unreferenced public assets are not automatically client bundle payload, and declared but unimported dependencies do not prove browser bundle bloat.
- **Recommendation / benefit:** Rename/reorganize page UI only alongside relevant extractions; move shared profile display types to a small type-only module if this clarifies imports. Remove the unused import in a later authorized cleanup. Inventory assets/dependencies separately before any deletion; there is no justification to remove them during this audit.
- **Complexity / risks:** Small for naming/import cleanup; unknown for dependency removal. Missed public URLs or external consumers can break asset deletion. Avoid a large barrel export that blurs client/server boundaries.
- **Required verification:** Reference/import checks and non-fixing static checks in future implementation. Dependency/package changes require approval; no removal or lint-baseline claim is made here.

## 4. Global Theme and Design System Proposal

Use a small CSS-first token vocabulary. Keep global resets, semantic color aliases, font-role definitions and the shared focus rule in `app/globals.css` or an imported token stylesheet. Preserve Tailwind's existing spacing/radius/breakpoint utilities unless a repeated product-specific value deserves a name. Avoid encoding every arbitrary value as a token.

| Token family | Candidate current values/roles | Scope |
| --- | --- | --- |
| Platform surfaces | `#080A09` page, `#0B0F0D` panel, `#060807` footer | Platform shell |
| Account surfaces | `#070B14` page, zinc translucent card | Account frame/card |
| Text | `#F8FAFC` platform text, `#94A3B8` muted; existing white/slate account values | Scoped aliases where values differ |
| Accent | Platform `#3B82F6` / button `#1D4ED8`; account `#4A7BE0` / gradient `#1E3F87` | Preserve separate roles and hover/focus variants |
| Feedback | Current red/emerald tones and opacities; VIP `#E59A3C` | Semantic states; badges remain presentation |
| Fonts | Platform body Inter, display Playfair, logo Nunito; current account body stack | Explicit role and scope; do not change selection implicitly |
| Surface treatment | Repeated card radii, panel borders, focus rings and shadow recipes | Small component styles or constants, not one universal card |

Expose stable colors/font roles through the existing Tailwind v4 `@theme inline` approach after validating syntax against the installed compiler. Keep complete literal variant class strings so utility discovery remains straightforward. Dynamic spotlight coordinates belong in CSS custom properties on the card; one-off graph masks, logo geometry and page-specific decoration remain local. Do not move all inline styles into global CSS merely for uniformity.

There is currently an OS color-scheme override for generic body variables, but primary page surfaces are explicitly dark and Turnstile requests a dark widget. That is not a coherent light/dark feature. Preserve it during mechanical consolidation; deciding to make the whole site always-dark or implement a genuine light palette is a separately approved visual feature. No Theme Provider, persisted theme setting or toggle is recommended.

Possible future modules (proposal only; none created):

```text
app/globals.css                    # Tailwind entry, tokens, base/focus definitions
app/layout.tsx                     # document and font variables
components/brand/DeveLogo.tsx
components/layout/SiteHeader.tsx
components/layout/SiteFooter.tsx
components/layout/PlatformFrame.tsx
components/layout/AuthPageFrame.tsx
components/effects/TelemetryWave.tsx
components/effects/SpotlightCard.tsx
components/effects/useSpotlight.ts
components/ui/FieldFrame.tsx
components/ui/Notice.tsx
components/ui/LoadingContent.tsx
components/auth/                   # flow-specific forms and field adapters
components/profile/                # editor, field/password presentation, badges
components/home/                   # landing placeholder and development controls
lib/ui/password-rules.ts            # pure client-safe predicates; explicit policies
lib/ui/profile-types.ts             # type-only display data, if useful
```

A CSS Module for a complex spotlight/card recipe is optional; it need not replace Tailwind. Keep server auth modules outside all presentation imports.

## 5. Shared Layout and Component Proposal

The simplest first step is explicit reusable composition within existing routes, with no file-system route migration. Reusable Header/Footer components solve most duplication without making every route share a shell.

```text
RootLayout [Server: html/body, global CSS and fonts]
├─ HomePage [Server]
│  └─ platform frame: header/account island + landing content + wave + footer
├─ ProfilePage [Server: existing identity/error/redirect decisions]
│  ├─ success: SessionKeeper + profile client owner with header slot/editor
│  │             + shared wave/footer composition
│  └─ existing independent error panel
└─ account route pages [Server]
   └─ per-branch AuthPageFrame + existing Suspense/gate where present
      └─ client form/card, signed-in card, or server skeleton
```

| Candidate | Users | Boundary and ownership |
| --- | --- | --- |
| DeveLogo | Home/Profile headers | Pure reusable markup; initially in client graph; unique SVG IDs must survive. Do not assume current useId implementation can move unchanged into async server composition |
| SiteFooter/social constants | Home/Profile | Server-capable when rendered by a server parent; no browser state required. Preserve profile stacking classes |
| TelemetryWave | Home/Profile | Client: scroll effect and SVG refs; deterministic path generation remains shared |
| SiteHeader frame | Home/Profile | Server-capable geometry with passed account slot; client adapter if retaining usePathname. Profile callback/state owner remains client |
| AccountMenu | Home/Profile | Client: open state/listeners; callback/busy/readiness adapters preserve behavioral differences |
| AuthPageFrame | Account page branches | Server-capable main/background wrapper, explicit variants; not a session provider |
| SpotlightCard/hook | Forms, Profile, SignedInCard | Client; receives presentation settings, not credentials or request handlers |
| FieldFrame, Notice, LoadingContent | Forms | Stateless composition usable in client graph; keep feature state and announcements explicit |

A future `(platform)` group could share static decoration for `/` and `/profile`, and `(account)` could group the four account routes without changing URLs. This is optional: two platform routes and differing account branches do not yet require it. Keep one top-level root layout; multiple roots add cross-root full reloads. Nested layouts preserve state across navigation, so moving menu/direction owners into one can change current reset behavior. A shared layout must not introduce a global session lookup, promote Home's mock identity to real authentication, cache profile data, or require form callbacks to cross a server boundary. Profile's live saved-name header is a concrete reason to retain page-local composition initially.

## 6. Forms and Validation Consolidation

### Reuse candidates

Start with input presentation and label/message composition, then password toggle presentation, notices and loading content. Make field APIs accept ordinary native input attributes plus a small number of slots; preserve caller-controlled values, onBlur/touched behavior, server-error precedence and autocomplete. Do not replace the five local submit handlers with one generic `useForm` or request wrapper: their response parsing and lifecycle differ materially.

| Flow | Existing client contract | Preserve independently |
| --- | --- | --- |
| Login | Nonempty trimmed identifier and raw password; remember flag; loading held through hard navigation | Existing-account passwords are not subject to new-password strength rules; login endpoint and `/profile` navigation |
| Registration | Required first/last names, input max 50; username 3–60; email regex with nonempty suffix/max input 254; password max input 128, mixed classes and non-whitespace symbol; confirmation; touched/server errors | CAPTCHA token/reset, disabled-until-valid behavior, `fieldErrors`, authenticated hard redirect versus delayed login route |
| Recovery | Nonempty trimmed identifier; generic sent state | Anti-enumeration message and replacement of form; no registration CAPTCHA assumption |
| Reset | Link props determine initial view; five password checks; confirmation; server can report invalidLink or password error | Link/key handling, no-referrer metadata, clearing password fields on success and form/invalid-link/done views |
| Profile | Optional names up to 60; email suffix at least two characters; username 3–60; changed-field diff; optional password change; same-password rejection | Saved/edited distinction, current-password confirmation for email/new password, `errors`, 401 behavior, discard/reset, saved header and server refresh |

### Contract differences to retain

Registration's names are required and capped at 50 via input limits/server rules; Profile permits empty names up to 60. Email suffix rules differ. Registration's symbol excludes whitespace; reset/profile accept whitespace as a non-alphanumeric symbol. Password rule ordering, messages and strength scoring differ. Reset/Profile server validators enforce max 128 even though their client checklists omit it; Profile server also caps email length although its client validation does not. These are existing UX/contract inconsistencies, not permission to unify policies. Document and resolve any chosen alignment separately.

Common pure primitives could include character-class tests, username shape (the inspected allowed character sets match), and evaluated rule-result types. Keep endpoint-specific aggregates and all authoritative server validation. A shared client-safe module must import no server auth helper, secret configuration or GraphQL transport. Sharing primitive definitions with a server in a later change does not eliminate server-side checks or bounded parsing.

Password visibility behavior also differs: Registration and Reset use one state for both new-password inputs; Profile's PasswordField has independent local visibility; Login has one password input. Registration disables its toggle while submitting, whereas Profile's nested toggle does not inherit the input disabled prop. Preserve this during extraction; deciding to change toggle lockout is an interaction change. Registration's confirmation field deliberately has no second toggle. Keep the current icon-versus-text designs unless a visual change is approved.

There is no evidence that cheap rule-array mapping or trimmed-profile memoization needs optimization. The useful state simplification is to isolate decoration from form updates and, if needed, put Profile's editor/validation into one feature-local hook after presentation extraction. Retain saved versus values, touched versus serverErrors, and saving versus loggingOut: these represent different information. Registration's notice visibility and retained error text support animations; removing them blindly changes behavior.

`SessionKeeper` and `TurnstileWidget` are already focused lifecycle components. Their timers, in-flight guards, token callbacks, widget removal, single script promise and reset behavior should remain independent. They are not generic form effects to consolidate.

## 7. Code Reduction Opportunities

Estimates below are approximate **net source-line reductions after adding shared implementations and adapters**, based on inspected duplicate blocks, not bundle-byte or speed estimates. Formatting/comments vary substantially. Rows overlap and must not be added into a promised total.

| Area | Current files | Proposed improvement | Estimated reduction | Risk | Priority |
| --- | --- | --- | --- | --- | --- |
| Logo | HomeForm 128–185; ProfileForm 173–232 | One shared logo/glow recipe | About 45–60 lines | Low–Medium: SVG IDs/hover | High |
| Footer/social content | HomeForm 538–598; ProfileForm 588–652 | Shared data/markup with wrapper class | About 45–60 lines | Low: stacking/responsive links | High |
| Telemetry | HomeForm 390–536; ProfileForm 415–582 | One generator and client wave | About 130–160 lines | Medium: deterministic SVG/effect cleanup | High |
| Header/menu | HomeForm 192–350; ProfileForm 240–408 | Shared geometry/menu with explicit account adapters | About 70–120 lines | Medium–High: callbacks/identity/disabled states | High |
| Global styles | HomeForm 113–121; ProfileForm 157–165 | One scoped font/focus definition | About 5–15 lines; ownership benefit exceeds count | Medium: cascade/font changes | Medium |
| Identical spotlight hooks | ProfileForm 658–678; SignedInCard 18–39 | One hook and two imports | About 15–20 lines | Low–Medium | Medium |
| Three account card effects/wrappers | LoginForm; ForgotPasswordForm; ResetPasswordForm | Shared card and frame with retained visual settings | About 50–90 lines across repeated state/effect/JSX blocks | Medium | Medium |
| Input/button recipes | LoginForm; ForgotPasswordForm; ResetPasswordForm; RegisterForm | Share exact style strings and loading markup | No reliable net estimate; long utility strings occupy few lines | Low–Medium | High |
| Field/password helpers | RegisterForm; ProfileForm; ResetPasswordForm | Frame/adapters and policy-aware checklist | No reliable net estimate before interface design; adapters may offset savings | Medium | High |
| Large-file decomposition | HomeForm; ProfileForm; RegisterForm | Move coherent responsibilities into focused modules | Mostly relocation; no inherent line reduction | Medium | Medium |
| Unused presentation import/assets | RegisterForm; public assets | Later cleanup after reference review | One confirmed unused import; asset byte impact not measured | Low for import; unknown for deletions | Low |

The strongest non-overlapping logo/footer/wave candidates suggest roughly **220–280 net lines** of straightforward duplicate removal. Carefully sharing headers and account effects could bring the wider opportunity to **several hundred lines**, but additional adapters and verification may reduce that saving. Tokens are primarily a consistency investment; fewer JSX characters are not evidence of smaller Tailwind CSS or faster rendering.

## 8. Proposed Refactoring Sequence

Each phase should be reviewed independently. Accessibility fixes, functional inconsistencies and security-policy work are separate changes, never bundled as incidental cleanup.

### Phase 1: Low-risk styling and presentation consolidation

- **Scope:** Extract exact repeated input/button recipes; define current semantic color aliases without normalizing palettes; deduplicate font utility/focus definitions while preserving scope; share identical spotlight hook and small loading/notice presentation where contracts match.
- **Affected files:** `app/globals.css`, relevant form components, ProfileForm/SignedInCard; proposed `components/ui/` and effect hook modules.
- **Dependencies:** Inventory current computed styles and feedback/disabled variants before replacement. Font-family/loader changes are excluded from mechanical CSS work.
- **Risks:** Cascade/opacity differences, native button defaults, announcements, ref typing or gradient offsets.
- **Validation:** Future non-fixing TypeScript/targeted ESLint, static import checks, screenshots/computed styles for all interactive states. Confirm no API/security file change.

### Phase 2: Shared layout and component extraction

- **Scope:** Extract logo, footer/social definitions and telemetry first, then header geometry/account slots, then account frame variants. Keep current route locations and per-flow logic.
- **Affected files:** HomeForm, ProfileForm, Login/Recovery/Reset forms, account page wrappers as needed; proposed brand/layout/effect modules.
- **Dependencies:** Phase 1 token naming is useful but not mandatory. Establish callback ownership before sharing menus; record existing shell differences before lifting main wrappers.
- **Risks:** Stacking, SVG IDs, one-main semantics, skeleton dimensions, responsive footer/navigation, profile live identity and busy coordination.
- **Validation:** Direct loads and route transitions for all six routes, viewport/direction matrix, scroll cleanup and saved-name behavior using approved test fixtures. No real mutation testing without separate authorization.

### Phase 3: Form and local-state simplification

- **Scope:** Extract field frame plus feature adapters, policy-aware password result rendering, and decoration state. Optionally isolate Profile editor logic into a feature-local hook without changing payloads/errors. Preserve differing toggles/meters and all endpoint-specific submit handlers.
- **Affected files:** Five forms, new UI/feature helpers and client-safe pure rule helpers; BFF/security modules remain unchanged for UI-only work.
- **Dependencies:** Contract matrix in section 6 and characterized initial/success/error states. Field IDs/descriptions and state ownership must be settled before moving JSX.
- **Risks:** Validation timing/requirements, CAPTCHA retries, server-error clearing, changed-field payload, current-password prompts, focus scheduling and success redirects.
- **Validation:** Pure boundary-case checks for any extracted rules; mocked fetch/component tests or manual fixtures for payload/state equivalence. Future TypeScript and targeted lint. Any actual registration/reset/profile mutation requires approved accounts/data first.

### Phase 4: Optional larger architectural improvements, only if justified

- **Scope:** Server-compose footer/landing content with small client islands; consider route groups only when shell adoption makes them simpler; separately migrate chosen font families to next/font if useful. Consider a feature-local Profile hook only if the decomposed editor remains difficult to follow.
- **Affected files:** Server page composition/root font setup, Home/Profile UI, optional grouped route directories. No new identity lookup/provider or session behavior is implied.
- **Dependencies:** Earlier extraction stable, navigation/state-persistence decisions documented, performance baseline available for optimization claims.
- **Risks:** Serialization, hydration, layout persistence, font metrics/loading, request-time/Suspense placement and profile error-shell changes. Do not casually move session data into a persistent shared layout.
- **Validation:** Approved isolated production build when appropriate, preserving active dev output; before/after bundle and profiler measurements, navigation/refresh checks, private-cache boundary review. No such commands ran in this audit.

## 9. Risks and Regression Prevention

### Invariants for future implementation

- Preserve page-specific shell widths, backgrounds, glows, sticky header, footer grid, main landmarks and heading hierarchy. Layout consistency does not authorize visual redesign.
- Preserve mobile/desktop breakpoints, logical alignment, truncation, account control placement, current direction storage behavior and development-switcher availability. The current switcher also renders direction controls outside the development-only fake-user block; do not classify the entire component as removable development code.
- Preserve same-origin endpoints, credentials options, request payload fields, response parsing, success/error text and navigation method per flow. Do not consolidate `success`, `ok`, `errors`, `fieldErrors`, `authenticated` or `invalidLink` into a changed API contract.
- Preserve loading guards, disabled rules, success locks, CAPTCHA single-use reset, registration fallback delay, recovery generic messaging, reset-link parsing and no-referrer metadata.
- Preserve Profile saved/dirty comparisons, changed-field-only payload, current-password checks, server-error precedence, discard behavior, success banner timer, first-invalid focus scheduling and saved identity updates.
- Preserve server page authority, cookie/token handling, request-time gates, Suspense fallbacks, SessionKeeper mounting and backend-outage views. Never pass bearer tokens through a new shell, provider or client props.
- Do not reinterpret membership labels as authorization. Do not expose private viewer data through shared caches to support a common header.

### Practical regression checks for a small project

Use a concise manual matrix plus focused tests where they protect real contracts. For future implementation, run `./node_modules/.bin/tsc --noEmit --incremental false` and targeted non-fixing ESLint; distinguish pre-existing failures from new ones. This report-only audit did not run them or inherit previous reports' passing results.

| Check | Cases and purpose |
| --- | --- |
| Visual baseline | All six routes; account skeleton/signed-in branches; profile outage panel; mobile and desktop; hover/focus/busy/error states |
| Keyboard/accessibility | Tab order, Enter submit, toggle names, label focus, error descriptions/announcements, hidden password panel, menu closure/focus |
| Mocked form contracts | Success, field error, malformed JSON, network failure, 401 and 429; verify exact request body and retained retry behavior without contacting WordPress |
| Password validation | Flow-specific whitespace-symbol differences, bounds, mismatch, unchanged password and current-password prompts |
| Profile local state | Edit/discard/save result, header name after successful save, server errors, email-plus-password-panel transitions |
| Lifecycle | Mount/unmount effects, wave listener/RAF cleanup, redirect/banner timers, CAPTCHA mount/reset/remove, SessionKeeper remains separate |
| Navigation | Direct versus client navigation, back/forward, direction inheritance and shell remounting; preserve placeholder targets until separately changed |
| Boundaries | No server auth import in client modules, no credentials in props, no new public/shared private-data cache, Suspense stays around request-time work |

Do not submit real forms merely to validate styling. Use fixtures/mocked responses or obtain explicit account/data approval first. Runtime screenshots, keyboard tests, font/network traces, third-party widget responsiveness, production Cache Components behavior and actual bundle sizes remain unverified. Source analysis cannot establish browser layout, WordPress nickname hooks, backend schema capabilities or production performance.

## 10. Final Recommendations

### Strongly recommended

1. Share the proven logo/footer/telemetry duplicates first (UI-01). These offer the largest clear code reduction with limited business-logic coupling.
2. Centralize semantic style tokens and exact repeated field/button recipes while preserving the two existing palettes (UI-03, UI-06, UI-13).
3. Share header geometry through slots/callbacks and account frames through explicit variants; keep identity, logout and saved-profile state with their current owners (UI-02, UI-05).
4. Extract field composition and identical spotlight logic, then policy-aware password presentation. Preserve each form's validation and submission behavior (UI-06–UI-08).
5. Review accessibility fixes as separate, focused changes, starting with Login label/toggle/error semantics, then menu keyboard behavior and checklist state (UI-10–UI-11).

### Optional improvements

- Server-compose static footer/landing content after extraction; measure before claiming a performance gain.
- Adopt a coherent font-loading strategy without silently changing fonts or route-specific typography.
- Rename HomeForm and organize feature folders as components move; use type-only shared display models where useful.
- Use route groups when they simplify actual shell ownership, not merely to make the directory tree look architectural.
- Review unused assets/dependencies and starter metadata/documentation in separately authorized housekeeping work.

### Not recommended / unnecessary abstraction

- A new UI framework, runtime Theme Provider, theme toggle, form library, universal form schema engine or global state store.
- One universal page shell/card/button/strength meter that erases the observed variants.
- A shared authentication/logout implementation introduced through visual extraction, or production identity derived from the Home development mock.
- Moving all navigation and session logic into RootLayout, multiple root layouts, or caching personal data to simplify header composition.
- Blanket memoization, eliminating meaningful saved/touched/server-error state, deleting decorative behavior, or claiming source-line savings equal measured performance gains.
- Silent fixes to nickname/username semantics, homepage identity, logout failures, placeholder navigation, password policy, CAPTCHA, cookies, CSRF or rate limits.

The best benefit-to-risk starting point is the shared logo/footer/wave plus exact style recipes. Larger form and layout changes should follow only after current behavior is characterized.

### Audit output and repository state

Only `design_an.md` was created. No application source, CSS, layout, configuration, dependency, environment, generated output or existing report was modified. Branch remains `agent/development`; initial status was clean and final status is expected to contain only `?? design_an.md`, verified at completion outside this report. No implementation recommendation was executed.

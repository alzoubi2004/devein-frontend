# Latest updates

This log covers the Home and Profile authentication work and the follow-up prerendering fix on `agent/development`. The development origin edit in `next.config.ts` and the design audit in `design_an.md` predate this implementation.

| File | Update |
| --- | --- |
| [app/page.tsx](app/page.tsx) | Connected the Homepage header to verified account state. Added a Suspense boundary with a neutral loading header, leaving public page content outside the session boundary so it remains eligible for partial prerendering. Home receives a display name, membership, and timing information for renewal. |
| [app/profile/page.tsx](app/profile/page.tsx) | Replaced the page-specific viewer query with the shared session lookup. Guests go to Login, unavailable sessions show a retry view, and authenticated viewers receive the profile form and session keeper. |
| [components/HomeForm.tsx](components/HomeForm.tsx) | Removed the mock Guest/Free/VIP controls, simulated JWTs, and forced Guest state in production. Added a header slot and retained the LTR/RTL controls and `deveDir` persistence. |
| [components/ProfileForm.tsx](components/ProfileForm.tsx) | Replaced the duplicate header with the shared component. The displayed name follows the saved profile immediately after a successful save. Save and logout retain their busy-state coordination. Removed the obsolete localStorage authentication cleanup. |
| [components/SiteHeader.tsx](components/SiteHeader.tsx) | Added the shared logo, navigation, account menu, VIP badge, and guest, loading, and unavailable views. The account menu supports outside-click and Escape dismissal. |
| [components/HomeHeader.tsx](components/HomeHeader.tsx) | Added Homepage logout, retry, and renewal handling. Logout checks the server response and blocks duplicate submissions. Success reloads Home, and failure displays an error while retaining the account view. |
| [components/SessionKeeper.tsx](components/SessionKeeper.tsx) | Extended tab renewal to authenticated Home. Access-only sessions wait until expiry without a refresh request. Expiry reloads Home on the public page and redirects to Login on Profile. Added callbacks for renewal failures and recovery, plus cancellation of the refresh request on cleanup. |
| [lib/account-presentation.ts](lib/account-presentation.ts) | Added shared types and display-name formatting. The header uses the full name, then username, then `Member`. |
| [lib/account-session.ts](lib/account-session.ts) | Added a server-only session lookup that reads cookies and validates the WordPress viewer response through the shared uncached transport with a ten-second timeout. Configured VIP roles display VIP. Other verified roles, including Administrator and Editor, display Free unless they match a configured VIP role. Added `await connection()` before cookie and expiry checks to defer `Date.now()` to request time on Home and Profile. |
| [proxy.ts](proxy.ts) | Added `/` to the existing navigation-time renewal matcher so Home can receive a fresh access token before rendering. |
| [tests/account-header.test.mjs](tests/account-header.test.mjs) | Added 29 scenarios covering viewer states, role mapping, cookie forwarding, renewal, logout, Profile protection, and the request boundary and public shell fallback. The suite uses synthetic cookies and mocked services. |

TypeScript and all 29 scenarios passed. The full ESLint run reported five existing errors and seven warnings in form code. A framework-level reproduction confirmed both routes suspended before the clock read after the fix. Production builds stopped during font download or compilation, so generated prerender output and browser behavior with live WordPress sessions still need verification.

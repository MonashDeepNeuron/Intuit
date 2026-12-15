# Phase 1.1 mobile review

## Scope and findings

Reviewed the complete mobile branch against `0660bc4`. The Next.js page and the Capacitor entry render the same study canvas with separate tutor implementations. The mobile bundle uses the local Mock Tutor. The web adapter preserves the existing same-origin API requests, server-only Anthropic integration and server session cookie.

| Finding | Disposition |
| --- | --- |
| Client UUID failure over plain HTTP | The physical iPad reported that `crypto.randomUUID()` was unavailable. All client ID generators now use a shared UUID v4 helper. It prefers the native API and uses `crypto.getRandomValues()` with RFC 9562 version and variant bits when necessary. This covers drawing and text marks, nodes and pages, uploaded files, placed images, and tutor drawing/reply marks. Conversation turns are ordered records without separate IDs. The two server session UUID call sites still use native generation. [Web Crypto randomUUID](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/randomUUID) · [Web Crypto getRandomValues](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/getRandomValues) · [RFC 9562 UUID v4](https://www.rfc-editor.org/rfc/rfc9562.html#section-5.4) |
| Offline PDF resources were incomplete | A synthetic PDF using the standard Symbol font produced a missing-font warning. The mobile build now packages PDF.js CMaps, ICC profiles, standard fonts and WASM locally, and its loader passes those URLs to PDF.js. The same resources are available in Vite development and the native asset bundle. |
| Recent PDF.js APIs were unavailable in older runtime emulation | The previous bundle failed to import a synthetic PDF when newer Map APIs were removed. The mobile build now uses PDF.js's matching legacy library and worker. The same fixture passed with those APIs removed and loaded its bundled Symbol font. This legacy build still needs native `Promise.withResolvers()`. Use an iPadOS 17.4 or later test target and confirm the supported floor on hardware. [Mozilla PDF.js browser support](https://github.com/mozilla/pdf.js/wiki/Frequently-Asked-Questions#faq-support) · [WebKit Safari 17.4](https://webkit.org/blog/15063/webkit-features-in-safari-17-4/) |
| Secure contexts and native WebView | The mobile entry uses typed input and no microphone. The web tutor's optional browser speech recognition keeps its existing feature detection and may differ by browser, service availability and context. File selection and paste/drop use files supplied by the user through the input or event. The reviewed client does not call `navigator.mediaDevices`, `navigator.clipboard`, `crypto.subtle` or service-worker registration. Test custom-origin worker and font loading, keyboard, safe areas and Apple Pencil in WKWebView. [Secure contexts](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Secure_Contexts) · [Web Speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) |
| Reproducibility and boundary | Mobile tooling is pinned in the lockfile. The iOS Swift Package Manager scaffold is regenerated from the checked-in config and dependencies. Generated native projects, bundled assets and caches are ignored. The mobile artifact contains no server tutor module, live tutor route, Anthropic endpoint or API key pattern. |

## Inherited Next.js deployment advisory

The web dependency is pinned to **Next.js 16.4.2**. The production npm audit reported **seven moderate Next.js advisories**, each including this installed version and affecting builds through **16.4.4**. Vercel fixed this set in **16.4.5**. npm currently recommends **16.5.1**. For a shared deployment, coordinate a supported patched release with the web team and rerun the production audit and regression suite. The mobile foundation leaves the shared Next.js version pinned. [Vercel November 2026 security release](https://nextjs.org/blog/november-2026-security-release) · [Next.js 16.5.1 release](https://github.com/vercel/next.js/releases/tag/v16.5.1)

Potential impact is on affected Next.js server configurations and includes cross-user cache disclosure or poisoning, exposure of Edge runtime HttpOnly cookie headers, cross-client response injection or disclosure, and bypass of the image optimizer's SVG rejection. Intuit has Cache Components enabled and uses a browser-session cookie, so route/runtime and cache behaviour should be verified before exposing the server to other users. The dependency audit identifies an affected package version. Applicability of each advisory to this app requires its published prerequisites. The offline Capacitor build loads static assets and does not execute Next.js server routes. [Cache Components advisory](https://github.com/vercel/next.js/security/advisories/GHSA-vvgp-ww4w-46vf) · [Cookie header advisory](https://github.com/vercel/next.js/security/advisories/GHSA-f3mh-rxg3-f5g2) · [Cross-client response advisory](https://github.com/vercel/next.js/security/advisories/GHSA-pc58-hwjq-p385) · [Image optimization advisory](https://github.com/vercel/next.js/security/advisories/GHSA-7qx7-33qx-rqx2)

## Safari over the local network

Open the mobile Vite address printed by `npm run mobile:dev -- --host 0.0.0.0` on the same Wi-Fi and reload Safari after the host has picked up changes. For the current host the address includes port `5173`. Submit a typed question, use the lasso to ask about a stroke and check that a reply pins to the canvas. Create and reopen a node, then import and place a sample image and a text PDF. Keep the local server reachable during the Safari test. The [iOS build guide](IOS_BUILD_GUIDE.md) covers installed-app testing on a Mac and physical iPad.

## Verification

- 94 unit tests passed, including four UUID regressions. Route type generation, `tsc --noEmit`, ESLint and both production builds passed. The final web build passed on retry after Next.js showed the dependency advisory.
- The built static frontend passed portrait, landscape and compact layouts over emulated non-localhost HTTP in Chrome. The browser reported an insecure context, `randomUUID` unavailable and `getRandomValues` available. Drawing, cancellation, undo, pinch/pan, node navigation, image/PDF import, typed replies and pinned lasso replies passed with zero API or external requests.
- The legacy PDF library and worker rendered the synthetic standard-font PDF and loaded the bundled Symbol font with and without the newer Map methods in the test browser.
- The Next.js production web smoke test intercepted tutor calls on loopback. The web app rendered a mocked reply and tutor mark and produced valid JPEG snapshots for the tutor and notes requests.
- Windows generated and synced the iOS Swift Package Manager scaffold. All 207 final packaged web assets matched by path and hash. The bundle scan found no live backend or key markers. Xcode builds, native iPad interaction and signing require a Mac and physical hardware.
- The existing Vite server served the patched helper at `http://192.168.3.13:5173/`. A restart was unnecessary.

## Files in the local migration

- `.gitignore`
- `README.md`
- `capacitor.config.ts`
- `docs/mobile/APP_STORE_READINESS.md`
- `docs/mobile/IOS_BUILD_GUIDE.md`
- `docs/mobile/PHASE_1_1_REVIEW.md`
- `eslint.config.mjs`
- `mobile/index.html`
- `mobile/main.tsx`
- `mobile/mobile.css`
- `mobile/vite.config.mts`
- `package-lock.json`
- `package.json`
- `src/app/globals.css`
- `src/app/page.tsx`
- `src/components/board.tsx`
- `src/components/files-panel.tsx`
- `src/components/marks.tsx`
- `src/components/study-canvas.tsx`
- `src/components/use-canvas.tsx`
- `src/lib/client-uuid.test.ts`
- `src/lib/client-uuid.ts`
- `src/lib/import.ts`
- `src/lib/mock-tutor.ts`
- `src/lib/pages.ts`
- `src/lib/tutor-service.test.ts`
- `src/lib/tutor-service.ts`
- `src/lib/web-tutor.ts`

## Proposed draft PR

**Add an iPadOS-first Capacitor foundation**

- Reuse the web study canvas in a local Capacitor shell with an offline Mock Tutor.
- Package the PDF worker, fonts and other rendering assets. Support cryptographic UUIDs in HTTP previews.
- Document iOS generation, signing, device testing and the inherited Next.js deployment advisory.

**Validation** — Unit suite, TypeScript, ESLint, web and mobile production builds, offline browser smoke tests and a Windows iOS scaffold/asset sync. Native iPadOS builds, Apple Pencil and TestFlight remain follow-up checks.

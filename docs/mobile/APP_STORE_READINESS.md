# Intuit iPadOS release readiness

## Phase 1 scope

A local Capacitor shell can serve the same React/SVG canvas as the Next.js web app. The shell uses a deterministic Mock Tutor and local assets. Next.js retains the live API routes and server-only Anthropic credentials. The iOS Swift Package Manager scaffold was generated and synchronised on Windows. Use the [iOS build guide](IOS_BUILD_GUIDE.md) to reproduce it and build on a Mac. The default app identifier is provisional.

## iPad compatibility

| Area | Foundation | Still needs evidence |
| --- | --- | --- |
| Portrait, landscape and safe areas | The mobile shell declares a device viewport and uses safe-area bounds, a sized Files drawer and a scrollable tool rail. | Verify iPad mini and larger screens, split view, rotation while a panel is open, hardware keyboard and VoiceOver. |
| Pencil and finger input | The shared Pointer Events model reads pen pressure and coalesced samples where available. The second contact can become pinch. Intentional pointer cancellation clears a live stroke or claimed gesture. | Apple Pencil pressure range, latency, barrel/eraser mappings, contact transitions, finger/pen arbitration and palm rejection require a physical iPad. The canvas uses a touch-to-pan heuristic once a pen is seen and does not provide OS-level palm rejection. |
| Canvas actions | Reuses drawing, erase, undo, zoom/pan, lasso, notes, breadcrumbs and nested page state. | Test one- and two-finger gestures with real hardware, including while holding Pencil, when switching apps and through rotation. Record any change in pointer capture or scroll behaviour. |
| Files | The bundled PDF.js compatibility worker, CMaps, standard fonts, ICC profiles and WASM use local assets. The mobile Files panel includes a tap action to place imported material on the canvas. | Verify the Files/Photos picker, cloud-backed documents, HEIC where needed, memory usage for larger PDFs and lifecycle interruptions in WKWebView. No broad file permission is required for the intended picker path. |
| Keyboard | Mobile chrome follows the visual viewport when a software keyboard changes its visible bounds. Typed tutor input is always available. | Verify WKWebView keyboard, accessory bar, split/floating keyboard, lasso popover and hardware-keyboard focus. |
| Speech | The web app retains its browser speech implementation. The offline shell uses typed input and text responses so it does not depend on a recognition or synthesis service. | Evaluate WKWebView capabilities on the target iPadOS versions and choose a native adapter only if needed. When adding native speech, implement contextual permission requests, clear audio-processing disclosures, a typed fallback and denial/interruption tests. [Apple speech permissions](https://developer.apple.com/documentation/speech/asking-permission-to-use-speech-recognition) |
| Storage | Drafts and documents remain in the current in-memory page model. | Agree on durable offline drafts, app storage limits and an explicit deletion path before users rely on it for study work. |

## Gates for a team beta or store release

- **Platform evidence.** Build and run on macOS in an iPad simulator and on a physical iPad with Apple Pencil. Test import, orientation, touch arbitration, keyboard focus and lifecycle. Test iPhone and Android before advertising them as supported.
- **Publisher, signing and submission.** Confirm the team’s publisher and enrolment. Set up the approved bundle ID, roles and signing, then follow current Xcode/SDK requirements. Supply an App Store Connect listing, review notes, age rating, screenshots and an accessible test/demo flow. Review App Store guideline 4.2 using actual mobile workflows such as pen-based notes, file import and useful offline behaviour. [Apple membership](https://developer.apple.com/help/account/membership/program-enrollment/) · [Latest Apple requirements](https://developer.apple.com/support/upcoming-requirements/) · [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- **Backend and abuse protection.** Keep tutor routes on an authenticated HTTPS server. Agree on the mobile session bootstrap, permitted origins or native transport, user and document authorisation, persistent/shared state, rate limits, per-user spend controls and telemetry redaction. The existing Next.js browser cookie and process-local stores are demo controls. Package only public configuration and keep the Anthropic key in server secret storage.
- **Student data and AI.** Agree on target ages, institutional responsibilities, data retention/deletion and the data allowed to reach third parties. The live web tutor can send canvas images, imported content visible on the canvas, text, node context and stroke changes. Before enabling live use from mobile, add appropriate permission for third-party AI data sharing, privacy disclosures, safeguards and a reporting process. Complete App Privacy disclosures, SDK privacy manifest review and account deletion if account creation is offered. Document microphone usage before requesting it. [Apple App Privacy](https://developer.apple.com/app-store/app-privacy-details/) · [App Review Guidelines §5.1](https://developer.apple.com/app-store/review/guidelines/#privacy)
- **Product release decision.** The mock is an engineering/demo mode. Decide whether a reviewer build uses an explicitly labelled offline demo or an approved secured backend. Approve membership purchases, signing registrations and TestFlight distribution through the team separately.

The [iOS build guide](IOS_BUILD_GUIDE.md) records the Mac workflow. Phase 1 Windows verification cannot establish native iPadOS, Apple Pencil or App Store review outcomes.

See the [Phase 1.1 review](PHASE_1_1_REVIEW.md) for the PDF and HTTP fixes and the inherited Next.js advisory.

## Phase 1 baseline verification

| Check | Result |
| --- | --- |
| Locked dependencies | A clean `npm ci --no-audit --no-fund` passed with the finished lockfile. |
| `npm test` | 90 passed, including 86 existing tests and four tutor service regressions. |
| `npx next typegen` and `npx tsc --noEmit` | Passed. |
| `npm run lint` | Passed. |
| `npm run build` | Passed on retry. The pinned Next.js 16.4.2 build surfaced an inherited security advisory. Review and patch it before any shared deployment. [Next.js security advisories](https://github.com/vercel/next.js/security/advisories?state=published) |
| `npm run mobile:build` | Passed. The static bundle includes the PDF worker. A bundle scan found no Anthropic key markers, provider address or live tutor route strings. Vite warns about Next.js client directives in the shared modules when it builds the browser-only entry. |
| Bundled Chrome smoke test | Passed at 820 × 1180 and 1180 × 820 tablet viewports and 430 × 932 compact portrait. Verified touch drawing and cancellation, undo, pinch/pan, typed and pinned lasso mock replies, child/grandchild navigation, PNG and two-page PDF import, and tap-to-place. Eight local bundle requests, zero API or external requests, and zero page errors. Emulation did not verify physical Pencil, real system keyboard or native safe-area insets. |
| Capacitor on Windows | Android project generation and asset sync passed. The copied entry HTML matched the mobile build. Android compilation and device installation were outside this verification. |

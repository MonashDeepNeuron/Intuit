# Intuit mobile team handoff

Work is paused on `feature/mobile-foundation` pending the team meeting. The current implementation and diagnostics are the handoff baseline.

## What is ready

- The Capacitor bundle shares the React/SVG canvas with the Next.js web app and uses an offline Mock Tutor. PDF assets are bundled locally, and the client UUID fallback supports previews over plain HTTP.
- The canvas retains pressure samples, undo, erasing, lasso, pinned tutor replies, nested pages and file annotation. Live ink updates by animation frame, and the first Pencil sample is shown in the pointerdown handler. The offline browser suite covers those behaviours.
- The opt-in LAN recorder (`?inkDiagnostics=1` on the local dev URL) captures pointer delivery, capture changes, preview timing, React and frame timing. **Export JSON** and **Select JSON** were verified in Playwright WebKit on the LAN. The recorder stays local and the production bundle excludes it.

## Known limitations

- Intermittent Apple Pencil latency on physical iPad remains open, especially when lifting the Pencil and beginning the next stroke. The latest changes still need a device retest and a trace of a stall.
- Native Xcode builds and Apple Pencil testing in the native WKWebView app remain pending. See the [iOS build guide](IOS_BUILD_GUIDE.md).
- PencilKit integration has not started.
- The mobile tutor uses the offline Mock Tutor. Connecting it to a live tutor backend remains pending.

## Physical iPad status

Safari on a physical iPad rendered the canvas and accepted drawing and lasso input. The tester confirmed that typed tutor replies and lasso-pinned replies worked after the UUID fix. The tester still reported intermittent handwriting lag after the Phase 1.2 optimisation, especially when lifting the Apple Pencil and starting the next letter. The Phase 1.3 change still needs a physical retest and an iPad trace from a stall. **The handwriting issue remains open.**

## Evidence and remaining limits

- [Drawing performance](DRAWING_PERFORMANCE.md) records the continuous-stroke baseline. [Inter-stroke latency](INTER_STROKE_LATENCY.md) records the separate-letter workload, measurements and replay commands. The final paired Chromium/WebKit data preserves all 880 strokes per version with matching completed geometry. In WebKit, P95 time to the first SVG update went from 18 ms to 1 ms. A patched run still had a 128 ms frame gap. These are lab measurements of DOM and frame timing. Physical Pencil-to-display latency remains unmeasured.
- At the meeting, review any exported iPad trace around a reproduced stall before deciding whether further drawing changes are warranted. The replay source and reports are in the branch. Raw JSON remains in the local benchmark workspace under `work/mobile-browser/`.
- Native iPadOS compilation, Pencil testing in WKWebView, development signing and TestFlight remain Mac steps. Follow the [iOS build guide](IOS_BUILD_GUIDE.md). The inherited [Next.js advisory](PHASE_1_1_REVIEW.md#inherited-nextjs-deployment-advisory) remains a gate for shared web deployment.


## Final verification

- All 100 tests, TypeScript, ESLint and the mobile production build passed. The Next.js production build passed on retry after the inherited advisory interrupted the first run.
- Local browser checks passed for mobile drawing and file workflows, the plain-HTTP UUID fallback, offline tutor replies, LAN diagnostic export in Playwright WebKit and desktop web tutor flows using mocked routes. No paid API calls were made.

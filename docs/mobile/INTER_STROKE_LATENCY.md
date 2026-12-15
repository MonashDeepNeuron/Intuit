# Phase 1.3 inter-stroke latency

## Reproduction

The baseline was the Phase 1.2 worktree, before changing stroke start or adding diagnostics. The replay draws 55 distinct strokes in each scenario, forming repeated `i`, `t`, `A` and `E` shapes. It schedules one down, three moves with two samples each, and one up for every letter segment. Scenarios cover an empty canvas and 750 existing marks, 10/20/50/100 ms requested gaps, 50/100/220% zoom, and simulated touch arriving on either side of some pen starts. The zero-move tap behaviour was outside this replay.

The same instrumented production bundles ran in Windows Chromium and Playwright WebKit. Playwright WebKit is a second engine check. iPadOS, branded Safari and native Pencil input still need the device trace. Synthetic events bypass native capture, and the harness records the actual delivered gap as well as the requested gap. Browser timer quantisation makes these differ. The zoom must reach the requested scale before a scenario starts. [Playwright WebKit coverage](https://playwright.dev/docs/browsers#webkit) · [Pointer Events](https://www.w3.org/TR/pointerevents3/)

The harness times the canvas handlers, observes the first non-empty preview or completed SVG path, and instruments React's production profiling renderer for render and DOM commit timing. The first SVG mutation is a measure of application-side ink availability, independent of when the display presents a frame. Recorded frame gaps and timer lateness are scheduling indicators. Neither measured browser exposed Long Task entries. Counts for dropped events refer to synthetic events dispatched by the harness and cannot detect hardware samples that never reached Safari. An initial point is checked at pointerdown and compared exactly with the first point retained at pointerup.

## Paired before and after results

Values are milliseconds, shown as **median / P95 / maximum**, pooled over the 440 measured strokes per engine and version.

| Engine | Measurement | Before | After |
| --- | --- | ---: | ---: |
| chromium | Pointerdown handler | 0 / 0.1 / 0.6 | 0.1 / 0.2 / 1.4 |
| chromium | Pointerup handler | 0.1 / 0.2 / 0.4 | 0.1 / 0.2 / 0.5 |
| chromium | Pointerdown to first SVG ink | 5.8 / 6.2 / 7.4 | 0.2 / 0.3 / 1.6 |
| chromium | React render after completion | 0.7 / 1.1 / 1.7 | 0.7 / 1.1 / 1.7 |
| chromium | React commit after completion | 0.2 / 0.4 / 0.6 | 0.2 / 0.4 / 0.7 |
| webkit | Pointerdown handler | 0 / 1 / 1 | 0 / 1 / 4 |
| webkit | Pointerup handler | 0 / 1 / 3 | 0 / 1 / 6 |
| webkit | Pointerdown to first SVG ink | 13 / 18 / 21 | 0 / 1 / 4 |
| webkit | React render after completion | 1 / 1 / 3 | 1 / 3 / 9 |
| webkit | React commit after completion | 0 / 1 / 1 | 0 / 1 / 6 |

Per-case timing covers all four nominal gaps. Actual gap values are the medians across the empty and populated cases. Ink values are the range of case P95s.

| Engine | Requested gap (ms) | Actual median before / after (ms) | First SVG ink P95 before → after (ms) |
| --- | ---: | --- | --- |
| chromium | 10 | 11–11.4 / 10.9–11.3 | 6.1–6.4 → 0.3–0.4 |
| chromium | 20 | 20 / 20–20.4 | 6.1 → 0.2–0.4 |
| chromium | 50 | 49.8–49.9 / 49.4–49.5 | 6.1–6.7 → 0.2–0.3 |
| chromium | 100 | 99.9–101 / 99.9–100.7 | 6.2 → 0.3–0.4 |
| webkit | 10 | 13–14 / 12–14 | 15–16 → 1–2 |
| webkit | 20 | 16 / 16 | 19 → 1 |
| webkit | 50 | 46 / 45–46 | 18 → 1 |
| webkit | 100 | 94 / 94–96 | 17 → 1 |

All 880 strokes per version completed with zero missing dispatched pen events or lost initial/coalesced samples. Completed geometry hashes matched in all 16 paired scenarios. In baseline WebKit, 76 strokes first appeared as completed marks because no active preview appeared first. After the change, all 440 WebKit strokes and all 440 Chromium strokes produced the initial preview within pointerdown.

The worst measured WebKit frame gap was 61 ms before and 128 ms after. The maximum case P95 gap was 28 ms before and 32 ms after. Chromium's worst measured gap was 6.4 ms before and 6.5 ms after. A WebKit scheduling or rendering stall remains possible even with a prompt SVG mutation. The sampled pointerup and React commit measurements do not establish the cause of that tail or the reported iPad stalls.

## Completion pipeline and fix

- **Pointer handlers and capture.** On pointerup the app removes the active pointer, clears or cancels the preview frame, retains the full sampled stroke, creates its ID and commits the new marks. Browser-managed capture is released after pointerup. The existing lost-capture handler ignores IDs already removed. The replay delivered every pen sequence. It did not reproduce a missing native Apple Pencil event, so capture release, palm arbitration and cancellation rules remain unchanged. [Implicit release of pointer capture](https://www.w3.org/TR/pointerevents3/#implicit-release-of-pointer-capture)
- **React, undo and SVG.** The stroke adds a new marks array and one undo entry, with the undo stack capped at 50. Existing mark objects retain their identity and the individual SVG mark renderer is already memoised. React still walks the mark layers and computes the completed stroke outline. The measured pointerup, render and commit times gave no evidence that caching completed SVG paths or rewriting undo would address this replay's delay.
- **Tutor work.** The mobile Mock Tutor skips background context recounts and change sync while drawing. The live web tutor defers recounts until the marks settle. Stroke completion does not invoke the model and the local test only used the mock or intercepted routes.
- **Confirmed local delay.** The first pen mark was queued for an animation frame. In some WebKit short strokes, pointerup cancelled that frame and the completed mark was the first SVG update. The pen now draws its first sample immediately using the existing ink outline. Movement still batches by animation frame, and lift retains the same completed points, pressure and undo behaviour. This removes an application-side wait for the first SVG mutation. Physical iPad presentation and input delivery are still unverified.
- **Safari signal to collect.** WebKit has public reports involving pointer delivery with Scribble and animation-frame timing around touch and pointer events. The Windows replay cannot establish that either applies to this iPad. On device, compare native pointerdown timestamps, capture events, handler decisions, preview changes and frame gaps. A missing native down, an event reaching the page but outside the canvas, and a tracked stroke that waits to display are different outcomes. [WebKit Scribble report](https://bugs.webkit.org/show_bug.cgi?id=217430) · [WebKit animation-frame report](https://bugs.webkit.org/show_bug.cgi?id=273336)

## Physical iPad diagnostics

1. Open [the LAN diagnostics view](http://192.168.3.13:5173/?inkDiagnostics=1) in Safari. On a spare canvas, open **Drawing diagnostics** and tap **Start recording**.
2. Write `itAE` repeatedly at normal speed for 10–15 seconds, including the lift that causes the stall. Use the zoom and stroke density where it happens. A second capture with the palm held clear can help compare event delivery.
3. Tap **Stop**, then **Export JSON**. If Safari displays the JSON without providing a download, use **Select JSON** and Safari’s Copy command. Include the iPad model, iPadOS version, Pencil model, approximate zoom and whether Scribble was enabled when reporting the capture.

The opt-in development recorder stays in the browser and does not include stroke coordinates or tutor text. It records native pointer delivery, app handler timings and decisions, preview and ink DOM updates, React render timing, frame intervals, pointer capture and visibility changes. It adds tracing overhead while recording. Use the regular LAN view for a comparison without tracing. Production builds omit the recorder.

## Replaying the lab benchmark

The benchmark config and replay are under `mobile/tests/interstroke`. Build a comparison bundle with the pinned local Vite CLI and the benchmark config. Install Playwright Core and its WebKit in a scratch tools directory. Point `INTUIT_BENCH_TOOLS` at the directory containing that tools package, and optionally set `INTUIT_BENCH_CHROME` to a local Chrome executable. Run the replay with both the bundle and JSON result paths. Set `INTUIT_VERIFY_STROKES=1` for the patched build to enforce one completed mark per sequence, all starting/coalesced samples, and immediate first-point ink in every scenario.

```powershell
node node_modules/vite/bin/vite.js build --config mobile/tests/interstroke/benchmark.config.mjs --configLoader native --outDir "<benchmark bundle directory>"
node mobile/tests/interstroke/replay.mjs "<benchmark bundle directory>" "<results.json>"
```

The benchmark bundles are local test artifacts. Use the regular mobile build for distribution.

## Verification

- The paired replay checked every completed outline, initial point and coalesced sample. The patched replay additionally checks that the first pen sample produced ink within the pointerdown task. SVG geometry hashes compare completed ink, including the tested pressure variation.
- The unit suite preserved the original 99 tests and added a first-sample ink test. TypeScript, ESLint and both production builds were run. The web build retains the [previously documented Next.js dependency advisory](PHASE_1_1_REVIEW.md#inherited-nextjs-deployment-advisory).
- The LAN diagnostics smoke test opened the real LAN URL in Playwright WebKit, verified event and render records, selected JSON over HTTP and received the named JSON download. The synthetic browser sessions did not contact a model API.

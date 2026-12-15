# Phase 1.2 drawing performance

## Baseline and measurement

The baseline was commit `8a19028` on `feature/mobile-foundation`, before changing the drawing code. Compared production mobile bundles in headless Chrome on Windows at 820 × 1180 CSS pixels and device pixel ratio 2, with fourfold DevTools CPU throttling. Each scenario ran twice. The test replayed 24 short pressure-sensitive strokes or one continuous stroke with up to 240 pointer moves and 720 ordered coalesced samples. It ran at 50%, 100% and 220% zoom with up to 420 pre-existing strokes. The benchmark used synthetic events for consistent timing and a separate trusted Chrome pointer sequence to exercise real capture.

The table reports the mean of the two runs. React commits are counted across the app during the drawing window. Sampled React DOM CPU includes event dispatch and reconciliation. Scheduler lateness measures when the replay's timers actually delivered their event compared with its 8 ms schedule. These are browser workload measurements. Pencil-to-pixel latency and iPad Safari frame rates need device measurements.

| Replay | Zoom | React commits | Sampled React DOM CPU (ms) | Scheduler p95 lateness (ms) |
| --- | ---: | ---: | ---: | ---: |
| 24 rapid strokes | 100% | 168 → 24 | 303 → 121 | 66 → 7 |
| Long stroke, empty page | 100% | 201 → 1 | 319 → 64 | 24 → 4 |
| Long stroke, 120 marks | 50% | 240 → 1 | 389 → 62 | 81 → 5 |
| Long stroke, 420 marks | 100% | 240 → 1 | 517 → 50 | 519 → 5 |
| Long stroke, 420 marks | 220% | 239–240 → 1 | 492 → 65 | 587 → 8 |

For the 420-mark case at 100%, the same 240-move replay finished in 2485 ms before and 1937 ms after. Sampled Perfect Freehand CPU in that case averaged 80 ms before and 65 ms after. The main reduction was React and app work around the stroke. The long-stroke animation-frame p95 stayed about 6 ms in this headless setup. The shadow-disabled control produced overlapping scheduler-lateness ranges across the baseline repetitions.

## Changes and verification

- **Live ink.** Pointer moves append all samples to the current stroke. A single pending animation frame updates only the active SVG ink path or highlighter line. Completing or cancelling the stroke clears the preview and cancels its pending callback. The committed drawing, node links and pinned replies stay in their existing React layers. [Animation frame scheduling](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)
- **Sampling and geometry.** Each event reads its coalesced list and SVG bounds once. The dispatched event supplies the sample when coalescing is absent or empty. Pressure, order, world coordinates, zoom scaling and the Perfect Freehand settings are preserved. All uninterrupted replay scenarios produced byte-identical completed SVG paths. [Coalesced pointer events](https://www.w3.org/TR/pointerevents3/#coalesced-events)
- **Pen and palm contacts.** In the baseline, a second touch could turn an active Pencil stroke into a pinch. The replay retained zero strokes in that sequence before and one after. Touch is ignored while the pen is in contact, and the pen takes over a touch-only gesture if the touch lands first. Lift the Pencil before intentional finger pinches. Touch-only pinch and pan still use the existing handler. A real pointer cancellation clears the preview without committing it. [Pointer capture and cancellation](https://www.w3.org/TR/pointerevents3/)
- **Rendering and styles.** The benchmark exercised the existing SVG renderer with increasing stroke counts. There are no backdrop filters in the drawing path. A 420-stroke control with overlay shadows disabled varied between repetitions. The patch retains the existing shadows, compositing and SVG renderer. Perfect Freehand still processes the full live stroke when painting it.
- **Regression checks.** All 99 unit tests passed, including the original 94 and five added for sample projection, pressure, contact arbitration and geometry. TypeScript, ESLint and both production builds passed. The web build passed on retry with the inherited Next.js advisory recorded in the [Phase 1.1 review](PHASE_1_1_REVIEW.md). Headless Chrome verified capture across an overlay, pen-first and touch-first contacts, cancellation before a preview frame, highlighter undo, erasing and file annotation. The mobile walkthrough covered zoom, lasso, pinned replies, nested nodes and imports. The production web smoke test verified tutor marks with intercepted requests.

## Physical iPad retest

Reload Safari at `http://192.168.3.13:5173/`. The existing Vite listener was verified to serve the patch. Use a spare canvas and draw a series of quick marks, then write continuously at 50%, 100% and 220% zoom. Repeat after the page has accumulated strokes. Compare response with Pencil and finger, rest your palm before and after lowering the Pencil, and lift the Pencil before a two-finger pinch. Check for a missing stroke, a line that remains after interruption, trailing ink, or changes in pressure.

If lag remains, record the iPad model, iPadOS version, Pencil model, zoom, approximate stroke count and whether a pinch, palm contact, scrolling or backgrounding preceded the stall. A Safari Web Inspector timeline or high-frame-rate video would help distinguish JS work, SVG painting and OS pointer cancellation. Verify the same sequences in Capacitor WKWebView on a physical iPad. Very long single strokes still rebuild their full Perfect Freehand outline per painted frame, and hardware performance validation remains open.

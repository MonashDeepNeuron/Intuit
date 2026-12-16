# Intuit
Intuit is an AI study app that makes you think instead of giving answers. Take handwritten notes on nested canvases while an AI tutor asks guiding questions, gives feedback, and walks you through mind-mapping concepts. Backed by learning science.

## Run Open Canvas locally

Open Canvas is a standalone Next.js app. Use Node.js 24 with npm, then run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). You can draw, erase, undo, zoom, pan, select with the lasso, and import images and PDFs without a Claude key. The dev server and production build fetch fonts from Google.

To enable Claude tutoring, create `.env.local` in the repository root and set `ANTHROPIC_API_KEY` to your key. Restart the dev server after editing the file. Git ignores `.env.local`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Required for Claude requests | Server-side API key. |
| `TUTOR_MODEL` | `claude-haiku-5-5` | Claude model ID. |
| `TUTOR_BUDGET_USD` | `2` | Estimated spend threshold for new tutor requests in the current server process. Set it to `0` to disable model calls. |

Voice uses the browser’s speech recognition and synthesis. Use Chrome or Safari for voice input. Microphone access requires localhost or HTTPS.

## Verify the app

```sh
npx next typegen
npx tsc --noEmit
npm run lint
npm test
npm run build
```

`next typegen` creates the route types needed by TypeScript on a fresh checkout. The unit tests cover stroke changes and imported-picture placement.

## Local demo data

Tutor requests send the visible canvas, any lasso close-up, the current stroke changes, and text from the session to Anthropic. Imported material visible on the canvas can appear in the snapshot. The app keeps the latest stroke change in one shared server slot, available through `/api/changes`, so keep the demo local and use sample material.

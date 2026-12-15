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

Tutor requests send the visible canvas, any lasso close-up, the current stroke changes, and text from the session to Anthropic. Imported material visible on the canvas can appear in the snapshot. The server keeps the latest stroke changes and page pictures per browser session in bounded process memory. The browser cookie scopes demo data. Keep the demo local and use sample material until shared authentication and privacy controls are in place.

## Mobile foundation

The Capacitor frontend shares the web canvas and runs an offline Mock Tutor. On Windows or macOS with Node.js 24:

```sh
npm ci
npm run mobile:dev
```

Open the local address printed by Vite. To build and preview the same static assets that Capacitor packages, run:

```sh
npm run mobile:build
npm run mobile:preview
```

Vite writes the static bundle to `dist-mobile/`. An offline build uses local assets, system fonts and typed tutor input. The Next.js web application continues to use its server routes and environment configuration. The mobile bundle contains no live tutor endpoint or API key.

On a Mac, follow the [iOS build guide](docs/mobile/IOS_BUILD_GUIDE.md) to generate the local iOS project and run the app in Xcode. For future Android testing with Android Studio and SDK 36, build the mobile assets, then run `npx cap add android` on first setup, `npx cap sync android` after changes and `npx cap open android` to open the project. Native project directories are generated locally during this phase.

See [App Store readiness](docs/mobile/APP_STORE_READINESS.md) for the physical iPad test matrix and the prerequisites for connecting a live backend or distributing a beta.

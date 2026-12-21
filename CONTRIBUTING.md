# Contributing to Wisp

Thanks for helping. Wisp is a small, client-only player, so changes are judged by three things: it keeps loading fast, it keeps working with untrusted data, and it says clearly why a stream won't play.

## Set up

Requires Node.js 22.12 or newer.

```sh
npm install
npm run dev          # dev server at http://localhost:5173
npm test             # unit tests (Vitest)
npm run build        # production build in dist/
npm run check:size   # run after a build: shell size budget and precache check
```

Please run test, build and check:size before opening a pull request. They are the checks a CI workflow would run.

## Where things live

- `src/lib/source.js`: works out what a link is (playlist, HLS, DASH, MPEG-TS, video, audio) from its first bytes.
- `src/lib/player.js`: the playback engine. It tries each source with each engine in turn and reports one simple status.
- `src/lib/tracks.js`, `subtitles.js`, `cast.js`: small pure modules for audio/subtitle tracks, SRT to WebVTT conversion and casting. They have unit tests and no UI.
- `src/components/`: the interface. `src/state.js` holds the shared signals.

## Adding a playback engine

Engines slot into the try-chain in `lib/player.js`:

1. Load the library with `lazyLoader(() => import('…'))`, like `loadDash` and `loadMpegts`. It must be a lazy chunk, never part of the first load.
2. Add its name to `ENGINES` and teach `engineOrder` when to choose it (a URL extension, or `item.prefer` set from sniffing in `actions.js`).
3. Write `playWithYourEngine(current)` next to `playWithHls`: guard against stale events (`attempt !== current`, instance identity), map its errors to our messages with a small exported function (see `dashErrorMessage`) and unit-test that function, and destroy the instance in `teardownEngine`.
4. Keep the chunk out of the service worker precache (`globIgnores` in `vite.config.js`). `npm run check:size` fails if it leaks in.

## Rules of the road

- **Untrusted data:** text from playlists, guides, subtitle files and stream metadata is cleaned with `cleanText` and rendered as text, never as HTML. Only `http(s)` URLs are accepted.
- **Size:** the app shell stays under 40 kB gzipped. Say in the PR if your change moves it.
- **Tests:** add a test that fails first, then the code. Logic that needs a real browser or stream can't be unit-tested here, so list how to try it by hand in the pull request.
- **Commits:** short imperative subjects in the style of `feat(player): …`, `fix(source): …`, `docs: …`.

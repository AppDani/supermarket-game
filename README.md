# Supermarket game

A phone-only business game for adults: start alone in a tiny corner shop and grow it, on a real clock that keeps running while you are away.

- Spec (approved): docs/spec.md
- Design notes and concept art: docs/design/

## First playable test (spec section 13)

Growth step 1 only: the tiny shop, alone, 8 products, as a 3D model you can turn (one finger) and zoom (pinch).
The question it answers: after leaving, do you want to come back and see what happened?

### Run it

```sh
npm install && npm run dev
```

Open the printed address on a phone (same Wi-Fi) or in a desktop browser with a 390px-wide phone view.
The game saves by itself in the browser (localStorage). To start over, clear the site data or go bankrupt and restart.

### Hidden skip-ahead

Press and hold the clock (top right) for about half a second. Choose +1 hour, +1 day or +1 week.
The shop then works out everything that happened, hour by hour, and shows the "While you were away" receipt.

### Other commands

```sh
npm test        # simulation unit tests (vitest)
npm run build   # type-check and build for GitHub Pages (base path /supermarket-game/)
npm run e2e     # plays the game in headless Chromium at 390x844 and saves screenshots (needs the dev server on port 5199)
```

### Code layout

- `src/sim/`: the shop simulation as plain functions (no rendering). Seeded and deterministic.
- `src/scene/shop.ts`: the three.js shop.
- `src/main.ts`: panels, HUD, receipts, saving.
- `tests/`: simulation tests. `e2e/play.mjs`: scripted playthrough.

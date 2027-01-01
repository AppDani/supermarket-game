# Supermarket game

A phone-only business game for adults: start alone in a tiny corner shop and grow it, on a real clock that keeps running while you are away.

- Spec (approved): docs/spec.md
- Design notes and concept art: docs/design/

## First playable test (spec section 13)

Growth step 1 only: the tiny shop, alone, 10 shelf spots (up to 18) and 18 products, as a fixed painted picture (no turning or zoom).
The question it answers: after leaving, do you want to come back and see what happened?

### Run it

```sh
npm install && npm run dev
```

Open the printed address on a phone (same Wi-Fi) or in a desktop browser with a 390px-wide phone view.
The game saves by itself in the browser (localStorage). To start over, clear the site data or go bankrupt and restart.

### Hidden skip-ahead

Press and hold the clock for about half a second. A small popover opens next to it: +1 hour, +1 day, +1 week, or pick a day and an hour ("Jump to tomorrow 07:00"). It never goes backwards.
The shop then works out everything that happened, hour by hour, and shows the "While you were away" receipt.

### What is in the game now

- Shelves: tap a spot, pick a product (filter chips Fresh, Dairy, Pantry, Home). Buy more spots (up to 18) with "+ Shelf spot"; they work from 07:00 the next morning.
- Orders: product cards with profit, stock, shelf life, delivery day and "Will last until"; "Repeat daily" sets up a repeat order (06:00, chosen days, skipped when cash is short).
- Stock (back room): where every product is (on sale, in boxes, no shelf yet, starts tomorrow) with the next step as a button, and its batches by expiry date. The oldest is sold first. Rules: `docs/spec.md`, section 18.
- Customer requests: each one shows where it stands and clears itself after a full day on the shelf.
- Staff (Shop tab): hire Tomás (cashier), Priya (stock clerk) and Gus (cleaner). Wages go with the weekly bills; what they do also happens while you are away. Rules and balance: `docs/spec.md`, section 15.
- Suppliers (Orders tab): Marta, Dex and Noor, each with their own prices, delivery times and way of bargaining. Crane's Market across the street (Shelves tab): compare prices. Rules and balance: `docs/spec.md`, section 16.
- Unpack everything from one supplier with one tap. "Get it now" for a fee, for orders and for changes to the shelves. The star at the top opens "Your reputation". Rules and balance: `docs/spec.md`, section 17.
- "Do this now" hint on the main screen.

### Other commands

```sh
npm test        # simulation unit tests (vitest); also run them with TZ=UTC, TZ=Asia/Jerusalem and TZ=America/New_York in front
npm run build   # type-check and build for GitHub Pages (base path /supermarket-game/)
npm run e2e     # plays the game in headless Chromium at 390x844 and saves screenshots (needs the dev server on port 5199)
```

### Code layout

- `src/sim/`: the shop simulation as plain functions (no rendering). Seeded and deterministic. Also `timejump.ts` (skip-ahead), `clock.ts` (every calendar date once), `goods.ts` (where each product is), `hints.ts`, `requests.ts`, `expiry.ts`, `staff.ts`, `suppliers.ts` (prices, bargaining, short deliveries), `rival.ts` (Crane's Market).
- `src/scene/view.ts`: the painted shop (picture, stock layers, people, chips, time of day). `src/scene/layout.ts`: the geometry (shelf regions, paths). `?debug=spots` draws it. `src/art/`: the painted pictures.
- `src/main.ts`: panels, HUD, receipts, saving.
- `tests/`: simulation tests. `e2e/play.mjs`: scripted playthrough.

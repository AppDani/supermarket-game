# Supermarket business game: spec for version 1 (approved 2026-12-29)

Approved by my owner on 2026-12-29. The game has no name yet; that comes with the design stage.

Lines marked **(you)** are what you told me. Everything else is my proposal, and approving the spec approves it. Change anything you like.

## 1. The idea

You open a tiny neighborhood market with little cash and nobody to help. **(you)** You decide everything: what to buy, what to sell, for how much, and when to grow. **(you)** The shop runs on a real clock, so it keeps trading when you close the game. **(you)** Every visit starts with the results of your last decisions.

- **For:** adults who like business and strategy. **(you)**
- **Teaches:** managing cash and profit, and why a busy shop can still go broke.
- **Later:** a chain across the city, then the whole city as a mayor with a business mind. **(you)**

**It fails if** it feels like homework, if it is only tapping chores, or if the player can't tell why they made or lost money.

## 2. Where and how it is played

- Phone only **(you)**, held upright, playable with one hand: tap, and drag to arrange shelves.
- The shop is a fixed painted picture seen from above at an angle: no turning, no zoom. **(you, 2026-12-30, replaces the turnable 3D shop of 2026-12-29)** The art is painted in the style of the approved game screen. People are flat painted figures. **(you, 2026-12-29)** Menus float over the shop as frosted-glass panels.
- Customers pay at a real counter with a real cashier, never a self-checkout machine. **(you, 2026-12-29)** At the start the cashier is you; later it can be a hire such as Tomás.
- Opens from a link. Adding it to the home screen makes it feel like an app.
- Most visits take 2 to 5 minutes, a few times a day. You can enter at any hour and there is always something to do. **(you)**

## 3. The clock

- One real day is one shop day. The shop shows the phone's own date and time.
- The shop is open 07:00 to 21:00. An hour is counted when it is over, so the closing at 21:00 is counted at 22:00.
- Each calendar date has one midnight, one 06:00, one 07:00 and one closing, also when the player travels or the clock changes (section 18).
- When you return, the game works out everything that happened while you were away, hour by hour, and shows a short report: sales, what ran out, what expired, bills paid, and what customers said.
- The very first visit works at any hour: a small opening event brings in about 10 customers, so nobody starts at a closed door.

## 4. The core loop

1. **Read** the report: what happened, and why.
2. **Decide:** prices, orders, tomorrow's shelves, which customer requests to accept.
3. **Work** in the shop, if you want to: serve, clean, unpack.
4. **Leave.** The shop lives with your decisions.
5. **Return** to the consequences.

| When you enter | What there is to do |
|---|---|
| Shop open | Serve customers, answer questions, change prices, handle surprises |
| Shop closed | Set tomorrow's shelves, order, bargain with suppliers, pay bills |
| Any time | Study the numbers, check the rival's prices, plan the next growth step |

## 5. The rules

**Shelves**
- You start with 10 shelf spots (two of them empty) and can buy more, up to 18. Each night you decide what goes on the shelves for tomorrow. **(you)** If you skip a night, the last plan stays.
- Extra shelf spots **(you, 2026-12-30)**: eight purchases, in order: $450, $700, $1,000, $1,400, $1,900, $2,500, $3,200, $4,000 (first guess, to tune). A new spot works from the next 07:00. You can only buy one with cash you have: it never takes you below $0. Old saves with 8 spots get 10 for free.
- Shelves refill from your back room while it has stock. Nothing is ordered for you. **(you)**

**Orders**
- You pay when you order. Fresh goods arrive the next morning; other goods take about 2 days. **(you)**
- Three suppliers: a reliable one, a cheap and slow one, and a local one with better quality at a higher price. You can bargain for a discount on bigger orders. Rules and numbers: section 16.
- Fresh food expires. Food past its date is thrown away, and you lose what you paid.

**Prices and customers**
- You set every price. Customers compare it with the usual price and with the rival across the street.
- Customers ask for products to be added, and ask questions. **(you)** Example: "Is this bread from today?" You pick an answer, and an honest one can cost a sale but earn trust.
- Requests are counted, so you can see whether one person or twenty want oat milk.
- Reputation, from 0 to 100, decides how many people come in. Full shelves, fair prices, a clean shop and kept promises raise it. Empty shelves cost it, also in a clean shop: when most of what customers wanted was missing, a day costs 4 points for that alone.

**Working alone**
- At the start you do everything yourself, from the finances to cleaning and taking out the garbage. **(you)**
- Physical work uses energy. You hold up to 100 points and regain 1 every 9 minutes of game time (also while the phone is away). Regain only happens below 100. Cleaning and garbage cost 10 each, unpacking 10 to 25 (section 17); serving a short rush of customers costs 20. When energy is too low the button says how many minutes until there is enough.
- Coffee: the coffee corner sells a coffee for $4. It gives +25 energy and can lift energy above 100, up to a maximum of 125. At most 4 coffees per shop day. It needs the cash (no overdraft) and uses no energy. The energy pill reads N/100, and N/125 while above 100.
- Old saves hold energy as 0 to 10; they are multiplied by 10 when loaded (marked by `energyScale: 100`).
- Thinking is free: prices, orders, shelves, reports and customer questions never use energy. That is why there is always something to do.
- A chore takes a few taps. Skipping it has a price: a dirty shop loses reputation, and unpacked goods can't be sold.
- When you serve in person you sell more and hear more. When you are away the shop still sells, but loses some customers at busy hours.

**Money**
- Bills come weekly: rent, electricity and, later, wages. **(bills while away: you)**
- A simple money page shows cash, profit, money tied up in stock, and the next bills.
- The bank offers one loan at a time, with the full cost shown before you accept.

**Surprises**
- About 2 or 3 a week, always with a choice: the fridge breaks, a delivery is late, the rival cuts prices, a heat wave sells out the water.

## 6. Growing

| Step | What changes | The lesson | Target pace |
|---|---|---|---|
| 1. Alone | Tiny shop, 8 products, all the work | Cash, prices, ordering on time | From day 1 |
| 2. First employees | Cashier, cleaner, stock clerk, each with a wage and a temperament | When to stop doing everything yourself | About day 5 |
| 3. Bigger shop | Up to 24 products, more customers, higher rent | Growth needs cash before it pays back | About day 14 |
| 4. Second branch | You win version 1 | When a business is ready to run without you | About day 30 to 35 |

**Winning:** open the second branch. **(you)** You need the money, a good reputation, and a shop that has made a profit with staff running it. Then you get a summary of your whole journey, and can keep running the shop.

**Losing:** **(you)** when cash drops below zero, the bank covers you with an overdraft that charges interest. You have 7 days to get back above zero. If you don't, the shop goes bankrupt, even while you are away. The game then shows the decisions that led there, and you can start again.

**Difficulty:** one level. The first days are forgiving, and each growth step adds pressure.

## 7. Starting numbers

These are a first guess to be tuned by playing. You start with $3,000.

| Product | You pay | Usual price | Sold on a good day | Lasts | Arrives |
|---|---|---|---|---|---|
| Bread | $1.40 | $2.50 | 70 | 2 days | Next morning |
| Milk | $1.30 | $2.00 | 60 | 7 days | Next morning |
| Eggs | $2.60 | $3.80 | 30 | 14 days | Next morning |
| Bananas | $0.90 | $1.60 | 40 | 4 days | Next morning |
| Water | $0.35 | $1.00 | 60 | Long | 2 days |
| Pasta | $0.80 | $1.60 | 25 | Long | 2 days |
| Coffee | $4.80 | $7.50 | 18 | Long | 2 days |
| Toilet paper | $3.60 | $5.40 | 20 | Long | 2 days |

Four more products to choose from **(you, 2026-12-29)**:

| Product | You pay | Usual price | Sold on a good day | Lasts | Arrives |
|---|---|---|---|---|---|
| Apples | $0.45 | $0.80 | 35 | 10 days | Next morning |
| Rice | $1.10 | $2.20 | 15 | Long | 2 days |
| Lactose-free milk | $1.90 | $2.90 | 15 | 10 days | Next morning |
| Cat food | $0.70 | $1.30 | 25 | Long | 2 days |

Six more products, 18 in all **(you, 2026-12-30)**:

| Product | You pay | Usual price | Sold on a good day | Lasts | Arrives |
|---|---|---|---|---|---|
| Tomatoes | $1.20 | $2.10 | 30 | 5 days | Next morning |
| Cheese | $3.40 | $5.20 | 18 | 14 days | Next morning |
| Orange juice | $1.60 | $2.60 | 25 | 7 days | Next morning |
| Chicken | $4.20 | $6.30 | 15 | 3 days | Next morning |
| Snacks | $0.90 | $1.80 | 40 | Long | 2 days |
| Dish soap | $1.30 | $2.40 | 12 | Long | 2 days |

Shelves and orders show the products in filter chips: Fresh, Dairy, Pantry, Home.

**Economy with more spots** (simulation, six seeds, a careful owner who orders 130% of a good day each night, shop held at a good-day level, days 8 to 30): 8 spots about $822 sales and $186 profit a day (the original $816 / $150 good day); 10 spots about $1,013 and $257; 14 spots about $1,261 and $365; 18 spots about $1,385 and $428. Each extra spot earns less than the one before it.

On a good day with the first 8 products about 90 customers spend about $816. After the goods, some waste, and rent ($700 a week) and electricity ($175 a week), about $150 is left. Sales below roughly half of that lose money.

## 8. Notifications

The game sends the player messages. **(you)** Only when something needs a decision:

- The shop went into overdraft, and how many days are left.
- A product sold out.
- A delivery arrived.

About 3 a day at most, none at night, and each kind can be turned off. On iPhone, the player must first add the game to the home screen and allow notifications.

## 9. People

All original, all adults, drawn and named in the design stage:

- You, the owner. You choose your name and the shop's name.
- Three supplier contacts, each with their own way of bargaining.
- Five regular customers with their own tastes and opinions.
- The banker, polite and exact.
- The rival across the street: Vic Crane, Crane's Market.
- A small group of people to hire.

**Tone:** grown-up, warm, a little dry. Real dilemmas, no baby talk, no flying coins.

## 10. Language, sound and saving

- **Language:** English first, built so Hebrew and right-to-left screens can be added later. **(you)** Prices in dollars.
- **Sound:** a door bell, a till, quiet shop noise. No voices. Off with one tap.
- **Saving:** automatic, on the phone, with an online backup, because iPhone browsers can erase a game that hasn't been opened for a week. No sign-up; the player gets a recovery code.

## 11. What is in version 1, and what is not

**In:** everything above.

**Not in version 1:** the city-wide chain, the mayor game, running two branches, Hebrew, computer and tablet, app stores, playing with others, ads or payments, alcohol and tobacco.

## 12. How to build it

| Way | Good | Bad |
|---|---|---|
| A. Everything on the phone | Simplest, no online service | No notifications when closed, and saves can be lost |
| **B. Game on the phone, small online helper (my pick, now with a painted shop picture)** | Notifications and backup work, and the game itself stays simple | One small service to set up and look after |
| C. Everything on a server, with accounts | Hard to cheat, ready for many players | Much more work, running costs, sign-up |

The shop is a painted picture shown in the phone browser with plain web pages (no 3D library), so the game stays small and fast to load. The picture is flat, so it cannot be turned.

With B, moving the phone's clock forward could cheat. That only spoils the player's own game, so I would accept it. I will show you the helper service and any cost, and set it up only with your OK.

## 13. The first playable test

Step 1 only: the tiny shop, alone, with 8 products, as a fixed painted picture (no turning or zoom), placeholder icons, and no notifications yet. It includes a hidden "skip ahead" button, so you can feel a week in a few minutes.

**The question it answers:** after leaving, do you want to come back and see what happened? If not, we fix that before building more.


## 14. Later additions

**Skip-ahead (test control) (you, 2026-12-30).** Press and hold the clock: a small popover opens next to it (the shop stays visible). It has +1 hour, +1 day, +1 week, and a time picker (day and hour) that shows what will happen ("Jump to tomorrow 07:00") before you confirm. It can never go backwards.

**Customer requests (you, 2026-12-30).** The list shows each request with how many customers asked and when, and where it stands: not stocked yet, ordered, delivered but in boxes, in the back room, planned for tomorrow, on the shelf, or "we do not sell this". Only requests with something left to do have an action (Order it, Stock it, Unpack it, Dismiss). A request clears itself once its product has been on the shelf, in stock, for a full day, and the list says how many sold since. The reputation rule for repeated requests is unchanged.

**Repeat orders (you, 2026-12-30).** Per product: an amount, a supplier, and the days (every day or chosen weekdays). The order is placed at 06:00 each shop day at the normal price, paid then, with the normal lead time (fresh next morning, others about 2 days). It also runs while you are away, hour by hour in the same way. No energy, no discount. If cash cannot pay for the whole order, that day's order is skipped (never an overdraft, never a partial order) and the report says so. You can pause, change or cancel at any time; changes start with the next 06:00 run. Reports list what standing orders bought and what they cost, and skipped runs. One standing order per product; one supplier for now.

**Expiry made visible (you, 2026-12-30).** Stock is kept in batches with an expiry time and the oldest batch is sold first. A batch that arrives at 07:00 and lasts N days is thrown out at 07:00 on day N, by the phone's clock, also across a clock change. Every product card shows its shelf life ("Lasts 4 days" or "Long life"); the Stock (back room) tab lists batches, soonest first, with badges for goods that expire today or tomorrow; ordering shows "Will last until <day>"; the hint on the main screen suggests lowering the price when a lot is about to expire; reports show what was thrown away and what it cost.

**Design pass 3: match the approved screen (owner, 2026-12-30).** The shop is a cut-away corner shop seen from the front-left: a dark facade with a glowing orange neon trim, a lit sign with the player's own shop name, big shop windows with a warm interior veil, a glossy floor that faintly mirrors the shop (best quality level only), warm light pools, a coffee corner with two machines and a lit cup sign, a lit Checkout sign, a glowing blue fridge, hanging and potted plants, a cashier in a green apron holding a paper bag, customers with bags, trees with fairy lights and neighbouring buildings with lit windows. A cheap bloom post effect makes the neon and lamps glow. Quality levels: 0 = bloom + floor reflection, 1 = no bloom or reflection (soft glow sprites instead), 2 = lightest (no shadows, 1x pixel ratio, no glow). The game drops a level on its own when the frame rate stays under 26 fps; `?q=high`, `?q=low`, `?q=lowest` pin a level for testing. Every panel, pill, tab bar, toast, popover and picker uses the same dark teal-navy glass with a soft inner light, orange primary and teal secondary buttons, and icons in circles. The customer question card shows a rounded 3D portrait, a "Customer" label, a speech bubble with a tail and full-width answers with a boxed icon and a chevron (orange first, teal second). Customer portraits are drawn at runtime from the same people models as the scene. The paper receipt for "while you were away" stays a paper receipt (owner decision).

**Design pass 4 (free 3D models).** The shop is 8.4 x 8.4 (nearly square) so it fills the phone width. People, fridges, plants, the cash register, baskets, trolleys and fruit stands are CC0 Kenney models (docs/credits.md), loaded lazily with a procedural fallback for people. Static props are merged per material. The clock and reputation chips sit in the top pills row. The customer question card shows two main answers and a smaller third.

**Design pass 5: painted shop, fixed view (owner, 2026-12-30).** Live 3D is gone (three.js and the Kenney models are removed; the script bundle went from 808 KB to 88 KB). The shop is a fixed painted picture (`src/art/shop-empty.webp` and `shop-full.webp`, the same shop and camera, 1170 x 1560). The picture fills the phone width above the bottom panel; its top, bottom and side edges fade into the dark navy background, so no seam shows. With a tall panel open the picture scales down and slides up so the shop floor stays visible (the shop front slides under the translucent panel); it moves smoothly. Each of the 18 shelf spots is a region (a skewed rectangle) of the picture. A spot shows the full picture through its region over the empty picture: empty, about half (lower half of the region) or full, crossfaded by stock level (under 4% of a good day empty, under 60% half, otherwise full). Spots not bought yet stay empty with a small lock (or a plus for the next one to buy). Each owned spot has a glowing ring and a product icon chip: amber normally, pulsing when low, red when sold out, dashed green when empty, dashed when it only starts at 07:00. Tapping a spot opens its shelf picker; the next spot to buy opens the buy step. Spots are bought in a fixed order spread round the shop. People are painted flat figures: the cashier stands behind the counter (the counter hides her legs); six customers walk in at the door, along the floor to a shelf, then to the counter, then out. They bob a little and flip left or right. People are drawn in front of or behind the long shelf, the island, the counter and the shop front by their position. The question card uses a painted face per customer (Ms. Okafor, and a fixed face for each other kind of customer; anyone new gets the next unused face). Time of day is a colour wash over the picture (open evening is the picture itself; morning and midday are lighter and cooler, closed hours are dark blue), with an Open or Closed sign on the door. A different shop name is drawn on a plate over the painted sign. Dirt, garbage bags and delivery boxes are small drawings on the floor and pavement. The quality levels (bloom, reflections) are gone with the 3D scene. `?debug=spots` draws the regions, standing points and paths over the picture. The art was made with Google Nano Banana 3 through the owner's Magnific plan; its licence is cleared by the owner (docs/credits.md); the Money tab says "Art made with AI."

**Design pass 6: polish (owner, 2026-12-30).** Shelf-spot markers are thinner and fainter: stocked spots show only a tiny dot, and the full ring with a 20 px product icon shows for spots that are low (pulsing), sold out (red ring), empty (dashed green plus), on the Shelves tab, or when a spot is picked; locked spots are a very small faint lock, and only the next buyable spot shows a plus. A tall panel is now at most 54% of the screen and the shop is scaled so it is at least about 340 px wide with the top of the door still visible. Time of day: morning is warm and light, midday is a cool daylight wash, late afternoon is the picture, closed hours are deep blue. All 18 product icons are redrawn in one style (navy outline of one weight, amber, teal, light teal and cream fills, one distinct shape per product, no red) on the same glass plate.

## Design pass 7

- With no panel open the painted shop is scaled to cover the free height between the pills and the tab bar (the outer 5% of each side may be cropped, the whole building stays visible) and sits on a blurred copy of itself, so there is no dark band, only a soft fade at the edges.
- Panels open scrolled to the top; `e2e/panels.mjs` checks that the first card of Orders, Stock, Shelves, Money and the picker starts at or below the panel top. (The cut-off first row seen earlier came from the test's own button clicks scrolling the panel.)
- The Open/Closed sign moved to the right of the door so it never covers a customer at the door.
- Icons: bananas (bunch of three), pasta (spaghetti bundle), chicken (drumstick), milk (cream carton) versus lactose-free (teal carton with a slashed-drop badge), simpler snacks and orange juice; chip plates are cream so navy outlines stay visible at 20 px.

## Design pass 8: a living shop you can look around

- **Look around.** One finger drags the painted picture, two fingers pinch (1x to 2x), double tap on the floor toggles 1x and 2x, the mouse wheel zooms and a mouse drag pans. At 1x the picture sits at its fit and does not move; zoomed in, it always covers the free area (no empty border). Everything (both pictures, the 18 stock regions, people, markers, Open sign, time-of-day wash) sits in one transformed layer so nothing drifts. Taps are converted through the transform; a drag is never a tap. A one-time hint ("Drag to look around, pinch to zoom") is remembered in the save (`panHint`). Pure maths in `src/scene/camera.ts` (tests in `tests/camera.test.ts`).
- **Sharper at 2x.** `shop-empty-hi.webp` and `shop-full-hi.webp` (1752 x 2336, from the same source art, about 410 and 480 KB) are only fetched the first time the picture is zoomed past 1.3x.
- **People move like people.** Walking bounce, side sway, squash and stretch in step with their speed, a soft shadow under the feet, facing the way they walk (smooth turn), their own speed and step phase, ease in and out, breathing while they wait.
- **The cashier is alive.** She is a sprite (not part of the painted pictures). She breathes and sways, nods her head (head and body are two layers cut at the neck), hops and tilts her head when somebody steps up to the till, and scans while they pay.
- **You walk around.** When a chore or the queue is done, the owner sprite walks from behind the counter to the dirt, the boxes, the queue or the door and back while the cashier layer is hidden. The chore itself resolves at once in the sim.

## Design pass 9: the owner walks with real frames (test)

- When the owner leaves the till for a chore she is drawn from a 12-frame walk cycle (`src/art/owner-walk.webp`, 2340 x 480, about 145 KB; frame data in `src/scene/walkcycle.ts`), cut from a green-screen video of her walking in place. The frame follows the distance walked (one cycle per 66 art units), so the feet keep pace with the floor; she walks at the speed that makes a cycle last about 1.2 s. Mirrored for the other direction. Customers keep the flat sprites with the bounce.
- The video, the extracted frames and the keyed frames are not in the repo. The scripts that made the sheet are in `scripts/walk-extract.mjs` (frames, headless Chromium), `walk-key.mjs` (chroma key with edge despill), `walk-loop.mjs` (loop point search: frames 38 to 83 match each other at a difference of 4.0 against 9.5 between neighbours) and `walk-sheet.mjs` (crop, scale, sheet).

## Cover shapes follow the painted objects (v14)
A person is hidden only by painted pixels of an object really in front of them. The long shelf, island and counter cover shapes are outlines traced on the painted silhouettes (`LONG_SHELF_OUTLINE`, `ISLAND_OUTLINE`, `COUNTER_OUTLINE`), not generous quads; their stock layers are clipped to the same outlines (whole copies stay under everybody for wall displays). The counter outline's top edge sits on the real back edge of the counter top so the cashier's body reaches it with no wall showing. The owner leaves the till along the corridor between island and counter (x 441). Checks: `tests/occluders.test.ts` (labelled floor/wall/object points) and `e2e/legs.mjs` (samples all people on all trips with real hit-testing).

## One look, one person (v15)
Customer looks (6) are drawn at most once at a time, walking in, browsing, queueing and walking out included. A customer who finds every look taken waits (drawing only) until one is free; rush customers wait in a counter. The person asking a question is always one of those drawn, and has the look of the portrait on the card (`ViewOpts.asking`). The scene never feeds back into the sim. Check: `e2e/looks.mjs`.

## Room for everybody (v16)
A customer with a question waits at their own spot (`ASK`, open floor right of the till), never in the line, and everyone else carries on; when the question is answered or dismissed they pay or leave like any customer. A look that is just walking out finishes leaving and comes in again. One person per stand (reserved when a shelf is picked; stands that share a piece of floor, the levels of a wall unit and the fridge bank, are one group); a customer with no free stand goes to the line or waits outside. The line holds at most 4 (`QUEUE_MAX`, 30 units apart); a browser keeps browsing while it is full. Rush customers still waiting for a look are dropped when the shop closes. Standing people are at least 26 units apart. Checks: `tests/stands.test.ts`, `e2e/looks.mjs`.

## Design pass 10: all six customers walk with real frames (test)

Each customer look has a 12-frame walk sheet (`src/art/people/<name>-walk.webp`, 12 frames side by side, 75 to 110 KB each, about 550 KB in all; sizes and anchors in the generated `src/scene/walksheets.ts`), cut from a 5 s green-screen video with the same pipeline as the owner's (`scripts/walk-build.mjs` drives `walk-extract`, `walk-key`, `walk-loop` and `walk-sheet`; per-person loop choice in `scripts/walk-people.json`; videos are not in the repo). The keyer clears holes (the open basket), unmixes soft edges, removes foot shadows and green spill. Sheets load one by one 2.5 s after the shop is on screen (never before first paint); until a sheet is ready, or if it fails to load or is blocked, that person keeps the old bounce and sway. While a customer moves the walk layer shows the frame that follows the distance walked (`cycleDist` per person: haddad 40 and okafor 44 take the shortest steps), mirrored for direction; no bounce or sway. On stopping, the step finishes to the calmest frame and the standing picture takes over at the same size and foot position. Shadow, breathing, queue behaviour and the one-look, one-stand, asker-aside rules are unchanged. `src/sim` and saves are untouched. Checks: `tests/walksheets.test.ts`, `e2e/walks.mjs` (frames change when walking, not when standing, blocked sheets), `e2e/fps.mjs`.

## Design pass 11: people keep a gap, a rush arrives one after another (test)

Drawing only (`src/sim`, saves and art unchanged). People going the same way keep at least `FOLLOW_GAP` (40 art units) behind the one ahead: within a lane (34 units wide), heading within 60 degrees of the same way, and moving (or waiting themselves), the one behind slows to the leader's speed plus what the gap allows, and waits a moment when it is closer than that; people going opposite ways ignore each other and pass. The owner never gives way, so her trips take exactly as long as in an empty shop (customers do give way to her). I must also be behind them along their way, so two people can never wait for each other; anyone held for 3 s ignores the rule for 1.5 s. A rush group is created at once (it holds looks and line places as before) but each person comes round the corner 1.5 to 3.4 s after the previous one (hidden until then, dropped when the shop closes), and nobody is put on top of someone still at the corner. The walk frame still follows the distance really walked, so a person who slows steps slower and a person who waits stands still; the walk layer hands over to the standing picture only after 0.9 s without moving (1.2 s while waiting for a gap), with some hysteresis on the speed, so a line that shuffles forward does not flick between the pictures. The loaded walk sheets are kept as `Image` objects: before, a sheet was fetched again for each new person drawn with it (the preloaded picture was garbage collected and dropped from the browser's memory cache), so a phone could download or decode it several times. Now each sheet is requested once. Checks: `e2e/flow.mjs` (5 simulated busy minutes with rushes, owner chores and an open question, three seeds: overlap time, nobody stands still, owner trip times, rush gaps, flicker, one request per sheet), shots with `e2e/v18.mjs`.

## 15. First employees (step 2 of growing)

**The lesson:** when to stop doing everything yourself, and that a wage has to earn itself back.

| Who | Job | Wage | What the wage buys |
|---|---|---|---|
| Tomás, friendly, good with regulars, a bit slow | Cashier | $420 a week, $60 a day | Serves the busy hours, also while you are away (`CASHIER_PEAK` 1.25: 0.88 with nobody at the till, about 1.5 when you serve the line yourself). Regulars like the shop a little more: reputation +0.5 a day (not on a day when most of what customers wanted was missing). |
| Priya, fast, organised, hates waste | Stock clerk | $280 a week, $40 a day (until 2027-01-01: $385, $55) | Unpacks deliveries as they arrive. Puts the oldest food in front: food on its last day sells 30% faster. Warns about food close to its date in the "Do this now" hint. |
| Gus, calm, steady, has seen many shops come and go | Cleaner | $245 a week, $35 a day | Takes away 10 points of dirt and of garbage per open hour. A shop that is clean all day draws 6% more people. |

Nobody orders, sets prices or plans shelves: those stay the player's job.

**Where it lives.** In the Shop tab, as a Staff row above the chores, because that is where the player does by hand the work that somebody could be hired for. The row opens a tall Staff panel (back button to the Shop tab). There is no sixth tab. The Money tab shows the wages and has a button to the same panel.

**Hiring.** From day 1, free, no energy, when the cash covers the first week's wage. Work starts at the next 07:00; until then it can be called off for nothing. The card says what the wage costs a day and how much more the shop has to sell to cover it (from the share of sales the shop really keeps).

**Wages.** By days worked, paid with the weekly bills and under the same overdraft rules. A wage is a cost on the day it is worked (day's profit, report, Money tab) and leaves the cash on payday, so the report's profit does not count it a second time. The next bills show the wages with the days that will be owed by then.

**Mood.** One number from 0 to 100, starting at 70. Full pace from 50 up, down to half pace at 0. Causes, looked at when the shop closes:
- Tomás: empty shelves (-5 or -9), customers left angry (-4 each, two at most), prices more than 15% above normal (-4), full shelves (+3).
- Priya: food thrown away (-5 or -9), hardly any thrown away (+3).
- Gus: starting in a very dirty shop (-20, once), quiet days (+2).
- Everybody: wages paid from the overdraft (-18), a colleague let go (-6), answers to their questions.

The card says the reason in words ("Food was thrown away on Thursday."). Under 20 at three closings in a row: three days' notice, shown on the card and in the report.

**Questions.** At most one a week per person and one open at a time, on the same card as the customers' questions, with two or three answers. Not answered by the next evening: it is settled without you, with no effect.

**Letting go.** Any time, with a confirm step. The days owed are paid at once, the reputation stays the same, the others' mood drops by 6, and the same person can be hired again after 7 days.

**Report.** "Your staff": one line each on what they did, with numbers. Tomás is credited only with people who bought something. Red is only for money lost: lost sales, goods thrown out, interest, a loss.

**Same rules for present and away.** Everything runs in the hourly step (`src/sim/staff.ts`, called from `engine.ts`), with the shop's own seed, so one long jump and hour by hour give the same result. Old saves load as they are, with nobody hired. A shop without staff plays as before there were employees, with one difference: a day with (nearly) empty shelves costs more reputation (next paragraph).

**Reputation at closing time** (`closeDay`). Points for the shelves (+1 full, -1 or -2 when more than 10% or 20% of the demand was missed), prices, floor, garbage, boxes and requests, from -4 to +3 a day, then Tomás. On a day when more than 60% of the demand was missed (`MOST_LOST`), the shelves cost 4 points and Tomás adds nothing. When hardly anything was sold (`BARE_LOST`, `BARE_UNITS`; also with nothing planned for the shelves), there is no point for fair prices either. So a clean shop with empty shelves loses 3 a day, and a dirty one 4. Days with stock count as before. The threshold is 60% and not 50% because a sensible player can miss about half of the demand in the first days. The report has one line for the whole period: how much, and the main reason.

**Balance** (`tests/staff-balance.test.ts`: a sensible player, 40 days, 8 seeds, hired on day 5; worth is cash, stock and the shelf spots bought, less the wages owed; average difference from the same shop with nobody hired):

| | Nobody | Tomás | Priya | Gus | All three |
|---|---|---|---|---|---|
| Player looks in 4 times a day | $26,049 | +$1,146 | +$290 | +$288 | +$2,132 |
| Player looks in twice a day | $21,657 | +$1,975 | +$101 | +$627 | +$2,971 |

These are the numbers with unpacking together (section 17), which makes Priya's job smaller: at her old wage of $385 she lost $269 and $473, so she now costs $280. The first wage is affordable on day 5. Tomás is ahead for good from day 10, Priya from day 21 to 30, Gus from day 14 to 16. In a weak shop, all three hired on day 3 lead to the overdraft around day 22; the same shop with nobody never gets there.

**In the picture.** Employees come in from the street at opening and walk out at closing. Tomás takes the till; the owner then stands in the coffee corner, starts chores from there and helps next to Tomás at a rush. Gus walks a cleaning round with stops and now and then takes a bag out. Priya fetches a box from outside for each delivery and brings it to a shelf; she always carries a box in her pictures, so she stands by the shelves between trips. They follow the customers' rules: walk, keep a gap, one person per stand. Drawing only: the scene never feeds back into the sim.

**Art.** Portrait, standing picture and 12-frame walk sheet per person (`scripts/still-art.mjs`, `scripts/walk-build.mjs`): Tomás 115 KB, Priya 92 KB, Gus 136 KB. Loaded only for who is hired, after the shop and the customers; the portraits also when the Staff panel is opened. If a file is missing, a plain grey figure with the name stands in.

**Turning round.** A person who turns shows the mirrored picture at once (never squeezed in between) and keeps that side for at least 0.35 s.

**Checks.** `e2e/turns.mjs` (every drawn frame: nobody narrower than 85%), `e2e/v20.mjs` (a week with empty shelves, shots), `e2e/staff.mjs` (hire, skip a week, wage bill, report, let go, old save), `e2e/staffshop.mjs` (the picture), `e2e/flow.mjs <url> staff` (gaps and stands with everybody at work), `e2e/v19.mjs` (shots).

**Counter.** The top edge of `COUNTER_OUTLINE` now follows the worktop, monitor and plant exactly; the stock layer uses `COUNTER_STOCK_OUTLINE`, which adds the snack box on the counter, so somebody behind the counter is also behind the box.

## 16. Suppliers and the rival

**The lesson:** the cheapest price is not always the best deal, and you don't have to win every price war.

| Who | Price against normal | Arrives | What to know |
|---|---|---|---|
| Marta, Hillside Wholesale | Normal; 4% off from $400, 7% from $800 | Fresh next morning, the rest in 2 days | Never late, never short |
| Dex, Dockside Discount | 18% less for goods that keep, 3% less for fresh food | Fresh on the second morning, the rest after 4 days | About 1 delivery in 4 comes 10 to 30% short; the missing goods are paid back when it arrives |
| Noor, Greenway Farms | 20% more | Next morning | Fresh and dairy only. Customers accept a price up to 12% higher without minding and buy 8% more of it |

An order goes to one supplier; each has its own basket. Every batch in stock knows its supplier, and the oldest is still sold first. Customers judge the batch that is sold next. A repeat order has a supplier too and pays the full listed price.

**Bargaining.** Free, no energy, for orders of $150 or more, once per supplier per shop day. The try is spent when you ask and is saved with the answer, the offer and the order, so a reload brings all of it back. Ask for 4, 8 or 12%. The answer is yes, a counter-offer to take or leave, or no. The deal holds that day for one order of at least 90% of the size you asked about. The volume discount and a bargained one do not add up: the better one counts.
- Marta: size of the order and regular business. A bold ask costs a little of the counter-offer, nothing else.
- Dex: often says yes to a bold ask. Every percent above 4 makes a short delivery 2 points more likely (12%: 41 in 100), and the screen says so before you ask and before you pay.
- Noor: low offers at first, good ones once you are a regular. Asking for 12% before that: no, and the relationship drops by 18 for some days.

**Relationship.** One number from 0 to 100 per supplier, starting at 50, shown as a word with its reason ("Annoyed. You asked for a big discount on good food."). Each shop day with an order brings it up (less the closer you are), five days without an order cool it down, annoyance passes by 3 a day. Repeat orders count.

**Crane's Market.** Vic Crane sells all 18 products at 88 to 108% of the usual price, to the nearest 5 cents. Every 3 days he changes about a third of them. His prices are not in the save: they follow from the shop's seed and the day (`cranePrice` in `src/sim/rival.ts`), so a reload, an old save and a long jump always agree. A price war (a surprise, next step) goes in there: keep days, products and factor in the save and apply them in `cranePrice`.
- Customers compare your price with the usual price and with his. Up to 4% of difference nobody notices. Beyond that each percent you are dearer sends 1.2% of the sales to him (at most 40%); a perfect reputation keeps 30% of those people, a clean shop 15%. Each percent you are cheaper wins 0.2% (at most 4%).
- **Where it lives.** In the Shelves tab, because that is where the prices are set: his price and what it does stand beside the price editor of each product, and a row on top opens "Crane's Market today" (his face, a remark, every product with both prices and the difference in words). A tap on a product there opens its price editor, and back returns to the list. No sixth tab.

**Report.** Short deliveries with what was missing and the money back, what bargaining saved on the orders since the last report (on top of the volume discount), and about how much went to Crane's Market because of the price, with the product that mattered most. None of it is red: the refund is not a loss, and the sales that went to Crane are an estimate the player may well accept.

**Saves.** All new fields are optional. Stock, orders and repeat orders without a supplier are Hillside's.

**Balance** (`tests/market-balance.test.ts`: the players of section 15, 40 days, 6 seeds; worth is cash, stock, goods on the way and shelf spots bought):

| Ordering by hand, against only Marta without bargaining | 4 visits a day | 2 visits a day |
|---|---|---|
| Only Marta | $32,022 | $26,400 |
| Only Marta, asks for 8% | +1.5% | +2.2% |
| Only Dex | -9.0% | -12.0% |
| Only Dex, asks for 12% | +4.2% | -0.2% |
| Marta for fresh food, Dex for the rest | -1.6% | -3.6% |
| Noor for fresh food, Dex for the rest, bargains with both | +9.3% | +8.7% |
| The same, and chooses its prices product by product | +13.3% | +12.6% |
| The same mix, but asks Noor for 12% every day | +0.3% | +0.2% |

By repeat order alone (no discounts at all), against only Marta: only Dex +4.3% / +3.1%, Noor for fresh food and Marta for the rest +1.8% / +2.8%, Noor for fresh food and Dex for the rest +5.1% / +4.6%. Dex was first planned 18% cheaper for everything; then Dex alone beat every mix (+14 to 16% by repeat order), so fresh food is only 3% cheaper.

Noor sells ten products. A shop with only those ten earns 3.0% less (4 visits) or 0.3% more (2 visits) with her than with Marta, and 12 to 15% more when it bargains with her.

| Prices, against always the usual price | By hand, 4 / 2 visits | Repeat orders, 4 / 2 visits |
|---|---|---|
| Chooses product by product | +3.6% / +4.4% | +2.1% / +2.4% |
| Matches Crane on everything | +0.9% / +1.0% | -0.5% / -0.5% |
| 5% under Crane on everything | +1.0% / +1.4% | -1.7% / -2.9% (one shop of six is below $0 for some hours on the day of the bills) |
| 15% under Crane on everything | -9.1% / -8.4% | -18.2% / -18.9% |

When this step was built, a player who buys only from Marta by repeat order and never bargains ended 2.0% (4 visits) and 1.8% (2 visits) below what the same player had before it. Hires still pay back (section 15), and three wages in the first week of a weak shop still lead to the overdraft around day 22.

**Art.** Four portraits of 256 px (40 KB in all, `scripts/still-art.mjs <name> face`), each loaded when a screen shows it. Nobody new walks around the shop.

**Checks.** `tests/suppliers.test.ts`, `tests/rival.test.ts`, `e2e/market.mjs` (played for real, with a save made on the live version before this step), `e2e/v21.mjs` (shots and layout at 390 and 360 px).

**After a playtest (2027-01-01).**
- The entrance of a panel plays when a panel or a tab opens or the player moves to another view in it (a shelf, another supplier, the talk, back). A change of amount, price, day or filter, an answer and the regular refresh redraw without it. The skip-ahead window follows the same rule.
- The bar at the bottom of a panel (order total, Shelves "Done") is solid; what scrolls under it fades out in the 16 px above it.
- Order cards: "$0.28 dearer" or "$0.86 cheaper" (than normal), "+$0.82 profit", and the arrival as "Fri 07:00" with the full sentence as its label. One line each at 360 px.
- One name everywhere the player reads it: repeat orders.
- `e2e/v22.mjs` checks all of this, the opacity on every frame for 400 ms after a tap, and takes the shots.

## 17. Unpack together, get it now, your reputation

**Unpacking together (the owner, 2027-01-01).** Deliveries in boxes are grouped by supplier: one row, one tap, everything from that supplier. 10 energy for one delivery, 20 for two, 25 for three or more (`unpackCost`). The row says how many deliveries, what is inside, what was missing and the energy. With too little energy nothing is unpacked. The hint, the request list and the reputation panel use the same action; a tap on the boxes in the picture opens that row. The number on the Shop tab counts rows, not deliveries.

**Get it now, for a fee (the owner, 2027-01-01).** Shop money only, never real money. The fee is 30% of the list price of the goods, at least $15 (`NOW_PCT`, `NOW_MIN`, `nowFee`).
- **A new order.** Beside "Pay", a quieter "Get it now" with the price and the fee apart. The goods are here at once, unpacked, at every supplier and every hour. Food is dated like that morning's delivery (after 21:00: the next morning's), so it never lasts longer than a normal one.
- **An order on the way.** The fee alone. A single run of a repeat order too; repeat orders never rush by themselves.
- Volume and bargained discounts count for the goods, never for the fee. The cash has to cover goods and fee, as for any order.
- Dex can come short with the same risk, goods and refund as without the fee. The fee counts only what came (but at least $15). The step before paying says so, and names goods that are on no shelf.
- **Shelves.** "Change the shelves now" for $25 (`SHELVES_NOW`) applies every waiting change, new spots included. Waiting for 07:00 stays free. What waits is always named. The button is there only while the shop is open and when something new would go on sale: not for products that only move or come off, not for an empty new spot, and not between 07:00 and 08:00, when the changes are going up anyway. A product without stock is named before paying.
- **A sold-out shelf** says "Sold out" on its tile and offers "Get more now": it opens Orders at that product with about what the rest of the day sells in the basket, or goes to the order on the way. It never buys.
- One step to confirm before every fee. For 450 ms after it opens, and after paying, no tap counts.
- The fee is a cost of that day, and one line in the next report, "Paid for getting things at once".

| 40 days, best way of each kind (`tests/atonce.test.ts`, 4 seeds) | Plans ahead | Always rushes | Plans, and rushes what sold out |
|---|---|---|---|
| 4 visits a day | $35,042 | $24,015 (-31%) | $35,106 (+0.2%) |
| 2 visits a day | $28,593 | $20,479 (-28%) | $29,357 (+2.7%) |
| 1 visit, at 20:00 | $22,393 | $18,863 (-16%) | $24,287 (+8.5%) |

At the first guess of 25%, always rushing was only 7% worse for one visit at 20:00, so it became 30%. Getting a sold-out best seller for the rest of a good day pays in 90% of 72 cases (six products, 09:00, 12:00 and 15:00), $12 on average. No loop earns money: 400 random orders with discounts and short deliveries always leave the shop poorer by at least the fee.

**Your reputation.** The star at the top is a button. Its panel (a view in the Shop tab, like Staff) shows:
- the value, and what it does to the number of customers (`repDraw`, the rule in `traffic`);
- "If you closed now": shelves, prices, floor, garbage, boxes, requests and Tomás with their points, and where a point is lost or missed what to do, with a button. Before 15 customers it says that the shelves and prices are too early to judge;
- the last closing, line by line, and the answers to customers and staff since then.

The closing and "If you closed now" are one function (`judgeDay`), so they cannot disagree. The closing saves its list (`repLast`), the answers go to `repSince`. Older saves have neither: the panel says the first list comes after the next closing. The rules for reputation did not change. Raised and lowered differ by sign and arrow; nothing there is red.

**Saves.** All new fields are optional. Priya in an older save: days worked until the shop is opened with the new version, also those while it was away, stay owed at $55; from then on a day costs $40. Her mood does not change.

**Checks.** `tests/atonce.test.ts`, `tests/repview.test.ts`, `tests/oldsaves.test.ts` (saves played on the live versions ca7ad0e and dd3f819, `e2e/fixtures/`), `e2e/v23.mjs` (all of it on the screen, and shots).

## 18. Where are my goods, and every date once

**Where are my goods (the owner, 2027-01-01).** Players thought that goods they had paid for were lost: they were in boxes, or had no shelf. The rules stay as they were; the game now says it (`src/sim/goods.ts`).
- **Stock tab.** Every product has its state in plain words and the next step as a button: "On sale now"; "In boxes" with "Unpack" (the same action and energy as in the Shop tab, for the whole supplier); "No shelf yet" with "Put on a shelf"; "Starts tomorrow 07:00" with the $25 change as an option. What needs something stands at the top. The number on the tab counts those products, and as before food that expires today or tomorrow. With Priya at work, boxes are her job and do not count.
- **"Put on a shelf"** takes an empty spot with one tap and says when it starts. Without an empty spot it opens the shelves to choose one. It never takes a product off by itself. For several products, one tap fills the empty spots, what spoils first goes first, and the rest gets "Choose a spot".
- **After unpacking** the message names what is on sale and what has no shelf, with the button.
- **Orders.** "No shelf yet" on the card, and after paying the same button. It never stops an order.
- **Report.** Waiting boxes (with the sales lost because of them) and goods without a shelf stand under the totals, with "Go to Stock". For goods without a shelf the lost sales are not known: customers do not miss what was never there.
- **"Do this now"** names goods without a shelf while a spot is empty.

**Every date once (the owner, 2027-01-01).** The shop follows the phone's clock, and that clock can jump. The save remembers the last date whose midnight, 06:00, 07:00 and closing were done (`GameState.clock`, `src/sim/clock.ts`).
- An hour that comes again (a flight west, the end of summer time) trades normally, but the rent, wages, repeat orders, shelf changes and the closing do not happen a second time. After a flight west the next opening can be two dates away; the panels then name the day.
- What the clock jumped over (a flight east, the start of summer time, also where the clock changes at midnight) is made up at the next hour, before the date changes.
- **A closing that was jumped over** counts the customers who really came that day. The hours that were jumped over have no customers, so they bring nothing and cost no reputation. A day without any customer leaves the reputation as it is.
- A date that was jumped over completely still has its wage day, its repeat orders and, if they are due, its bills.
- Food, the first day of staff, a notice and the start of a repeat order belong to a date, and are 07:00 (06:00) wherever the phone is. Deliveries on the way keep their real time of arrival.
- Older saves open unchanged and go on from the hour they stopped at, also when the update comes during a trip.
- A player who stays in one zone earns the same as before: 48 scripted shops are equal in every field until the clock changes. After that they differ by at most $179 after 120 days (under 0.3% of what the shop is worth), because food goes at 07:00 and no longer at 06:00 or 08:00.

**Checks.** `tests/goods.test.ts`, `tests/words.test.ts`, `tests/clock.test.ts` (six pairs of zones both ways, at every hour of a week, and seven zones with summer time), `e2e/v24.mjs` (the players' story, saves from dd3f819 and ab78d05, and a traveller). Run the tests in more than one zone: `TZ=America/New_York npm test`.

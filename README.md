# BotArena — a replayable duel arena for autonomous bots

Two bot strategies bid on delivery orders in sealed-bid duels. Watch a duel
live, replay a loss order by order from its seed, check the round-robin
leaderboard, and compare two versions of your bot on identical tasks.

## Open the app

Open `game/index.html` in desktop Chrome (double-click works — plain classic
scripts, no build step, no network requests, no external fonts), or serve the
folder: `python3 -m http.server -d game 8080` then visit localhost:8080.

## The duel

- Exactly 30 delivery orders; each needs 1–5 capacity units, ceiling 8–28 points.
- Each bot starts each half with 24 capacity units.
- Both bots submit one hidden integer bid, or pass. A bid is valid only above
  cost (3 points per unit), not above the ceiling, with enough capacity left.
- Lowest valid bid wins; **equal bids: seat 1 wins (fixed seat priority)**.
  No valid bid → the order goes to nobody.
- Winner spends the capacity and earns its bid minus its cost.
- The same 30 orders are played twice with seats swapped; higher total wins,
  equal totals draw. Same seed + same bots = identical log (seed + log hash
  are shown on the Arena and Replay screens).

## Screens

1. **Arena** — pick bot A, bot B and a seed; play / pause / step forward and
   back; both bids, winner, capacity left and running score per order.
2. **Replay** — reopen any finished duel from its seed, step every order,
   with the reason each order was won or lost and the seed + log hash large.
3. **Leaderboard** — round-robin of all built-in bots, each pair in both seat
   orders: W/D/L, league points (3 per win, 1 per draw), average score.
4. **Version comparison** — version X vs version Y against the same three
   opponents on the same seeds: score difference and every changed order.
5. **Developer** — the bot interface plus JSON export/import of a full duel
   log (import verifies the log hash; a tampered log is rejected).

## Bot interface — add your own bot

A bot is a JavaScript function that receives the visible state and returns an
integer bid, or `null` to pass:

```js
function myBotBid(state) {
  // state: { size, ceiling, cost, capacityLeft, ordersLeft,
  //          orderIndex, seat, random() }  // random() is seeded
  if (state.capacityLeft < state.size) return null;
  if (state.ceiling - state.cost < state.size) return null;
  return state.cost + 1; // lowest legal bid
}
BotArena.BOTS.push({ id: 'mine', name: 'Mine', tag: 'my bot',
                     color: '#ffffff', bid: myBotBid });
```

Add that to `game/engine.js` (or run it in the console) and the bot appears in
every screen, including the leaderboard and version comparison. Invalid bids
(at or below cost, above ceiling, or without capacity) count as a pass.

Built-in bots: **Sprint** (lowest legal bid, wins volume), **Marge** (only fat
orders, margin first), **Taktik** (conserves capacity early, harvests late
orders), **Taktik v1** (the old flat cost+2 version, for comparison) and
**Zufall-fix** (seeded pseudo-random). All deterministic.

## Develop / verify

- `node test.mjs` — objective self-test of the engine (determinism, bid /
  capacity / scoring rules, round-robin, comparison, export/import).
- `MAKEFUN_OUTPUT_DIR=out node main.ts` — writes `game/`, `screenshots/` and
  `dossier.json` to `out/` exactly as the grader run writes `/output`.

No libraries are used; the only vendored file is make.fun's own
`vendor/makefun-game.ts` for building `dossier.json`. MIT licensed (LICENSE).

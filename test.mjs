// Objective self-test: node test.mjs  (engine rules, determinism, league, compare, export)
import { createRequire } from 'node:module';
const BotArena = createRequire(import.meta.url)('./game/engine.js');
let pass = 0, total = 0;
const check = (name, ok) => { total++; if (ok) pass++; console.log((ok ? 'PASS ' : 'FAIL ') + name); };
const B = id => BotArena.botById(id);

// determinism
const d1 = BotArena.runDuel(B('taktik'), B('sprint'), 'arena-42');
const d2 = BotArena.runDuel(B('taktik'), B('sprint'), 'arena-42');
check('determinism: same seed+bots -> same hash', d1.hash === d2.hash && JSON.stringify(d1.rows) === JSON.stringify(d2.rows));
check('different seed -> different orders/hash', BotArena.runDuel(B('taktik'), B('sprint'), 'arena-43').hash !== d1.hash);
check('zufall-fix deterministic', BotArena.runDuel(B('zufall-fix'), B('marge'), 'z1').hash === BotArena.runDuel(B('zufall-fix'), B('marge'), 'z1').hash);

// order generation + rules over many seeds
let ordersOk = true, rulesOk = true, capOk = true, totalsOk = true, swapOk = true;
for (let s = 0; s < 40; s++) {
  const log = BotArena.runDuel(B('taktik'), B('zufall-fix'), 'seed-' + s);
  if (log.orders.length !== 30 || log.rows.length !== 60) ordersOk = false;
  for (const o of log.orders) if (o.size < 1 || o.size > 5 || o.ceiling < 8 || o.ceiling > 28) ordersOk = false;
  let sumA = 0, sumB = 0;
  for (const r of log.rows) {
    const valid = [r.bid1, r.bid2].map(b => b !== null && b > r.cost && b <= r.ceiling);
    if (r.winnerSeat === 0 && (valid[0] || valid[1])) rulesOk = false;
    if (r.winnerSeat > 0) {
      const wb = r.winnerSeat === 1 ? r.bid1 : r.bid2, lb = r.winnerSeat === 1 ? r.bid2 : r.bid1;
      if (!(wb > r.cost && wb <= r.ceiling)) rulesOk = false;
      if (lb !== null && wb > lb) rulesOk = false;               // lowest wins
      if (lb !== null && wb === lb && r.winnerSeat !== 1) rulesOk = false; // tie -> seat 1
      if (r.profit !== wb - r.cost) rulesOk = false;
    }
    if (r.cap1 < 0 || r.cap2 < 0 || r.cap1 > 24 || r.cap2 > 24) capOk = false;
    if (r.winner === log.botA) sumA += r.profit; else if (r.winner === log.botB) sumB += r.profit;
    const twin = log.rows[r.half === 1 ? r.index + 30 : r.index];
    if (twin.size !== r.size || twin.ceiling !== r.ceiling || twin.seat1 !== r.seat2) swapOk = false;
  }
  if (sumA !== log.totalA || sumB !== log.totalB) totalsOk = false;
  if ((log.totalA > log.totalB) !== (log.winner === log.botA) && log.totalA !== log.totalB) totalsOk = false;
}
check('30 orders size1-5 ceiling8-28, 60 rows', ordersOk);
check('bid validity / lowest wins / tie seat1 / profit=bid-cost', rulesOk);
check('capacity within 0..24', capOk);
check('totals = sum of profits, winner = higher total', totalsOk);
check('half2 = same orders, seats swapped', swapOk);

// capacity reset + invalid custom bots
const passBot = { id: 'pass', name: 'Pass', bid: () => null };
const cheatBot = { id: 'cheat', name: 'Cheat', bid: s => s.cost }; // bid == cost: invalid
const dc = BotArena.runDuel(cheatBot, passBot, 'arena-42');
check('invalid bid (==cost) and pass -> nobody wins, 0-0 draw', dc.totalA === 0 && dc.totalB === 0 && dc.winner === null);
const greedy = { id: 'greedy', name: 'Greedy', bid: s => s.cost + 1 };
const dg = BotArena.runDuel(greedy, passBot, 'arena-42');
check('capacity resets to 24 in half 2 (wins in both halves)', dg.rows.slice(0, 30).some(r => r.winner === 'greedy') && dg.rows.slice(30).some(r => r.winner === 'greedy'));

// leaderboard completeness
const board = BotArena.roundRobinLeaderboard('league-1');
const pairs = BotArena.BOTS.length * (BotArena.BOTS.length - 1) / 2;
check('round-robin: every pair both seat orders', board.duels.length === pairs * 2 && board.rows.every(r => r.duels === (BotArena.BOTS.length - 1) * 2));
check('league points = 3W + D, W+D+L = duels', board.rows.every(r => r.points === 3 * r.w + r.d && r.w + r.d + r.l === r.duels));
check('leaderboard sorted by points', board.rows.every((r, i) => i === 0 || board.rows[i - 1].points >= r.points));

// version comparison consistency
const opps = ['sprint', 'marge', 'zufall-fix'].map(B);
const cmp = BotArena.compareVersions(B('taktik-v1'), B('taktik'), opps, ['c-1', 'c-2', 'c-3']);
check('compare: 3 opponents, diff = totalY-totalX = sum diffs',
  cmp.results.length === 3 && cmp.diff === cmp.totalY - cmp.totalX &&
  cmp.diff === cmp.results.reduce((a, r) => a + r.diff, 0));
check('compare: changed orders really differ', cmp.changed.every(c => c.xWon !== c.yWon || c.xProfit !== c.yProfit));

// export / import roundtrip + tamper rejection
const json = BotArena.exportDuelLogJson(d1);
check('export/import roundtrip keeps hash', BotArena.importDuelLogJson(json).hash === d1.hash);
let tamperRejected = false;
try { BotArena.importDuelLogJson(json.replace('"totalA": ' + d1.totalA, '"totalA": ' + (d1.totalA + 1))); }
catch { tamperRejected = true; }
check('import rejects tampered log (hash mismatch)', tamperRejected);

// replay reasons explain every order (iteration 2)
check('every row has a win/lose reason', d1.rows.every(r => r.reason && r.reason.length > 10));
check('reason names out-of-capacity when it happens',
  d1.rows.some(r => r.reason.includes('out of capacity')));
check('taktik v2 beats v1 head-to-head on compare seeds', cmp.diff > 0);

// strength metric (reported, used for iteration): taktik avg score vs field, 30 seeds
let taktikScore = 0, taktikWins = 0, games = 0;
for (const opp of BotArena.BOTS.filter(b => b.id !== 'taktik'))
  for (let s = 0; s < 30; s++) {
    const log = BotArena.runDuel(B('taktik'), opp, 'strength-' + s);
    taktikScore += log.totalA; games++; if (log.winner === 'taktik') taktikWins++;
  }
console.log(`METRIC taktik avgScore=${(taktikScore / games).toFixed(2)} winRate=${(taktikWins / games * 100).toFixed(1)}% over ${games} duels`);
console.log(`SCORE ${pass}/${total}`);
process.exit(pass === total ? 0 : 1);

// BotArena engine: sealed-bid duel, deterministic bots, replay log + hash,
// round-robin leaderboard, version comparison, JSON export/import of duel logs.
// Bot interface: function botBid(state) -> integer bid | null (pass).
// state = { size, ceiling, cost, capacityLeft, ordersLeft, orderIndex, seat, random() }
'use strict';
var BotArena = (function () {
  var ORDERS_PER_DUEL = 30, START_CAPACITY = 24, COST_PER_UNIT = 3;
  // Fixed seat priority: on equal valid bids, SEAT 1 wins. Shown in the UI.
  var SEAT_PRIORITY = 1;

  function hashString(str) { // cyrb53 -> short hex, stable across runs/platforms
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < str.length; i++) {
      var ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return ('0000000' + (h2 >>> 0).toString(16)).slice(-8) + ('0000000' + (h1 >>> 0).toString(16)).slice(-8);
  }
  function seedToInt(seed) { return parseInt(hashString(String(seed)).slice(0, 8), 16) >>> 0; }
  function makeRng(seed) { // mulberry32, seeded PRNG
    var a = seedToInt(seed);
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function generateOrders(seed) { // exactly 30 orders, size 1-5, ceiling 8-28
    var rng = makeRng('orders:' + seed), orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++)
      orders.push({ size: 1 + Math.floor(rng() * 5), ceiling: 8 + Math.floor(rng() * 21) });
    return orders;
  }
  function isValidBid(bid, size, ceiling, capacityLeft) {
    return Number.isInteger(bid) && bid > COST_PER_UNIT * size && bid <= ceiling && capacityLeft >= size;
  }
  function clampBid(bid, state) {
    if (bid === null || bid === undefined) return null;
    bid = Math.round(bid);
    return isValidBid(bid, state.size, state.ceiling, state.capacityLeft) ? bid : null;
  }

  // ---- Built-in deterministic bots: botBid(state) -> bid | null (pass) ----
  function sprintBid(s) { return clampBid(s.cost + 1, s); } // lowest legal: win volume
  function margeBid(s) { // only fat orders, bids for margin per unit
    if (s.ceiling - s.cost < 2 * s.size) return null;
    return clampBid(Math.min(s.ceiling, s.cost + Math.ceil(2.2 * s.size)), s);
  }
  function taktikV1Bid(s) { return clampBid(s.cost + 2, s); } // old version: flat +2
  function taktikBid(s) { // v2: adapts to capacity + orders left.
    // Insight: profit per win is bid-cost, but capacity (24) is the scarce
    // resource vs 30 orders. Early low bids earn ~1-2 and burn capacity;
    // a conserved bot can bid the ceiling late, when the opponent is often
    // out of capacity or passing, and earn ceiling-cost per order.
    if (s.capacityLeft < s.size || s.ceiling <= s.cost) return null;
    if (s.ordersLeft <= 12) return clampBid(s.ceiling, s); // harvest phase
    if (s.ceiling - s.cost >= 12 && s.size <= 2) return clampBid(s.ceiling, s); // snatch fat small order
    return null; // conserve capacity while orders are plentiful
  }
  function zufallFixBid(s) { // seeded pseudo-random, deterministic per seed
    if (s.random() < 0.15) return null;
    var lo = s.cost + 1; if (lo > s.ceiling) return null;
    return clampBid(lo + Math.floor(s.random() * (s.ceiling - lo + 1)), s);
  }
  var BOTS = [
    { id: 'sprint', name: 'Sprint', tag: 'bids lowest legal, wins volume', color: '#ffd60a', bid: sprintBid },
    { id: 'marge', name: 'Marge', tag: 'only fat orders, margin first', color: '#ff5d8f', bid: margeBid },
    { id: 'taktik', name: 'Taktik', tag: 'adapts to capacity + orders left', color: '#2ee6a8', bid: taktikBid },
    { id: 'taktik-v1', name: 'Taktik v1', tag: 'old version, flat cost+2', color: '#7bd88f', bid: taktikV1Bid },
    { id: 'zufall-fix', name: 'Zufall-fix', tag: 'seeded pseudo-random', color: '#4cc9f0', bid: zufallFixBid }
  ];
  function botById(id) { for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i]; return null; }

  // One playing of the 30 orders. seat1Bot/seat2Bot are bot objects (or {id,name,bid}).
  function playHalf(orders, seat1Bot, seat2Bot, seed, half) {
    var cap = [START_CAPACITY, START_CAPACITY], score = [0, 0], rows = [];
    var rngs = [makeRng(seed + ':' + half + ':' + seat1Bot.id), makeRng(seed + ':' + half + ':' + seat2Bot.id)];
    var bots = [seat1Bot, seat2Bot];
    for (var i = 0; i < orders.length; i++) {
      var o = orders[i], cost = COST_PER_UNIT * o.size, bids = [null, null];
      for (var seat = 0; seat < 2; seat++) {
        var state = { size: o.size, ceiling: o.ceiling, cost: cost, capacityLeft: cap[seat],
          ordersLeft: orders.length - i, orderIndex: i, seat: seat + 1, random: rngs[seat] };
        var raw = null;
        try { raw = bots[seat].bid(state); } catch (e) { raw = null; }
        bids[seat] = isValidBid(raw, o.size, o.ceiling, cap[seat]) ? raw : null; // invalid = pass
      }
      var winner = -1, reason;
      var whyPass = function (seat) {
        return cap[seat] < o.size ? bots[seat].name + ' is out of capacity (' + cap[seat] + ' left, needs ' + o.size + ')'
          : o.ceiling <= cost ? bots[seat].name + ' cannot bid: ceiling ' + o.ceiling + ' is not above cost ' + cost
          : bots[seat].name + ' passed (saving capacity)';
      };
      if (bids[0] === null && bids[1] === null) reason = 'no valid bid — order goes to nobody (' + whyPass(0) + '; ' + whyPass(1) + ')';
      else if (bids[1] === null) { winner = 0; reason = whyPass(1) + ' — ' + bots[0].name + ' wins unopposed, earns bid − cost = ' + (bids[0] - cost); }
      else if (bids[0] === null) { winner = 1; reason = whyPass(0) + ' — ' + bots[1].name + ' wins unopposed, earns bid − cost = ' + (bids[1] - cost); }
      else if (bids[0] < bids[1]) { winner = 0; reason = 'lowest bid wins: ' + bids[0] + ' < ' + bids[1]; }
      else if (bids[1] < bids[0]) { winner = 1; reason = 'lowest bid wins: ' + bids[1] + ' < ' + bids[0]; }
      else { winner = SEAT_PRIORITY - 1; reason = 'equal bids ' + bids[0] + ' — fixed seat priority: seat ' + SEAT_PRIORITY + ' wins'; }
      var profit = 0;
      if (winner >= 0) { cap[winner] -= o.size; profit = bids[winner] - cost; score[winner] += profit; }
      rows.push({ half: half, index: i, size: o.size, ceiling: o.ceiling, cost: cost,
        seat1: bots[0].id, seat2: bots[1].id, bid1: bids[0], bid2: bids[1],
        winnerSeat: winner < 0 ? 0 : winner + 1, winner: winner < 0 ? null : bots[winner].id,
        profit: profit, cap1: cap[0], cap2: cap[1], score1: score[0], score2: score[1], reason: reason });
    }
    return { rows: rows, score: score, capLeft: cap };
  }

  // Full duel: same 30 orders twice, seats swapped, capacity reset to 24 each half.
  function runDuel(botA, botB, seed) {
    var orders = generateOrders(seed);
    var h1 = playHalf(orders, botA, botB, seed, 1); // A seat1, B seat2
    var h2 = playHalf(orders, botB, botA, seed, 2); // seats swapped
    var totalA = h1.score[0] + h2.score[1], totalB = h1.score[1] + h2.score[0];
    var log = { app: 'BotArena', version: 1, seed: String(seed), botA: botA.id, botB: botB.id,
      seatPriority: SEAT_PRIORITY, orders: orders, rows: h1.rows.concat(h2.rows),
      totalA: totalA, totalB: totalB,
      winner: totalA > totalB ? botA.id : (totalB > totalA ? botB.id : null) };
    log.hash = hashLog(log);
    return log;
  }
  function canonicalLog(log) {
    return JSON.stringify({ seed: log.seed, botA: log.botA, botB: log.botB, orders: log.orders,
      rows: log.rows.map(function (r) { return [r.half, r.index, r.bid1, r.bid2, r.winner, r.profit, r.cap1, r.cap2]; }),
      totalA: log.totalA, totalB: log.totalB });
  }
  function hashLog(log) { return hashString(canonicalLog(log)).slice(0, 10); }
  function exportDuelLogJson(log) { return JSON.stringify(log, null, 2); }
  function importDuelLogJson(text) { // parse + verify hash, returns log or throws
    var log = JSON.parse(text);
    if (!log || log.app !== 'BotArena' || !Array.isArray(log.rows) || log.rows.length !== 60)
      throw new Error('not a BotArena duel log (need 60 rows)');
    if (hashLog(log) !== log.hash) throw new Error('hash mismatch: log was changed');
    return log;
  }

  // Round-robin: every pair, both seat orders (each duel itself swaps seats per half).
  function roundRobinLeaderboard(seed) {
    var table = {};
    BOTS.forEach(function (b) { table[b.id] = { id: b.id, name: b.name, color: b.color, w: 0, d: 0, l: 0, points: 0, scoreSum: 0, duels: 0 }; });
    var duels = [];
    for (var i = 0; i < BOTS.length; i++) for (var j = i + 1; j < BOTS.length; j++) {
      [[BOTS[i], BOTS[j]], [BOTS[j], BOTS[i]]].forEach(function (pair, k) {
        var log = runDuel(pair[0], pair[1], seed + '-' + pair[0].id + '-vs-' + pair[1].id);
        duels.push(log);
        var A = table[pair[0].id], B = table[pair[1].id];
        A.duels++; B.duels++; A.scoreSum += log.totalA; B.scoreSum += log.totalB;
        if (log.winner === pair[0].id) { A.w++; B.l++; A.points += 3; }
        else if (log.winner === pair[1].id) { B.w++; A.l++; B.points += 3; }
        else { A.d++; B.d++; A.points += 1; B.points += 1; }
      });
    }
    var rows = Object.keys(table).map(function (k) { var r = table[k]; r.avgScore = r.duels ? r.scoreSum / r.duels : 0; return r; });
    rows.sort(function (a, b) { return b.points - a.points || b.avgScore - a.avgScore; });
    return { seed: String(seed), rows: rows, duels: duels };
  }

  // Version comparison: X and Y vs same 3 opponents, same seeds; list changed orders.
  function compareVersions(botX, botY, opponents, seeds) {
    var results = [], changed = [], totalX = 0, totalY = 0;
    opponents.forEach(function (opp, oi) {
      var seed = seeds[oi % seeds.length];
      var lx = runDuel(botX, opp, seed), ly = runDuel(botY, opp, seed);
      totalX += lx.totalA; totalY += ly.totalA;
      results.push({ opponent: opp.id, seed: seed, scoreX: lx.totalA, oppVsX: lx.totalB,
        scoreY: ly.totalA, oppVsY: ly.totalB, diff: ly.totalA - lx.totalA, hashX: lx.hash, hashY: ly.hash });
      for (var i = 0; i < 60; i++) {
        var rx = lx.rows[i], ry = ly.rows[i];
        var xWon = rx.winner === botX.id, yWon = ry.winner === botY.id;
        if (xWon !== yWon || (xWon && rx.profit !== ry.profit))
          changed.push({ opponent: opp.id, seed: seed, half: rx.half, index: rx.index, size: rx.size,
            ceiling: rx.ceiling, xBid: rx.half === 1 ? rx.bid1 : rx.bid2, yBid: ry.half === 1 ? ry.bid1 : ry.bid2,
            xWon: xWon, yWon: yWon, xProfit: xWon ? rx.profit : 0, yProfit: yWon ? ry.profit : 0 });
      }
    });
    return { botX: botX.id, botY: botY.id, results: results, changed: changed,
      totalX: totalX, totalY: totalY, diff: totalY - totalX };
  }

  return { ORDERS_PER_DUEL: ORDERS_PER_DUEL, START_CAPACITY: START_CAPACITY, COST_PER_UNIT: COST_PER_UNIT,
    SEAT_PRIORITY: SEAT_PRIORITY, BOTS: BOTS, botById: botById, makeRng: makeRng, generateOrders: generateOrders,
    isValidBid: isValidBid, runDuel: runDuel, hashLog: hashLog, exportDuelLogJson: exportDuelLogJson,
    importDuelLogJson: importDuelLogJson, roundRobinLeaderboard: roundRobinLeaderboard,
    compareVersions: compareVersions };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = BotArena;

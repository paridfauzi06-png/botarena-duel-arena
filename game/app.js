// BotArena screens: arena live duel, replayFromSeed, leaderboardScreen,
// compareVersionsScreen, developer exportDuelLog / importDuelLog.
'use strict';
var $ = function (id) { return document.getElementById(id); };
function fillBots(sel, value) {
  sel.innerHTML = BotArena.BOTS.map(function (b) {
    return '<option value="' + b.id + '"' + (b.id === value ? ' selected' : '') + '>' + b.name + ' — ' + b.tag + '</option>';
  }).join('');
}
['aBot','rA'].forEach(function (id) { fillBots($(id), 'taktik'); });
['bBot','rB'].forEach(function (id) { fillBots($(id), 'sprint'); });
fillBots($('xBot'), 'taktik-v1'); fillBots($('yBot'), 'taktik');
document.querySelectorAll('#tabs button').forEach(function (btn) {
  btn.onclick = function () {
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.remove('on'); });
    document.querySelectorAll('main section').forEach(function (s) { s.classList.remove('on'); });
    btn.classList.add('on'); $(btn.dataset.s).classList.add('on');
  };
});
function botName(id) { var b = BotArena.botById(id); return b ? b.name : id; }
function botColor(id) { var b = BotArena.botById(id); return b ? b.color : '#fff'; }

// ---- Arena live duel ----
var duel = null, step = 0, timer = null;
function newDuel() {
  duel = BotArena.runDuel(BotArena.botById($('aBot').value), BotArena.botById($('bBot').value), $('seed').value || 'arena-42');
  step = 0; stopPlay(); renderArena();
}
function totalsAt(log, upto) { // running totals for botA/botB after row `upto` (inclusive); -1 = start
  var a = 0, b = 0;
  for (var i = 0; i <= upto && i < log.rows.length; i++) {
    var r = log.rows[i];
    if (r.winner === log.botA) a += r.profit; else if (r.winner === log.botB) b += r.profit;
  }
  return [a, b];
}
function fighterHtml(log, botId, row, score, isWinner) {
  var seat = row ? (row.seat1 === botId ? 1 : 2) : (botId === log.botA ? 1 : 2);
  var bid = row ? (seat === 1 ? row.bid1 : row.bid2) : null;
  var cap = row ? (seat === 1 ? row.cap1 : row.cap2) : 24;
  return '<div class="name" style="color:' + botColor(botId) + '">' + botName(botId) + '</div>' +
    '<div class="meta">seat ' + seat + (seat === 1 ? ' · wins ties (fixed priority)' : '') + '</div>' +
    '<div class="score">' + score + '</div>' +
    '<div class="bid">bid: ' + (bid === null ? 'PASS' : bid) + (isWinner ? ' ✓ WINS +' + row.profit : '') + '</div>' +
    '<div class="meta">capacity left: <b>' + cap + ' / 24</b></div>' +
    '<div class="bar"><i style="width:' + (cap / 24 * 100) + '%;background:' + botColor(botId) + '"></i></div>';
}
function renderArena() {
  var row = step > 0 ? duel.rows[step - 1] : null;
  var t = totalsAt(duel, step - 1);
  $('arenaSeed').innerHTML = 'SEED <b>' + duel.seed + '</b> · LOG HASH <span class="hash">' + duel.hash + '</span>';
  $('orderCard').textContent = row
    ? 'ORDER ' + (row.index + 1) + '/30 · HALF ' + row.half + ' — size ' + row.size + ' units · ceiling ' + row.ceiling + ' pts · cost ' + row.cost
    : 'READY — press Play or Step. 30 orders, then seats swap and the same 30 replay.';
  $('halfInfo').textContent = row ? ('half ' + row.half + ' of 2 · order ' + step + '/60') : 'half 1 of 2';
  $('fightA').style.borderColor = botColor(duel.botA); $('fightB').style.borderColor = botColor(duel.botB);
  $('fightA').className = 'fighter' + (row && row.winner === duel.botA ? ' win' : '');
  $('fightB').className = 'fighter' + (row && row.winner === duel.botB ? ' win' : '');
  $('fightA').innerHTML = fighterHtml(duel, duel.botA, row, t[0], row && row.winner === duel.botA);
  $('fightB').innerHTML = fighterHtml(duel, duel.botB, row, t[1], row && row.winner === duel.botB);
  $('reason').textContent = step >= 60
    ? 'DUEL OVER: ' + botName(duel.botA) + ' ' + duel.totalA + ' — ' + duel.totalB + ' ' + botName(duel.botB) +
      (duel.winner ? ' · ' + botName(duel.winner) + ' WINS' : ' · DRAW')
    : (row ? row.reason : 'Both bots bid hidden; lowest valid bid wins.');
  $('strip').innerHTML = duel.rows.map(function (r, i) {
    var bg = i < step ? (r.winner ? botColor(r.winner) : '#555') : '#232c5c';
    return '<i class="' + (i === step - 1 ? 'cur' : '') + '" style="background:' + bg + '">' + (r.index + 1) + '</i>';
  }).join('');
}
function stopPlay() { if (timer) { clearInterval(timer); timer = null; $('playBtn').textContent = '▶ Play'; } }
$('newDuel').onclick = newDuel;
$('stepBtn').onclick = function () { stopPlay(); step = Math.min(60, step + 1); renderArena(); };
$('backBtn').onclick = function () { stopPlay(); step = Math.max(0, step - 1); renderArena(); };
$('endBtn').onclick = function () { stopPlay(); step = 60; renderArena(); };
$('playBtn').onclick = function () {
  if (timer) { stopPlay(); return; }
  if (step >= 60) step = 0;
  $('playBtn').textContent = '⏸ Pause';
  timer = setInterval(function () { step++; renderArena(); if (step >= 60) stopPlay(); }, 650);
};

// ---- Replay from seed ----
var replay = null;
function loadReplay(log) {
  replay = log || BotArena.runDuel(BotArena.botById($('rA').value), BotArena.botById($('rB').value), $('rSeed').value || 'arena-42');
  $('rSlider').value = 17; renderReplay();
}
function renderReplay() {
  var i = Number($('rSlider').value), r = replay.rows[i], t = totalsAt(replay, i);
  $('replaySeed').innerHTML = 'SEED <b>' + replay.seed + '</b><br>LOG HASH <span class="hash">' + replay.hash + '</span>';
  $('rOrder').textContent = 'REPLAY order ' + (i + 1) + '/60 · half ' + r.half + ' · order ' + (r.index + 1) + '/30 — size ' + r.size + ' · ceiling ' + r.ceiling + ' · cost ' + r.cost;
  $('rReason').textContent = 'WHY: ' + r.reason;
  $('rDetail').innerHTML =
    '<b style="color:' + botColor(r.seat1) + '">' + botName(r.seat1) + '</b> (seat 1, wins ties) bid <b>' +
    (r.bid1 === null ? 'PASS' : r.bid1) + '</b>, capacity left ' + r.cap1 + ' · ' +
    '<b style="color:' + botColor(r.seat2) + '">' + botName(r.seat2) + '</b> (seat 2) bid <b>' +
    (r.bid2 === null ? 'PASS' : r.bid2) + '</b>, capacity left ' + r.cap2 + '<br>' +
    'Running total: ' + botName(replay.botA) + ' <b>' + t[0] + '</b> — <b>' + t[1] + '</b> ' + botName(replay.botB) +
    ' · Final: ' + replay.totalA + ' — ' + replay.totalB +
    (replay.winner ? ' (' + botName(replay.winner) + ' wins)' : ' (draw)') +
    '<br>Same seed + same bots always rebuild this exact log — hash <span class="hash">' + replay.hash + '</span> proves it.';
}
$('loadReplay').onclick = function () { loadReplay(null); };
$('rSlider').oninput = renderReplay;
$('rStep').onclick = function () { $('rSlider').value = Math.min(59, Number($('rSlider').value) + 1); renderReplay(); };
$('rBack').onclick = function () { $('rSlider').value = Math.max(0, Number($('rSlider').value) - 1); renderReplay(); };

// ---- Leaderboard ----
function renderLeaderboard() {
  var board = BotArena.roundRobinLeaderboard($('boardSeed').value || 'league-1');
  $('boardOut').innerHTML = '<h2 style="font-size:40px;margin:10px 0">🏆 Round-robin leaderboard</h2>' +
    '<table><tr><th>#</th><th>Bot</th><th>W</th><th>D</th><th>L</th><th>League pts (3/1)</th><th>Avg score / duel</th></tr>' +
    board.rows.map(function (r, i) {
      return '<tr><td>' + (i + 1) + '</td><td style="color:' + r.color + ';font-weight:900;font-size:27px">' + r.name +
        '</td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l + '</td><td><b>' + r.points + '</b></td><td>' +
        r.avgScore.toFixed(1) + '</td></tr>';
    }).join('') + '</table><p class="small">' + board.duels.length + ' duels · seed ' + board.seed +
    ' · every pair both seat orders · deterministic: rerun gives the identical table.</p>';
}
$('runBoard').onclick = renderLeaderboard;

// ---- Version comparison ----
function renderCompare() {
  var x = BotArena.botById($('xBot').value), y = BotArena.botById($('yBot').value);
  var opps = BotArena.BOTS.filter(function (b) { return b.id !== x.id && b.id !== y.id; }).slice(0, 3);
  var base = $('cSeed').value || 'compare-7';
  var cmp = BotArena.compareVersions(x, y, opps, [base + '-1', base + '-2', base + '-3']);
  $('compareOut').innerHTML =
    '<h2 style="font-size:40px;margin:10px 0">' + x.name + ' → ' + y.name + ': ' +
    '<span style="color:' + (cmp.diff >= 0 ? '#2ee6a8' : '#ff5d8f') + '">' + (cmp.diff >= 0 ? '+' : '') + cmp.diff + ' pts</span></h2>' +
    '<table><tr><th>Opponent (same seed)</th><th>' + x.name + '</th><th>' + y.name + '</th><th>Difference</th></tr>' +
    cmp.results.map(function (r) {
      return '<tr><td><b>' + botName(r.opponent) + '</b> · seed ' + r.seed + '</td><td>' + r.scoreX + ' (opp ' + r.oppVsX +
        ')</td><td>' + r.scoreY + ' (opp ' + r.oppVsY + ')</td><td><b>' + (r.diff >= 0 ? '+' : '') + r.diff + '</b></td></tr>';
    }).join('') + '</table>' +
    '<h3 style="font-size:28px">Orders where the result changed (' + cmp.changed.length + ')</h3>' +
    '<table><tr><th>Vs</th><th>Half·Order</th><th>Size·Ceiling</th><th>' + x.name + ' bid → profit</th><th>' + y.name + ' bid → profit</th></tr>' +
    cmp.changed.slice(0, 24).map(function (c) {
      return '<tr><td>' + botName(c.opponent) + '</td><td>' + c.half + '·' + (c.index + 1) + '</td><td>' + c.size + '·' + c.ceiling +
        '</td><td>' + (c.xBid === null ? 'PASS' : c.xBid) + ' → ' + c.xProfit + '</td><td>' +
        (c.yBid === null ? 'PASS' : c.yBid) + ' → ' + c.yProfit + '</td></tr>';
    }).join('') + '</table>';
}
$('runCompare').onclick = renderCompare;

// ---- Developer export / import ----
$('exportBtn').onclick = function () {
  $('logJson').value = BotArena.exportDuelLogJson(duel);
  $('devMsg').textContent = 'Exported seed ' + duel.seed + ' · hash ' + duel.hash;
};
$('importBtn').onclick = function () {
  try {
    var log = BotArena.importDuelLogJson($('logJson').value);
    $('devMsg').textContent = '✓ Hash verified: ' + log.hash + ' — opened in Replay';
    loadReplay(log);
    document.querySelector('[data-s="replay"]').click();
  } catch (e) { $('devMsg').textContent = '✗ Import rejected: ' + e.message; }
};

newDuel(); step = 22; renderArena(); loadReplay(null); renderLeaderboard(); renderCompare();

#!/usr/bin/env python3
"""Render screenshots/ PNGs from real engine data (node runs game/engine.js).
No headless browser in this environment, so these mirror the app's screens
pixel-layout with PIL, using the exact duel/leaderboard/compare data the
app itself computes for the same seeds."""
import json, subprocess, os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.abspath(__file__))
JS = """
const BA=require('./game/engine.js'); const B=id=>BA.botById(id);
const duel=BA.runDuel(B('taktik'),B('sprint'),'arena-42');
const board=BA.roundRobinLeaderboard('league-1');
const cmp=BA.compareVersions(B('taktik-v1'),B('taktik'),
  ['sprint','marge','zufall-fix'].map(B),['compare-7-1','compare-7-2','compare-7-3']);
console.log(JSON.stringify({duel,board:{rows:board.rows,duels:board.duels.length,seed:board.seed},cmp}));
"""
data = json.loads(subprocess.check_output(['node', '-e', JS], cwd=ROOT))
duel, board, cmp_ = data['duel'], data['board'], data['cmp']
NAMES = {'taktik': 'Taktik', 'sprint': 'Sprint', 'marge': 'Marge',
         'taktik-v1': 'Taktik v1', 'zufall-fix': 'Zufall-fix'}
COLORS = {'taktik': '#2ee6a8', 'sprint': '#ffd60a', 'marge': '#ff5d8f',
          'taktik-v1': '#7bd88f', 'zufall-fix': '#4cc9f0'}
BG, CARD, LINE, TXT, MUT, YEL = '#0b1026', '#141b3d', '#2b3770', '#f4f6ff', '#aeb8e8', '#ffd60a'
FD = '/usr/share/fonts/truetype/dejavu/'
def F(sz, mono=False): return ImageFont.truetype(FD + ('DejaVuSansMono-Bold.ttf' if mono else 'DejaVuSans-Bold.ttf'), sz)
def canvas(tab):
    im = Image.new('RGB', (1280, 800), BG); d = ImageDraw.Draw(im)
    d.text((36, 22), 'BOT', font=F(58), fill=TXT); d.text((172, 22), 'ARENA', font=F(58), fill=YEL)
    tabs = ['Arena', 'Replay', 'Leaderboard', 'Version compare', 'Developer']
    x = 430
    for t in tabs:
        w = d.textlength(t, font=F(20)) + 30
        d.rounded_rectangle([x, 30, x + w, 78], 12, fill=YEL if t == tab else '#1b2450',
                            outline=YEL if t == tab else '#39458c', width=3)
        d.text((x + 15, 42), t, font=F(20), fill='#111' if t == tab else TXT); x += w + 10
    return im, d
def wrap(d, text, font, maxw):
    words, lines, cur = text.split(), [], ''
    for w in words:
        if d.textlength(cur + ' ' + w, font=font) > maxw and cur: lines.append(cur); cur = w
        else: cur = (cur + ' ' + w).strip()
    if cur: lines.append(cur)
    return lines

# ---- 1 arena (cover): duel at step 22, seed+hash readable ----
r = duel['rows'][21]
im, d = canvas('Arena')
d.text((36, 100), f"SEED {duel['seed']}  ·  LOG HASH {duel['hash']}", font=F(40), fill=TXT)
d.rounded_rectangle([36, 156, 1244, 216], 16, fill=YEL)
d.text((56, 170), f"ORDER {r['index']+1}/30 · HALF {r['half']} — size {r['size']} units · ceiling {r['ceiling']} pts · cost {r['cost']}",
       font=F(30), fill='#111')
for i, (bot, bid, cap, score) in enumerate([
        (r['seat1'], r['bid1'], r['cap1'], r['score1']), (r['seat2'], r['bid2'], r['cap2'], r['score2'])]):
    x = 36 if i == 0 else 672
    win = r['winner'] == bot
    d.rounded_rectangle([x, 236, x + 572, 560], 22, fill='#101736',
                        outline='#2ee6a8' if win else COLORS[bot], width=7 if win else 4)
    d.text((x + 28, 256), NAMES[bot], font=F(46), fill=COLORS[bot])
    d.text((x + 28, 312), f"seat {i+1}" + (' · wins ties (fixed priority)' if i == 0 else ''), font=F(20), fill=MUT)
    d.text((x + 28, 340), str(score), font=F(110), fill=TXT)
    d.text((x + 28, 462), 'bid: ' + ('PASS' if bid is None else str(bid)) + (f"  ✓ WINS +{r['profit']}" if win else ''),
           font=F(36), fill='#2ee6a8' if win else TXT)
    d.text((x + 28, 508), f'capacity left: {cap} / 24', font=F(22), fill=MUT)
    d.rounded_rectangle([x + 28, 538, x + 544, 556], 9, fill='#232c5c')
    if cap: d.rounded_rectangle([x + 28, 538, x + 28 + 516 * cap // 24, 556], 9, fill=COLORS[bot])
d.text((612, 360), 'VS', font=F(52), fill=YEL)
y = 580
for line in wrap(d, r['reason'], F(27), 1200):
    d.text((36, y), line, font=F(27), fill='#2ee6a8'); y += 36
for i, row in enumerate(duel['rows']):
    x, yy = 36 + (i % 30) * 41, 672 + (i // 30) * 44
    fill = COLORS[row['winner']] if i < 22 and row['winner'] else ('#555577' if i < 22 else '#232c5c')
    d.rounded_rectangle([x, yy, x + 34, yy + 34], 7, fill=fill,
                        outline='#fff' if i == 21 else None, width=4 if i == 21 else 1)
    d.text((x + 6, yy + 7), str(row['index'] + 1), font=F(15), fill='#111')
im.save(f'{ROOT}/screenshots/1-arena.png', optimize=True)

# ---- 2 replay: seed+hash ~56px ----
im, d = canvas('Replay')
d.text((36, 104), f"SEED {duel['seed']}", font=F(56), fill=TXT)
d.text((36, 172), 'LOG HASH ', font=F(56), fill=TXT)
d.text((36 + d.textlength('LOG HASH ', font=F(56)), 172), duel['hash'], font=F(56, mono=True), fill='#2ee6a8')
d.rounded_rectangle([36, 256, 1244, 286], 14, fill='#232c5c')
d.ellipse([36 + 1208 * 21 // 59 - 16, 248, 36 + 1208 * 21 // 59 + 16, 294], fill=YEL)
d.rounded_rectangle([36, 312, 1244, 372], 16, fill=YEL)
d.text((56, 326), f"REPLAY order 22/60 · half {r['half']} · order {r['index']+1}/30 — size {r['size']} · ceiling {r['ceiling']} · cost {r['cost']}",
       font=F(28), fill='#111')
y = 396
for line in wrap(d, 'WHY: ' + r['reason'], F(32), 1200):
    d.text((36, y), line, font=F(32), fill='#2ee6a8'); y += 44
lines = [f"{NAMES[r['seat1']]} (seat 1, wins ties) bid {r['bid1']}, capacity left {r['cap1']}",
         f"{NAMES[r['seat2']]} (seat 2) bid {'PASS' if r['bid2'] is None else r['bid2']}, capacity left {r['cap2']}",
         f"Running total: {NAMES[duel['botA']]} {r['score1']} — {r['score2']} {NAMES[duel['botB']]}",
         f"Final: {duel['totalA']} — {duel['totalB']}  ({NAMES[duel['winner']]} wins)",
         'Same seed + same bots = identical log. The hash proves it.']
for line in lines:
    d.text((36, y + 14), line, font=F(30), fill=TXT); y += 48
im.save(f'{ROOT}/screenshots/2-replay.png', optimize=True)

# ---- 3 leaderboard ----
im, d = canvas('Leaderboard')
d.text((36, 104), 'Round-robin leaderboard', font=F(46), fill=TXT)
d.text((36, 164), f"{board['duels']} duels · seed {board['seed']} · every pair both seat orders · win 3 pts, draw 1",
       font=F(23), fill=MUT)
cols = [(36, '#'), (110, 'BOT'), (520, 'W'), (610, 'D'), (700, 'L'), (800, 'LEAGUE PTS'), (1010, 'AVG SCORE')]
for x, t in cols: d.text((x, 216), t, font=F(20), fill=MUT)
y = 256
for i, row in enumerate(board['rows']):
    d.rounded_rectangle([36, y, 1244, y + 84], 16, fill=CARD, outline=LINE, width=3)
    d.text((56, y + 18), str(i + 1), font=F(40), fill=TXT)
    d.text((110, y + 16), row['name'], font=F(42), fill=COLORS[row['id']])
    for x, v in [(520, row['w']), (610, row['d']), (700, row['l']), (830, row['points'])]:
        d.text((x, y + 18), str(v), font=F(40), fill=TXT)
    d.text((1010, y + 18), f"{row['avgScore']:.1f}", font=F(40), fill=YEL)
    y += 100
im.save(f'{ROOT}/screenshots/3-leaderboard.png', optimize=True)

# ---- 4 version comparison + developer strip ----
im, d = canvas('Version compare')
d.text((36, 104), f"Taktik v1 → Taktik:  +{cmp_['diff']} pts", font=F(54), fill='#2ee6a8')
d.text((36, 172), 'Same 3 opponents, same seeds — only the bot version changes.', font=F(25), fill=MUT)
y = 222
for res in cmp_['results']:
    d.rounded_rectangle([36, y, 1244, y + 66], 14, fill=CARD, outline=LINE, width=3)
    d.text((56, y + 14), f"vs {NAMES[res['opponent']]} · seed {res['seed']}", font=F(28), fill=TXT)
    d.text((620, y + 14), f"v1 {res['scoreX']}", font=F(28), fill=MUT)
    d.text((800, y + 14), f"v2 {res['scoreY']}", font=F(28), fill='#2ee6a8')
    d.text((1010, y + 14), f"+{res['diff']}", font=F(28), fill=YEL)
    y += 80
d.text((36, y + 8), f"Orders where the result changed ({len(cmp_['changed'])}):", font=F(28), fill=TXT); y += 52
for c in sorted(cmp_['changed'], key=lambda c:-(c['yProfit']-c['xProfit']))[:4]:
    d.text((56, y), f"vs {NAMES[c['opponent']]} half {c['half']} order {c['index']+1} size {c['size']} ceiling {c['ceiling']}: "
           f"v1 bid {'PASS' if c['xBid'] is None else c['xBid']} → +{c['xProfit']}   v2 bid {'PASS' if c['yBid'] is None else c['yBid']} → +{c['yProfit']}",
           font=F(23), fill=MUT); y += 36
d.rounded_rectangle([36, 706, 1244, 772], 14, fill='#1b2450', outline=YEL, width=3)
d.text((56, 722), 'Developer: botBid(state) → bid | null · JSON export/import of duel log, hash verified ✓',
       font=F(23), fill=TXT)
im.save(f'{ROOT}/screenshots/4-compare.png', optimize=True)
print('screenshots written; duel hash', duel['hash'], 'compare diff', cmp_['diff'])

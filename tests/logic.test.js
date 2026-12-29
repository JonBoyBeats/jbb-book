// Run with:  node tests/logic.test.js
const assert = require('assert');
const L = require('../js/logic.js');

const K = 1000;
const slate = {
  allotment: 1000 * K, minBet: 100 * K,
  games: {
    a: { espnId: '1', awayAbbr: 'IU', homeAbbr: 'BYU', kickoff: '2026-12-19T01:00:00Z', spread: -1.5, total: 44.5 },
    b: { espnId: '2', awayAbbr: 'IOWA', homeAbbr: 'TENN', kickoff: '2026-12-19T17:00:00Z', spread: -4, total: 40 },
    c: { espnId: '3', awayAbbr: 'BOIS', homeAbbr: 'TEX', kickoff: '2026-12-19T20:30:00Z', spread: -18.5, total: 51.5 }
  }
};
const ev = (away, home, state) => ({ awayScore: away, homeScore: home, state, detail: '' });
const leg = (gameId, market, side) => ({ gameId, market, side });
const bet = (type, stake, legs, extra) => Object.assign({ playerId: 'p1', type, stake, legs }, extra);

// labels
assert.strictEqual(L.legLabel(leg('a', 'spread', 'away'), slate.games.a), 'IU +1.5');
assert.strictEqual(L.legLabel(leg('a', 'spread', 'home'), slate.games.a), 'BYU -1.5');
assert.strictEqual(L.legLabel(leg('a', 'total', 'under'), slate.games.a), 'Under 44.5');

// straight bets: $200K win returns $400K, loss returns 0
let live = { 1: ev(20, 24, 'post') }; // BYU by 4, 44 points
let g = L.gradeBet(bet('straight', 200 * K, [leg('a', 'spread', 'home')]), slate, live);
assert.deepStrictEqual([g.status, g.ret], ['won', 400 * K]);
g = L.gradeBet(bet('straight', 200 * K, [leg('a', 'spread', 'away')]), slate, live);
assert.deepStrictEqual([g.status, g.ret], ['lost', 0]);
g = L.gradeBet(bet('straight', 200 * K, [leg('a', 'total', 'under')]), slate, live);
assert.deepStrictEqual([g.status, g.ret], ['won', 400 * K]);

// push returns the stake (TENN -4 wins by exactly 4; total 40 lands on 40)
live = { 2: ev(18, 22, 'post') };
g = L.gradeBet(bet('straight', 200 * K, [leg('b', 'spread', 'home')]), slate, live);
assert.deepStrictEqual([g.status, g.ret, g.needsReview], ['push', 200 * K, false]);
g = L.gradeBet(bet('straight', 200 * K, [leg('b', 'total', 'over')]), slate, live);
assert.deepStrictEqual([g.status, g.ret], ['push', 200 * K]);

// parlays: 2-leg $100K returns $400K, 3-leg returns $700K
live = { 1: ev(20, 24, 'post'), 2: ev(10, 30, 'post'), 3: ev(7, 40, 'post') };
g = L.gradeBet(bet('parlay', 100 * K, [leg('a', 'spread', 'home'), leg('b', 'spread', 'home')]), slate, live);
assert.deepStrictEqual([g.status, g.ret], ['won', 400 * K]);
g = L.gradeBet(bet('parlay', 100 * K, [leg('a', 'spread', 'home'), leg('b', 'spread', 'home'), leg('c', 'spread', 'home')]), slate, live);
assert.deepStrictEqual([g.status, g.ret], ['won', 700 * K]);
// one losing leg kills it, even before the other games finish
live = { 1: ev(30, 24, 'post') };
g = L.gradeBet(bet('parlay', 100 * K, [leg('a', 'spread', 'home'), leg('b', 'spread', 'home')]), slate, live);
assert.deepStrictEqual([g.status, g.ret, g.value], ['lost', 0, 0]);

// pushed parlay leg: drops to the smaller bet and is flagged for Jon
live = { 1: ev(20, 24, 'post'), 2: ev(18, 22, 'post'), 3: ev(7, 40, 'post') };
let p3 = bet('parlay', 100 * K, [leg('a', 'spread', 'home'), leg('b', 'spread', 'home'), leg('c', 'spread', 'home')]);
g = L.gradeBet(p3, slate, live);
assert.deepStrictEqual([g.status, g.ret, g.needsReview], ['won', 400 * K, true]); // pays as a 2-leg
let p2 = bet('parlay', 100 * K, [leg('a', 'spread', 'home'), leg('b', 'spread', 'home')]);
g = L.gradeBet(p2, slate, live);
assert.deepStrictEqual([g.status, g.ret, g.needsReview], ['won', 200 * K, true]); // pays as a straight bet
g = L.gradeBet(Object.assign({}, p2, { review: { confirmed: true } }), slate, live);
assert.deepStrictEqual([g.ret, g.needsReview], [200 * K, false]);
g = L.gradeBet(Object.assign({}, p2, { review: { confirmed: true, payout: 100 * K } }), slate, live); // Jon overrides
assert.deepStrictEqual([g.status, g.ret, g.needsReview], ['push', 100 * K, false]);
// pushed leg + losing leg is just a loss, nothing to review
g = L.gradeBet(bet('parlay', 100 * K, [leg('a', 'spread', 'away'), leg('b', 'spread', 'home')]), slate, live);
assert.deepStrictEqual([g.status, g.needsReview], ['lost', false]);

// live grading
live = { 1: ev(20, 24, 'in') };
g = L.gradeBet(bet('straight', 200 * K, [leg('a', 'spread', 'home')]), slate, live);
assert.deepStrictEqual([g.status, g.ret, g.value, g.final], ['live', null, 400 * K, false]);
g = L.gradeBet(bet('parlay', 100 * K, [leg('a', 'spread', 'home'), leg('b', 'spread', 'home')]), slate, live);
assert.deepStrictEqual([g.status, g.value], ['live', 100 * K]); // second game not started: still worth the stake
g = L.gradeBet(bet('straight', 200 * K, [leg('c', 'spread', 'home')]), slate, live);
assert.deepStrictEqual([g.status, g.value], ['open', 200 * K]);

// totals mid-game: undecided until the game goes over
live = { 1: ev(10, 10, 'in') };
g = L.gradeBet(bet('straight', 200 * K, [leg('a', 'total', 'over')]), slate, live);
assert.deepStrictEqual([g.status, g.value], ['live', 200 * K]);
live = { 1: ev(24, 21, 'in') };
g = L.gradeBet(bet('straight', 200 * K, [leg('a', 'total', 'over')]), slate, live);
assert.deepStrictEqual([g.status, g.value], ['live', 400 * K]);
g = L.gradeBet(bet('straight', 200 * K, [leg('a', 'total', 'under')]), slate, live);
assert.deepStrictEqual([g.status, g.value], ['live', 0]);

// manual score beats ESPN
const s2 = JSON.parse(JSON.stringify(slate));
s2.games.a.manual = { on: true, away: 30, home: 0, final: true };
g = L.gradeBet(bet('straight', 200 * K, [leg('a', 'spread', 'away')]), s2, { 1: ev(0, 30, 'post') });
assert.strictEqual(g.status, 'won');

// balance, standings
live = { 1: ev(20, 24, 'post') };
const bets = [
  bet('straight', 300 * K, [leg('a', 'spread', 'home')]),                       // won -> 600
  bet('straight', 200 * K, [leg('a', 'total', 'over')]),                        // lost -> 0
  bet('straight', 100 * K, [leg('c', 'total', 'over')]),                        // open -> 100
  bet('straight', 500 * K, [leg('a', 'spread', 'away')], { playerId: 'p2' })    // lost
];
assert.strictEqual(L.balance(slate, 'p1', bets), 400 * K);
const three = [{ id: 'p1', name: 'A' }, { id: 'p2', name: 'B' }, { id: 'p3', name: 'C' }];
// before the first kickoff everyone is level
assert.deepStrictEqual(L.standings(slate, three, bets, {}, Date.parse('2026-12-18T12:00:00Z')).map(r => [r.name, r.total]), [['A', 0], ['B', 0], ['C', 0]]);
// after it: everyone is down what they bet, and only settled bets come back (A's open $100K is still out; unbet money is not lost)
const st = L.standings(slate, three, bets, live, Date.parse('2026-12-19T05:00:00Z'));
assert.deepStrictEqual(st.map(r => [r.name, r.total, r.unbet, r.inPlay]),
  [['A', 0, 400 * K, 100 * K], ['C', 0, 1000 * K, 0], ['B', -500 * K, 500 * K, 0]]);
// a bet on a game in progress adds nothing until it is final; a parlay pays only when its last leg settles
const seq = [bet('straight', 500 * K, [leg('a', 'spread', 'home')]), bet('parlay', 500 * K, [leg('a', 'spread', 'home'), leg('b', 'spread', 'home')])];
const one = [{ id: 'p1', name: 'A' }], late = Date.parse('2026-12-20T05:00:00Z');
assert.strictEqual(L.standings(slate, one, seq, { 1: ev(0, 30, 'in') }, late)[0].total, -1000 * K);
assert.strictEqual(L.standings(slate, one, seq, { 1: ev(0, 30, 'post') }, late)[0].total, 0);
assert.strictEqual(L.standings(slate, one, seq, { 1: ev(0, 30, 'post'), 2: ev(0, 30, 'in') }, late)[0].total, 0);
assert.strictEqual(L.standings(slate, one, seq, { 1: ev(0, 30, 'post'), 2: ev(0, 30, 'post') }, late)[0].total, 2000 * K);
assert.strictEqual(L.standings(slate, one, seq, { 1: ev(30, 0, 'post') }, late)[0].total, -1000 * K); // lost leg: parlay is 0 at once

// rooting guide: dead parlays drop out
const rb = [
  bet('straight', 300 * K, [leg('c', 'spread', 'home')]),
  bet('parlay', 100 * K, [leg('a', 'spread', 'home'), leg('c', 'spread', 'home')]),               // alive (a won)
  bet('parlay', 100 * K, [leg('a', 'spread', 'away'), leg('c', 'spread', 'away')], { playerId: 'p2' }) // dead
];
const r = L.rooting(slate, rb, live);
assert.deepStrictEqual(r.c.spread.home, [{ playerId: 'p1', straight: 300 * K, parlay: 100 * K }]);
assert.deepStrictEqual(r.c.spread.away, []);

// hidden legs are left out of the rooting guide
assert.deepStrictEqual(L.rooting(slate, rb, live, (b, l) => l.gameId !== 'c').c.spread.home, []);

// validation
const now = Date.parse('2026-12-18T12:00:00Z');
const v = (legs, stake, bs, t, lv) => L.validateBet(slate, 'p1', legs, stake, bs || [], lv || {}, t || now);
assert.strictEqual(v([leg('a', 'spread', 'home')], 100 * K), null);
assert.ok(/Minimum/.test(v([leg('a', 'spread', 'home')], 50 * K)));
assert.ok(/left/.test(v([leg('a', 'spread', 'home')], 700 * K, bets)));
assert.ok(/both sides/.test(v([leg('a', 'spread', 'home'), leg('a', 'spread', 'away')], 100 * K)));
assert.strictEqual(v([leg('a', 'spread', 'home'), leg('a', 'total', 'over')], 100 * K), null); // same game, spread + total is fine
assert.ok(/kicked off/.test(v([leg('a', 'spread', 'home')], 100 * K, [], Date.parse('2026-12-19T01:00:00Z'))));
assert.ok(/kicked off/.test(v([leg('a', 'spread', 'home')], 100 * K, [], now, { 1: ev(0, 0, 'in') })));
assert.ok(/kicked off/.test(v([leg('b', 'spread', 'home')], 100 * K, [], Date.parse('2026-12-19T01:00:00Z')))); // the whole round locks at its first kickoff
assert.strictEqual(L.validateBet(slate, 'p1', [leg('a', 'spread', 'home')], 100 * K, [], { 1: ev(7, 3, 'in') }, now, true), null); // admin may fix a bet after kickoff
assert.ok(/Minimum/.test(L.validateBet(slate, 'p1', [leg('a', 'spread', 'home')], 50 * K, [], {}, now, true))); // but the other rules still apply
assert.ok(/max/.test(v([leg('a', 'spread', 'home'), leg('b', 'spread', 'home'), leg('c', 'spread', 'home'), leg('c', 'total', 'over')], 100 * K)));
const noLine = JSON.parse(JSON.stringify(slate)); noLine.games.a.spread = null;
assert.ok(/No line/.test(L.validateBet(noLine, 'p1', [leg('a', 'spread', 'home')], 100 * K, [], {}, now)));

// game-by-game rounds: only the game that kicked off is closed
const rolling = JSON.parse(JSON.stringify(slate)); rolling.lockMode = 'game';
const afterA = Date.parse('2026-12-19T01:00:00Z');
assert.ok(/kicked off/.test(L.validateBet(rolling, 'p1', [leg('a', 'spread', 'home')], 100 * K, [], {}, afterA)));
assert.strictEqual(L.validateBet(rolling, 'p1', [leg('b', 'spread', 'home')], 100 * K, [], {}, afterA), null);
assert.ok(/kicked off/.test(L.validateBet(rolling, 'p1', [leg('b', 'spread', 'home'), leg('a', 'total', 'over')], 100 * K, [], {}, afterA)));
assert.strictEqual(L.gameClosed(rolling, rolling.games.b, {}, afterA), false);
assert.strictEqual(L.gameClosed(slate, slate.games.b, {}, afterA), true);

// ---- bonus tokens ----
const tk = JSON.parse(JSON.stringify(slate)); tk.tokens = 'on';
const T = 200 * K;
// A: IU 20, BYU 24 (BYU by 4, 44 pts).  B: IOWA 10, TENN 20 (TENN by 10, 30 pts).  C: BOIS 10, TEX 20 (TEX by 10, 30 pts).
const fin3 = { 1: ev(20, 24, 'post'), 2: ev(10, 20, 'post'), 3: ev(10, 20, 'post') };
const tb = (token, legs) => bet(legs.length > 1 ? 'parlay' : 'straight', T, legs, { token });
// Boost: winnings 25% bigger. Straight wins 250 (returns 450); 3-leg wins 1500 (returns 1700); a loss is still 0.
assert.strictEqual(L.gradeBet(tb('boost', [leg('a', 'spread', 'home')]), tk, fin3).ret, 450 * K);
assert.strictEqual(L.gradeBet(tb('boost', [leg('a', 'spread', 'home'), leg('b', 'spread', 'home'), leg('c', 'spread', 'away')]), tk, fin3).ret, 1700 * K);
assert.strictEqual(L.gradeBet(tb('boost', [leg('a', 'spread', 'away')]), tk, fin3).ret, 0);
assert.strictEqual(L.maxReturn('parlay', T, 2, 'boost'), 950 * K);
// Safety Net: all three hit pays the full 6 to 1; one miss pays as a 2-leg (3 to 1); two misses lose.
const s3 = sides => tb('safety', [leg('a', 'spread', sides[0]), leg('b', 'spread', sides[1]), leg('c', 'spread', sides[2])]);
assert.strictEqual(L.gradeBet(s3(['home', 'home', 'away']), tk, fin3).ret, 1400 * K);
g = L.gradeBet(s3(['away', 'home', 'away']), tk, fin3);
assert.deepStrictEqual([g.status, g.ret, g.needsReview], ['won', 800 * K, false]);
assert.strictEqual(L.gradeBet(s3(['away', 'away', 'away']), tk, fin3).ret, 0);
// with one leg lost and the others not played yet it is still alive; a second loss kills it at once
assert.strictEqual(L.gradeBet(s3(['away', 'home', 'away']), tk, { 1: ev(20, 24, 'post') }).final, false);
assert.strictEqual(L.gradeBet(s3(['away', 'away', 'away']), tk, { 1: ev(20, 24, 'post'), 2: ev(10, 20, 'post') }).ret, 0);
// the same parlay without the token is dead after one loss
assert.strictEqual(L.gradeBet(bet('parlay', T, s3(['away', 'home', 'away']).legs), tk, { 1: ev(20, 24, 'post') }).ret, 0);
// Line Mover: spread moves 3 your way, total moves 6 your way
assert.strictEqual(L.legLabel(leg('a', 'spread', 'away'), L.tokenGame('mover', leg('a', 'spread', 'away'), tk.games.a)), 'IU +4.5');
assert.strictEqual(L.legLabel(leg('a', 'spread', 'home'), L.tokenGame('mover', leg('a', 'spread', 'home'), tk.games.a)), 'BYU +1.5');
assert.strictEqual(L.legLabel(leg('a', 'total', 'over'), L.tokenGame('mover', leg('a', 'total', 'over'), tk.games.a)), 'Over 38.5');
assert.strictEqual(L.legLabel(leg('a', 'total', 'under'), L.tokenGame('mover', leg('a', 'total', 'under'), tk.games.a)), 'Under 50.5');
assert.strictEqual(L.gradeBet(tb('mover', [leg('a', 'spread', 'away')]), tk, fin3).ret, 400 * K); // IU +4.5, lost by 4: wins (loses at +1.5)
assert.strictEqual(L.gradeBet(bet('straight', T, [leg('a', 'spread', 'away')]), tk, fin3).ret, 0);
assert.strictEqual(L.gradeBet(tb('mover', [leg('c', 'spread', 'home')]), tk, fin3).ret, 0);       // TEX -15.5, won by 10: still loses
assert.strictEqual(L.gradeBet(tb('mover', [leg('b', 'total', 'over')]), tk, fin3).ret, 0);        // Over 34, 30 points
assert.strictEqual(L.gradeBet(tb('mover', [leg('b', 'total', 'under')]), tk, fin3).ret, 400 * K);
assert.strictEqual(tk.games.a.spread, -1.5); // the real line is never changed
// token bets don't touch the $1M, are one of each per round, and are exactly $200K
const used = [tb('boost', [leg('a', 'spread', 'home')])];
assert.strictEqual(L.balance(tk, 'p1', used), 1000 * K);
const vt = (legs, stake, token, bets, sl) => L.validateBet(sl || tk, 'p1', legs, stake, bets || [], {}, now, false, token);
assert.strictEqual(vt([leg('a', 'spread', 'home')], T, 'boost'), null);
assert.strictEqual(vt([leg('a', 'spread', 'home')], T, 'boost', [bet('straight', 1000 * K, [leg('b', 'spread', 'home')])]), null); // even with the $1M all bet
assert.ok(/already used/.test(vt([leg('b', 'spread', 'home')], T, 'boost', used)));
assert.strictEqual(vt([leg('b', 'spread', 'home')], T, 'mover', used), null);
assert.ok(/exactly/.test(vt([leg('a', 'spread', 'home')], 300 * K, 'boost')));
assert.ok(/3-leg/.test(vt([leg('a', 'spread', 'home'), leg('b', 'spread', 'home')], T, 'safety')));
assert.ok(/straight/.test(vt([leg('a', 'spread', 'home'), leg('b', 'spread', 'home')], T, 'mover')));
assert.ok(/no bonus tokens/.test(vt([leg('a', 'spread', 'home')], T, 'boost', [], slate)));
assert.ok(/kicked off/.test(L.validateBet(tk, 'p1', [leg('a', 'spread', 'home')], T, [], {}, Date.parse('2026-12-19T02:00:00Z'), false, 'boost')));
// standings: a lost token is -200K, a boosted win is +250K, and unbet stays at the full $1M
const stt = L.standings(tk, [{ id: 'p1', name: 'A' }], [tb('boost', [leg('a', 'spread', 'home')]), tb('mover', [leg('c', 'spread', 'home')])], fin3, Date.parse('2026-12-21T00:00:00Z'))[0];
assert.deepStrictEqual([stt.total, stt.unbet], [50 * K, 1000 * K]);

console.log('All rule checks passed.');

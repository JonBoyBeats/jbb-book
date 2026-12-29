/* JBB Book — the rules of "$1 Million Picks". No screen code in here, just math,
   so it can be tested on its own (see tests/logic.test.js). */
(function (root) {
  'use strict';

  // Total returned (stake included) per $1 staked, by number of winning legs.
  // 1 = straight bet (even money), 2-leg parlay 3 to 1, 3-leg parlay 6 to 1.
  // 0 = everything pushed, stake comes back.
  var RETURN_MULT = { 0: 1, 1: 2, 2: 4, 3: 7 };

  function fmtLine(n) {
    if (n === 0) return 'PK';
    return (n > 0 ? '+' : '') + n;
  }

  // Current score of a game: Jon's manual score if switched on, otherwise ESPN.
  // state is 'pre' (not started), 'in' (live) or 'post' (final).
  function score(game, live) {
    var m = game.manual;
    if (m && m.on) {
      return { away: +m.away || 0, home: +m.home || 0, state: m.final ? 'post' : 'in', detail: m.final ? 'Final' : 'In progress' };
    }
    var e = game.espnId && live && live[game.espnId];
    if (e) return { away: e.awayScore, home: e.homeScore, state: e.state, detail: e.detail };
    return { away: 0, home: 0, state: 'pre', detail: '' };
  }

  // A game's bets lock at kickoff.
  function isLocked(game, live, now) {
    if (score(game, live).state !== 'pre') return true;
    return !!game.kickoff && now >= Date.parse(game.kickoff);
  }

  // The whole round locks, and everyone's picks show, when its first game kicks off.
  function slateStarted(slate, live, now) {
    var games = slate.games || {};
    return Object.keys(games).some(function (id) { return isLocked(games[id], live, now); });
  }

  // Is this game closed for betting (and are picks on it showing)? Normally the whole
  // round closes at its first kickoff. With slate.lockMode 'game', each game closes at its own.
  function gameClosed(slate, game, live, now) {
    return slate.lockMode === 'game' ? isLocked(game, live, now) : slateStarted(slate, live, now);
  }

  function hasLine(game, market) {
    return typeof game[market] === 'number';
  }

  // The line for one side of a bet. game.spread is the HOME team's line.
  function sideLine(leg, game) {
    if (leg.market === 'total') return game.total;
    return leg.side === 'home' ? game.spread : -game.spread;
  }

  /* Bonus tokens (a round has them when slate.tokens === 'on'). Each is one extra
     $200K bet that does not come out of the player's starting amount.
       boost:  any bet; winnings are 25% bigger.
       safety: 3-leg parlay; one losing leg is forgiven and it pays as the smaller parlay.
       mover:  straight bet; the spread moves 3 points, or the total 6, the bettor's way. */
  var TOKEN_STAKE = 200000, TOKENS = ['boost', 'safety', 'mover'], BOOST = 1.25, MOVE = { spread: 3, total: 6 };

  // The game as a token bet sees it: a Line Mover bet is graded and shown at its moved line.
  function tokenGame(token, leg, game) {
    if (token !== 'mover' || !game || !hasLine(game, leg.market)) return game;
    var g = {}; Object.keys(game).forEach(function (k) { g[k] = game[k]; });
    if (leg.market === 'spread') g.spread = game.spread + (leg.side === 'home' ? MOVE.spread : -MOVE.spread);
    else g.total = game.total + (leg.side === 'over' ? -MOVE.total : MOVE.total);
    return g;
  }

  function legLabel(leg, game) {
    if (!hasLine(game, leg.market)) return leg.market === 'total' ? (leg.side === 'over' ? 'Over' : 'Under') : game[leg.side + 'Abbr'];
    if (leg.market === 'total') return (leg.side === 'over' ? 'Over ' : 'Under ') + game.total;
    return game[leg.side + 'Abbr'] + ' ' + fmtLine(sideLine(leg, game));
  }

  // How one leg stands: r is 'win' | 'loss' | 'push', or null if it can't be called yet.
  // While state is 'in', a spread's r is how it would grade if the score held.
  function legResult(leg, game, live) {
    var sc = score(game, live);
    if (sc.state === 'pre' || !hasLine(game, leg.market)) return { state: 'pre', r: null };
    var diff, pick;
    if (leg.market === 'spread') {
      diff = sc.home + game.spread - sc.away; // > 0: home covers
      pick = leg.side === 'home' ? 1 : -1;
    } else {
      diff = sc.home + sc.away - game.total; // > 0: over
      pick = leg.side === 'over' ? 1 : -1;
    }
    // A total can't be called mid-game until it goes over: until then it's undecided.
    if (leg.market === 'total' && sc.state === 'in' && diff <= 0) return { state: 'in', r: null };
    var r = diff === 0 ? 'push' : (diff * pick > 0 ? 'win' : 'loss');
    return { state: sc.state, r: r };
  }

  /* Grade a whole bet.
     status: 'open' (nothing started), 'live', 'won', 'lost', 'push'
     ret:    final amount returned to the player, or null if not settled yet
     value:  what the bet is worth right now (used for live standings)
     needsReview: a parlay had a pushed leg and Jon hasn't confirmed the payout.

     Pushed parlay leg: that leg drops out and the parlay pays as the smaller
     bet (3-leg -> 2-leg, 2-leg -> straight bet, all pushed -> stake back). */
  function gradeBet(bet, slate, live) {
    var games = slate.games || {};
    var legs = bet.legs.map(function (l) {
      var g = tokenGame(bet.token, l, games[l.gameId]);
      var res = g ? legResult(l, g, live) : { state: 'pre', r: null };
      return { gameId: l.gameId, market: l.market, side: l.side, state: res.state, r: res.r };
    });
    var stake = bet.stake;
    var fin = legs.filter(function (l) { return l.state === 'post'; });
    var wins = legs.filter(function (l) { return l.r === 'win'; }).length;
    var status, ret = null, value, needsReview = false;
    var forgive = bet.token === 'safety' ? 1 : 0;
    var lost = function (list) { return list.filter(function (l) { return l.r === 'loss'; }).length > forgive; };
    var boost = function (v) { return bet.token === 'boost' && v > stake ? stake + (v - stake) * BOOST : v; };

    if (lost(fin)) {
      status = 'lost'; ret = 0;
    } else if (fin.length === legs.length) {
      ret = boost(stake * RETURN_MULT[wins]);
      if (bet.type === 'parlay' && legs.some(function (l) { return l.r === 'push'; })) {
        if (bet.review && typeof bet.review.payout === 'number') ret = bet.review.payout;
        needsReview = !(bet.review && bet.review.confirmed);
      }
      status = ret > stake ? 'won' : (ret === stake ? 'push' : 'lost');
    } else {
      var started = legs.filter(function (l) { return l.state !== 'pre'; });
      if (!started.length) { status = 'open'; value = stake; }
      else {
        status = 'live';
        if (lost(started)) value = 0;
        else if (legs.some(function (l) { return l.r === null; })) value = stake;
        else value = boost(stake * RETURN_MULT[wins]);
      }
    }
    if (ret !== null) value = ret;
    return { status: status, ret: ret, value: value, legs: legs, needsReview: needsReview, final: ret !== null };
  }

  function maxReturn(type, stake, nLegs, token) {
    var v = stake * RETURN_MULT[type === 'parlay' ? nLegs : 1];
    return token === 'boost' ? stake + (v - stake) * BOOST : v;
  }

  // bets: array of bets for ONE slate.
  function balance(slate, playerId, bets) {
    return bets.reduce(function (left, b) { return b.playerId === playerId && !b.token ? left - b.stake : left; }, slate.allotment);
  }

  /* Standings for one slate, as a running win/loss figure.
     Before the slate's first kickoff everyone is level at 0. From then on
     everyone is down whatever they have bet, and money is added back only as each
     bet settles. Money a player never bets is not lost. A parlay settles when its last leg finishes,
     or at 0 the moment a leg loses. Nothing unsettled is ever counted. */
  function standings(slate, players, bets, live, now) {
    var games = slate.games || {};
    var started = slateStarted(slate, live, now);
    var rows = players.map(function (p) {
      var row = { playerId: p.id, name: p.name, unbet: slate.allotment, inPlay: 0, total: 0, bets: [] };
      bets.forEach(function (b) {
        if (b.playerId !== p.id) return;
        var g = gradeBet(b, slate, live);
        if (!b.token) row.unbet -= b.stake;
        if (started) row.total -= b.stake;
        if (!g.final) row.inPlay += b.stake;
        else if (started) row.total += g.ret;
        row.bets.push({ bet: b, grade: g });
      });
      return row;
    });
    rows.sort(function (a, b) { return b.total - a.total || a.name.localeCompare(b.name); });
    return rows;
  }

  /* Rooting guide: for each game, who has money on which side.
     Returns { gameId: { spread: {away:[], home:[]}, total: {over:[], under:[]} } }
     where each entry is { playerId, straight, parlay } (dollars). Parlays that
     are already dead (a leg lost) are left out. showLeg(bet, leg), if given,
     says whether a leg may be shown (used to hide picks before kickoff). */
  function rooting(slate, bets, live, showLeg) {
    var out = {};
    Object.keys(slate.games || {}).forEach(function (gid) {
      out[gid] = { spread: { away: [], home: [] }, total: { over: [], under: [] } };
    });
    bets.forEach(function (b) {
      var g = gradeBet(b, slate, live);
      if (b.type === 'parlay' && g.status === 'lost') return;
      b.legs.forEach(function (l) {
        if (!out[l.gameId] || (showLeg && !showLeg(b, l))) return;
        var list = out[l.gameId][l.market][l.side];
        var e = list.filter(function (x) { return x.playerId === b.playerId; })[0];
        if (!e) { e = { playerId: b.playerId, straight: 0, parlay: 0 }; list.push(e); }
        e[b.type === 'parlay' ? 'parlay' : 'straight'] += b.stake;
      });
    });
    return out;
  }

  // Returns an error message, or null if the bet is allowed.
  // skipLock: the admin may fix a bet after kickoff.
  function validateBet(slate, playerId, legs, stake, bets, live, now, skipLock, token) {
    var games = slate.games || {};
    if (!skipLock && slate.lockMode !== 'game' && slateStarted(slate, live, now)) return 'The first game has kicked off, so bets are locked for this round.';
    if (!legs.length) return 'Pick something first.';
    if (legs.length > 3) return 'Parlays are 2 or 3 legs max.';
    var seen = {};
    for (var i = 0; i < legs.length; i++) {
      var l = legs[i], g = games[l.gameId];
      if (!g) return 'That game is no longer on the board.';
      if (!hasLine(g, l.market)) return 'No line posted yet for ' + g.awayAbbr + ' @ ' + g.homeAbbr + '.';
      if (!skipLock && gameClosed(slate, g, live, now)) return g.awayAbbr + ' @ ' + g.homeAbbr + ' has kicked off, so bets on it are locked.';
      var k = l.gameId + '|' + l.market;
      if (seen[k]) return 'You can\'t take both sides of the same line in one bet.';
      seen[k] = true;
    }
    if (token) {
      if (slate.tokens !== 'on' || TOKENS.indexOf(token) < 0) return 'This round has no bonus tokens.';
      if (bets.some(function (b) { return b.playerId === playerId && b.token === token; })) return 'That token is already used this round.';
      if (token === 'safety' && legs.length !== 3) return 'The Safety Net token is for a 3-leg parlay.';
      if (token === 'mover' && legs.length !== 1) return 'The Line Mover token is for one straight bet.';
      if (stake !== TOKEN_STAKE) return 'A token bet is exactly $' + TOKEN_STAKE.toLocaleString() + '.';
      return null;
    }
    if (!(stake > 0) || stake % 1000 !== 0) return 'Enter a bet amount.';
    if (stake < slate.minBet) return 'Minimum bet is $' + slate.minBet.toLocaleString() + '.';
    if (stake > balance(slate, playerId, bets)) return 'You don\'t have that much left.';
    return null;
  }

  var Logic = {
    RETURN_MULT: RETURN_MULT, TOKEN_STAKE: TOKEN_STAKE, TOKENS: TOKENS, tokenGame: tokenGame, fmtLine: fmtLine, score: score, isLocked: isLocked, slateStarted: slateStarted, gameClosed: gameClosed, hasLine: hasLine,
    sideLine: sideLine, legLabel: legLabel, legResult: legResult, gradeBet: gradeBet, maxReturn: maxReturn,
    balance: balance, standings: standings, rooting: rooting, validateBet: validateBet
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Logic;
  else root.Logic = Logic;
})(this);

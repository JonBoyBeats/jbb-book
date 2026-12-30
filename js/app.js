/* JBB Book — the screens. Rules live in logic.js, data in store.js, scores in espn.js. */
(function () {
  'use strict';

  var L = window.Logic, Store = window.Store, ESPN = window.ESPN;
  var SESSION_KEY = 'jbb-book:session', SCORES_KEY = 'jbb-book:scores';
  var app = document.getElementById('app'), toastEl = document.getElementById('toast');

  // Remembered on this device only: who is logged in, and whether admin is unlocked.
  var session = readJson(SESSION_KEY) || {};
  // Latest ESPN scores, keyed by ESPN game id.
  var live = readJson(SCORES_KEY) || {};
  var liveAt = 0, liveErr = '';
  // What's on screen right now.
  var ui = { tab: location.hash === '#admin' ? 'admin' : 'picks', poolId: null, slateId: null, slip: [], stake: '', editId: null, open: {}, espn: null };

  /* ---------- small helpers ---------- */
  function readJson(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function saveSession() { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function arr(map) {
    return Object.keys(map || {}).map(function (id) { return Object.assign({ id: id }, map[id]); })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function money(n) {
    var a = Math.abs(n), s = n < 0 ? '-' : '';
    if (a >= 1e6) return s + '$' + +(a / 1e6).toFixed(3) + 'M';
    if (a >= 1e3) return s + '$' + +(a / 1e3).toFixed(3) + 'K';
    return s + '$' + a;
  }
  function full(n) { return (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US'); }
  function when(iso, long) {
    if (!iso) return 'Time TBD';
    var o = { weekday: 'short', hour: 'numeric', minute: '2-digit' };
    if (long) { o.month = 'short'; o.day = 'numeric'; }
    return new Date(iso).toLocaleString([], o);
  }
  function stamp(ms) { return new Date(ms).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function toLocalInput(iso) {
    if (!iso) return '';
    var d = new Date(iso), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
    return false; // lets an action say "stop, and leave the screen as it is"
  }

  /* ---------- data lookups ---------- */
  function D() { return Store.data; }
  function players() { return arr(D().players); }
  function me() { return session.playerId && (D().players || {})[session.playerId] ? session.playerId : null; }
  function pools() { return arr(D().pools); }
  function curPool() { var ps = D().pools || {}; return ps[ui.poolId] ? ui.poolId : (pools()[0] || {}).id; }
  function slatesOf(poolId) { return arr(D().slates).filter(function (s) { return s.poolId === poolId; }); }
  function curSlateId() {
    var pid = curPool(), list = slatesOf(pid);
    if (list.some(function (s) { return s.id === ui.slateId; })) return ui.slateId;
    var active = (D().pools[pid] || {}).activeSlateId;
    if (list.some(function (s) { return s.id === active; })) return active;
    return (list[list.length - 1] || {}).id;
  }
  function games(slate) {
    return arr(slate.games).sort(function (a, b) { return (Date.parse(a.kickoff) || 0) - (Date.parse(b.kickoff) || 0); });
  }
  function betsOf(slateId) {
    return arr(D().bets).filter(function (b) { return b.slateId === slateId; })
      .sort(function (a, b) { return (a.placedAt || 0) - (b.placedAt || 0); });
  }
  function playerName(id) { return ((D().players || {})[id] || {}).name || '(removed)'; }

  /* ---------- rendering ---------- */
  var renderQueued = false, keepTyping = true;
  /* Redraw after the current click/typing finishes, keeping the cursor where it was.
     background = true means the redraw was NOT caused by this person tapping something
     (new scores arrived, or someone else changed the shared data), so anything they are
     halfway through typing must survive it. */
  function scheduleRender(background) {
    if (background !== true) keepTyping = false;
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(function () { var keep = keepTyping; renderQueued = false; keepTyping = true; render(keep); }, 0);
  }

  function render(keep) {
    var a = document.activeElement, focusId = a && a.id, pos = null, typed = {};
    try { pos = a && a.selectionStart; } catch (e) { /* not a text box */ }
    if (keep) {
      Array.prototype.forEach.call(app.querySelectorAll('input[id], select[id]'), function (el) {
        if (el.type === 'checkbox' || el.type === 'radio') return;
        if (el.dataset.set && el !== a) return; // saved fields show what is saved, unless being typed in right now
        var changed = el.tagName === 'SELECT' ? el.selectedIndex >= 0 && !el.options[el.selectedIndex].defaultSelected : el.value !== el.defaultValue;
        if (changed) typed[el.id] = el.value;
      });
    }
    var html;
    if (ui.tab === 'admin') html = session.admin ? adminView() : adminLogin();
    else if (!me()) html = loginView();
    else html = playerShell();
    app.innerHTML = html;
    document.body.classList.toggle('wide', ui.tab === 'admin' && !!session.admin);
    Object.keys(typed).forEach(function (id) { var el = document.getElementById(id); if (el) el.value = typed[id]; });
    if (focusId) {
      var el = document.getElementById(focusId);
      if (el) { el.focus(); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (e) { /* ignore */ } }
    }
  }

  // Just for fun: a little plug for T Bone's Casino, in his colours.
  var SPONSOR = '<a class="sponsor" href="https://t-bones-casino.tvomsteeg.chatgpt.site/#lobby" target="_blank" rel="noopener">' +
    '<small>Sponsored by</small>T BONE\'S CASINO</a>';

  function loginView() {
    var ps = players(), h = '<div class="login"><img src="icons/icon-192.png" alt="" class="logo"><h1>JBB Book</h1>';
    if (ui.loginMode === 'signup' || !ps.length) {
      h += '<p class="muted">First time here? Set up your login. You only do this once.</p>' +
        '<label>First name<input id="suFirst" type="text" autocomplete="given-name" autocapitalize="words"></label>' +
        '<label>Last initial<input id="suLast" type="text" maxlength="1" autocapitalize="characters"></label>' +
        '<label>Pick a 4-digit PIN<input id="suPin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password"></label>' +
        '<label>Pool code<input id="suCode" type="text" autocapitalize="none" autocomplete="off" placeholder="Jon gave you this"></label>' +
        '<button class="btn primary big" data-act="signup">Create my login</button>' +
        (ps.length ? '<button class="link" data-act="loginMode" data-mode="login">I already have a login</button>' : '');
    } else {
      h += '<label>Who are you?<select id="loginName" data-ui="loginName"><option value="">Pick your name…</option>' +
        ps.map(function (p) { return '<option value="' + p.id + '"' + (p.id === ui.loginName ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></label>' +
        '<label>Your PIN<input id="loginPin" type="password" inputmode="numeric" maxlength="4" autocomplete="current-password"></label>' +
        '<button class="btn primary big" data-act="login">Let\'s go</button>' +
        '<p class="hint">This phone will remember you. Forgot your PIN? Text Jon and he\'ll reset it.</p>' +
        '<button class="btn big" data-act="loginMode" data-mode="signup">First time? Create your login</button>';
    }
    return h + '<button class="link" data-act="tab" data-tab="admin">Admin</button>' + SPONSOR + '</div>';
  }

  function adminLogin() {
    return '<div class="login"><h1>Admin</h1><label>Admin password<input id="adminPw" type="password" autocomplete="current-password"></label>' +
      '<button class="btn primary big" data-act="adminLogin">Unlock</button>' +
      '<button class="link" data-act="tab" data-tab="picks">← Back to the app</button></div>';
  }

  function playerShell() {
    var pid = curPool(), sid = curSlateId(), slate = sid && D().slates[sid];
    var ps = pools(), sl = slatesOf(pid);
    var h = '<header class="top"><div class="brand">JBB Book</div>' +
      '<button class="who" data-act="logout">' + esc(playerName(me())) + ' ▾</button></header>';
    h += '<div class="poolbar">' + ps.map(function (p) {
      return '<button class="chip' + (p.id === pid ? ' on' : '') + '" data-act="pool" data-id="' + p.id + '">' + esc(p.name) + '</button>';
    }).join('') + (session.admin ? '<button class="chip adminchip' + (ui.tab === 'madmin' ? ' on' : '') + '" data-act="tab" data-tab="' + (ui.tab === 'madmin' ? 'picks' : 'madmin') + '">⚙ Admin</button>' : '') + '</div>';
    if (sl.length > 1) {
      h += '<div class="slatebar"><select id="slateSel" data-ui="slateId">' + sl.map(function (s) {
        return '<option value="' + s.id + '"' + (s.id === sid ? ' selected' : '') + '>' + esc(s.name) + '</option>';
      }).join('') + '</select></div>';
    } else if (slate) h += '<div class="slatebar"><span class="slatename">' + esc(slate.name) + '</span></div>';

    h += '<main>';
    var hasHist = !!(window.JBB_HISTORY || {})[pid];
    if (ui.tab === 'live' && hasHist) {
      h += '<div class="seg"><button class="' + (ui.hist ? '' : 'on') + '" data-act="hist" data-v="">This season</button>' +
        '<button class="' + (ui.hist ? 'on' : '') + '" data-act="hist" data-v="1">History</button></div>';
    }
    if (ui.tab === 'live' && hasHist && ui.hist) h += historyView(pid);
    else if (!slate) h += '<p class="muted pad">Nothing on the board yet. Jon is setting it up.</p>';
    else if (ui.tab === 'live') h += liveView(sid, slate, pid);
    else if (ui.tab === 'madmin' && session.admin) h += quickAdmin(sid, slate);
    else if (ui.tab === 'root') h += rootView(sid, slate);
    else h += picksView(sid, slate);
    h += SPONSOR + (session.admin ? '' : '<button class="link adminlink" data-act="tab" data-tab="admin">Admin</button>') + '</main>';

    h += '<nav class="tabs">' + [['picks', 'Picks'], ['root', 'Rooting'], ['live', 'Standings']].map(function (t) {
      return '<button class="' + (ui.tab === t[0] ? 'on' : '') + '" data-act="tab" data-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</nav>';
    return h;
  }

  function started(slate) { return L.slateStarted(slate, live, Date.now()); }
  function closed(slate, g) { return !g || L.gameClosed(slate, g, live, Date.now()); }
  function byGame(slate) { return slate.lockMode === 'game'; }

  function lockBanner(slate) {
    if (started(slate)) return byGame(slate) ? '<div class="banner ok">This round is under way. You can still bet any game that has not kicked off. Each game locks at its own kickoff.</div>'
      : '<div class="banner ok">🔒 This round has kicked off. All bets are locked and everyone\'s picks are showing.</div>';
    return slate.linesLocked
      ? '<div class="banner ok">🔒 Lines are locked. These are the official numbers.</div>'
      : '<div class="banner warn"><b>⚠️ Lines are NOT locked yet.</b> You can bet now, but the numbers may move. Every bet is graded at the final lines Jon locks.</div>';
  }

  function gameTag(g, locked) {
    var sc = L.score(g, live);
    if (sc.state === 'post') return '<span class="tag final">Final</span>';
    if (sc.state === 'in') return '<span class="tag livetag">' + esc(sc.detail || 'Live') + '</span>';
    if (locked) return '<span class="tag">Locked</span>';
    return '';
  }

  /* ---------- Picks ---------- */
  function inSlip(gid, market, side) {
    return ui.slip.some(function (l) { return l.gameId === gid && l.market === market && l.side === side; });
  }

  function pickBtn(g, market, side, locked, held) {
    var has = L.hasLine(g, market);
    var text = function (x) { return market === 'total' ? (side === 'over' ? 'O ' : 'U ') + x.total : L.fmtLine(L.sideLine({ market: market, side: side }, x)); };
    var moved = ui.token === 'mover' && has && !locked;
    var label = !has ? '—' : moved ? '<s>' + text(g) + '</s>' + text(L.tokenGame('mover', { market: market, side: side }, g)) : text(g);
    return '<button class="pick' + (moved ? ' moved' : '') + (inSlip(g.id, market, side) ? ' on' : held && held[g.id + '|' + market + '|' + side] ? ' mine' : '') + '"' + (locked || !has ? ' disabled' : '') +
      ' data-act="pick" data-g="' + g.id + '" data-m="' + market + '" data-s="' + side + '">' + label + '</button>';
  }

  // The bet being edited, if it is still there and on this slate.
  function editing(sid) {
    var b = ui.editId && (D().bets || {})[ui.editId];
    return b && b.slateId === sid && b.playerId === me() ? Object.assign({ id: ui.editId }, b) : null;
  }
  function betLocked(b, slate) { return b.legs.some(function (l) { return closed(slate, (slate.games || {})[l.gameId]); }); }
  var TOKEN = {
    boost: { name: 'Boost', what: 'Any bet. Winnings 25% bigger.', go: 'Boost is on. Tap any pick, or 2 or 3 for a parlay. Your winnings get 25% added.',
      svg: '<path d="M13.5 2 4.5 13.5h5.2L8.5 22l9-11.5h-5.2z"/>' },
    safety: { name: 'Safety Net', what: '3-leg parlay. Miss one, still get paid.', go: 'Safety Net is on. Tap 3 picks for a parlay. Miss one and it still pays as a 2-leg.',
      svg: '<path d="M12 2 4 5v6.2c0 5 3.4 9.2 8 10.8 4.6-1.6 8-5.800 8-10.8V5z"/><path class="cut" d="m8.300 12 2.700 2.700 4.800-5.400"/>' },
    mover: { name: 'Line Mover', what: 'Spread moves 3 or total moves 6, your way.', go: 'Line Mover is on. Every line below is moved your way: spreads by 3, totals by 6. Tap one.',
      svg: '<path d="M7.500 6.500 2 12l5.500 5.500v-3.700h9v3.700L22 12l-5.500-5.500v3.700h-9z"/>' }
  };
  function coin(t, cls) { return '<span class="coin c-' + t + (cls ? ' ' + cls : '') + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + TOKEN[t].svg + '</svg></span>'; }
  function tokenTag(t) { return TOKEN[t] ? '<span class="tok-tag c-' + t + '">' + coin(t, 'mini') + TOKEN[t].name + '</span> ' : ''; }

  function legsText(legs, slate, token) {
    return legs.map(function (l) {
      var g = L.tokenGame(token, l, (slate.games || {})[l.gameId]);
      if (!g) return '<span class="muted">Game removed</span>';
      return '<b>' + esc(L.legLabel(l, g)) + '</b>' + (l.market === 'total' ? ' <span class="muted">' + esc(g.awayAbbr + '@' + g.homeAbbr) + '</span>' : '');
    }).join(' <span class="muted">+</span> ');
  }

  // One compact row per bet. Open bets get an Edit link until the round's first kickoff.
  function ticketHtml(bet, grade, slate, now) {
    var n = bet.legs.length, pill;
    if (grade.status === 'won') pill = '<span class="pill won">Won +' + money(grade.ret - bet.stake) + '</span>';
    else if (grade.status === 'lost') pill = '<span class="pill lost">Lost ' + money(bet.stake) + '</span>';
    else if (grade.status === 'push') pill = '<span class="pill">Push</span>';
    else if (grade.status === 'live') pill = '<span class="pill ' + (grade.value > bet.stake ? 'won">Winning' : grade.value < bet.stake ? 'lost">Losing' : '">Live') + '</span>';
    else pill = '';
    var h = '<div class="tix' + (grade.final ? ' done' : '') + (ui.editId === bet.id ? ' editing' : '') + '"><div class="tix-main"><div>' +
      tokenTag(bet.token) + (n > 1 ? '<span class="ptag">' + n + '-leg parlay</span> ' : '') + legsText(bet.legs, slate, bet.token) + '</div>' +
      '<div class="muted small">' + money(bet.stake) + (grade.final ? '' : ' to win ' + money(L.maxReturn(bet.type, bet.stake, n, bet.token) - bet.stake)) +
      (bet.adminEdit ? ' · ✎ ' + (bet.adminEdit.action === 'added' ? 'added' : 'edited') + ' by admin' : '') + '</div>' +
      (grade.needsReview ? '<div class="flag">⚑ A leg pushed, so this pays as a smaller bet (' + money(grade.ret) + '). Waiting on Jon to confirm.</div>' : '') + '</div>' + pill;
    if (!grade.final && !betLocked(bet, slate, now)) {
      h += ui.editId === bet.id ? '<span class="pill">Editing</span>' : '<button class="link" data-act="editBet" data-id="' + bet.id + '">Edit</button>';
    }
    return h + '</div>';
  }

  function picksView(sid, slate) {
    var all = betsOf(sid), ed = editing(sid), now = Date.now();
    var bal = L.balance(slate, me(), ed ? all.filter(function (b) { return b.id !== ed.id; }) : all);
    var h = lockBanner(slate);
    h += '<div class="balance"><div><span class="muted">Left to bet</span><b>' + money(L.balance(slate, me(), all)) + '</b></div>' +
      '<div><span class="muted">Started with</span><b>' + money(slate.allotment) + '</b></div>' +
      '<div><span class="muted">Min bet</span><b>' + money(slate.minBet) + '</b></div></div>';

    var mine = all.filter(function (b) { return b.playerId === me(); }).map(function (b) { return { bet: b, grade: L.gradeBet(b, slate, live) }; });
    var open = mine.filter(function (x) { return !x.grade.final; }), done = mine.filter(function (x) { return x.grade.final; });
    var held = {};
    open.forEach(function (x) { x.bet.legs.forEach(function (l) { held[l.gameId + '|' + l.market + '|' + l.side] = 1; }); });
    var gone = arr(D().audit).filter(function (a) { return a.action === 'delete' && a.playerId === me() && a.slateId === sid && a.before; });

    h += '<h2>My bets</h2>';
    h += open.length ? '<div class="card tixlist">' + open.map(function (x) { return ticketHtml(x.bet, x.grade, slate, now); }).join('') + '</div>'
      : '<p class="muted pad">' + (done.length ? 'Nothing still in play.' : 'No bets yet. Tap a line below to start.') + '</p>';
    if (done.length || gone.length) {
      h += '<h3 class="sub">Finished</h3><div class="card tixlist">' + done.map(function (x) { return ticketHtml(x.bet, x.grade, slate, now); }).join('') +
        gone.map(function (a) {
          return '<div class="tix done"><div class="tix-main"><div class="muted">' + esc(betText(a.before, slate)) + '</div><div class="muted small">✎ Removed by admin · ' + stamp(a.at) + '</div></div></div>';
        }).join('') + '</div>';
    }

    // Finished games drop off the board. Their results are in the Finished list above.
    var gs = games(slate).filter(function (g) { return L.score(g, live).state !== 'post'; });
    var anyOpen = gs.some(function (g) { return !closed(slate, g); });
    if (slate.tokens === 'on' && anyOpen) {
      h += '<h2>Bonus tokens <span class="tok-sub">3 extra ' + money(L.TOKEN_STAKE) + ' bets, on top of your ' + money(slate.allotment) + '</span></h2><div class="toks">' + L.TOKENS.map(function (t) {
        var used = all.some(function (b) { return b.playerId === me() && b.token === t && !(ed && ed.id === b.id); });
        return '<button class="tok c-' + t + (ui.token === t ? ' on' : '') + (used ? ' used' : '') + '" data-act="token" data-t="' + t + '"' + (used ? ' disabled' : '') + '>' +
          coin(t) + '<b>' + TOKEN[t].name + '</b><small>' + (used ? 'Used' : TOKEN[t].what) + '</small></button>';
      }).join('') + '</div>' + (ui.token ? '<div class="tok-go c-' + ui.token + '">' + coin(ui.token, 'mini') + '<span>' + TOKEN[ui.token].go + '</span></div>'
        : '<p class="hint">Tap a token, then make the pick. Each one is its own ' + money(L.TOKEN_STAKE) + ' bet and a token you never use costs nothing.</p>');
    }
    h += '<h2>Games</h2>';
    if (!gs.length) h += '<p class="muted pad">' + (games(slate).length ? 'Every game on this slate is finished.' : 'No games on this slate yet.') + '</p>';
    h += gs.map(function (g) {
      var locked = closed(slate, g);
      return '<div class="card game' + (locked ? ' locked' : '') + '"><div class="g-head"><span>' + when(g.kickoff) + '</span>' + gameTag(g, locked) + '</div>' +
        '<div class="g-grid"><span></span><span class="col">Spread</span><span class="col">Total</span>' +
        '<span class="team">' + esc(g.awayName) + '</span>' + pickBtn(g, 'spread', 'away', locked, held) + pickBtn(g, 'total', 'over', locked, held) +
        '<span class="team">' + esc(g.homeName) + '</span>' + pickBtn(g, 'spread', 'home', locked, held) + pickBtn(g, 'total', 'under', locked, held) +
        '</div></div>';
    }).join('');
    if (anyOpen) h += '<p class="hint">Tap one line for a straight bet (even money). Tap 2 or 3 for a parlay (2 legs pays 3 to 1, 3 legs pays 6 to 1). <b>' + (byGame(slate) ? 'Each game locks at its own kickoff.' : 'All bets lock when the first game kicks off' + (gs[0].kickoff ? ', ' + when(gs[0].kickoff) : '') + '.') + '</b>' +
      (open.length ? ' <span class="minekey">●</span> marks a line you already have.' : '') + '</p>';
    if (ui.slip.length || ed || ui.token) h += slipHtml(slate, bal, ed);
    return h;
  }

  function stakeDollars() { return Math.round((parseFloat(ui.stake) || 0) * 1000); }

  function slipReturnText() {
    var st = stakeDollars(), n = ui.slip.length;
    if (!st) return 'Enter an amount';
    var ret = L.maxReturn(n > 1 ? 'parlay' : 'straight', st, n);
    return 'Bet ' + money(st) + ' to win ' + money(ret - st) + ' · returns ' + money(ret);
  }

  // The payout line of a token bet.
  function tokenRetHtml() {
    var t = ui.token, st = L.TOKEN_STAKE, n = ui.slip.length, type = n > 1 ? 'parlay' : 'straight';
    if (t === 'safety') {
      if (n < 3) return 'Pick ' + (3 - n) + ' more to finish the parlay';
      return 'All 3 hit: win <b>' + money(L.maxReturn('parlay', st, 3) - st) + '</b> · Miss one: still win <b>' + money(L.maxReturn('parlay', st, 2) - st) + '</b>';
    }
    if (!n) return 'Tap a line on the board';
    var win = L.maxReturn(type, st, n) - st;
    if (t === 'boost') return 'Bet ' + money(st) + ' to win <s>' + money(win) + '</s> <b>' + money(L.maxReturn(type, st, n, 'boost') - st) + '</b> <span class="boosted">BOOSTED</span>';
    return 'Bet ' + money(st) + ' to win <b>' + money(win) + '</b> at the moved line';
  }

  function slipHtml(slate, bal, ed) {
    var n = ui.slip.length, t = ui.token;
    var title = !n ? 'Tap a line to put on this bet' : n === 1 ? 'Straight bet · even money' : n + '-leg parlay · pays ' + (n === 2 ? '3' : '6') + ' to 1';
    if (t) title = TOKEN[t].name + (t === 'safety' ? ' · 3-leg parlay' : t === 'mover' ? ' · straight bet' : n > 1 ? ' · ' + n + '-leg parlay' : ' · straight bet');
    else if (ed && n) title = 'Editing · ' + (n === 1 ? 'straight bet' : n + '-leg parlay');
    var h = '<div class="slip-space"></div><div class="slip' + (ed ? ' editing' : '') + (t ? ' tokslip c-' + t : '') + '"><div class="slip-title"><span class="st-name">' + (t ? coin(t, 'mini') : '') + title + '</span>' +
      '<span>' + (ed ? '<button class="link danger" data-act="cancelBet" data-id="' + ed.id + '">Remove bet</button>' : '') +
      '<button class="link" data-act="slipClear">' + (ed ? 'Undo' : 'Clear') + '</button></span></div>';
    h += ui.slip.map(function (l, i) {
      var g0 = slate.games[l.gameId], g = L.tokenGame(t, l, g0);
      return '<div class="slip-leg"><span>' + (t === 'mover' ? '<s class="muted">' + esc(L.legLabel(l, g0)) + '</s> ' : '') + '<b>' + esc(L.legLabel(l, g)) + '</b> <span class="muted">' + esc(g.awayAbbr + ' @ ' + g.homeAbbr) + '</span></span>' +
        '<button class="x" data-act="slipRemove" data-i="' + i + '" aria-label="Remove">×</button></div>';
    }).join('');
    if (t === 'safety') for (var k = n; k < 3; k++) h += '<div class="slip-leg empty">Pick ' + (k + 1) + ' of 3 · tap a line on the board</div>';
    if (t) return h + '<div class="stake"><span class="tokstake"><b>' + full(L.TOKEN_STAKE) + '</b> bonus bet<small>Set for you. Not from your ' + money(slate.allotment) + '.</small></span>' +
      '<button class="btn primary" data-act="place">' + (ed ? 'Save changes' : 'Place bet') + '</button></div>' +
      '<div class="slip-ret" id="slipRet">' + tokenRetHtml() + '</div></div>';
    h += '<div class="stake"><span class="dollar">$</span><input id="stake" type="text" inputmode="numeric" placeholder="0" value="' + esc(ui.stake) + '"><span class="k">,000</span>' +
      '<button class="btn primary" data-act="place">' + (ed ? 'Save changes' : 'Place bet') + '</button></div>';
    h += '<div class="chips"><button data-act="stake" data-v="min">Min</button><button data-act="stake" data-v="50">+50K</button>' +
      '<button data-act="stake" data-v="100">+100K</button><button data-act="stake" data-v="250">+250K</button>' +
      '<button data-act="stake" data-v="max">All ' + money(bal) + '</button></div>';
    h += '<div class="slip-ret" id="slipRet">' + slipReturnText() + '</div>';
    return h + '</div>';
  }

  var ICON = { win: '✓', loss: '✗', push: '↔' };
  function betHtml(bet, grade, slate, opts) {
    opts = opts || {};
    var n = bet.legs.length;
    var kind = bet.type === 'parlay' ? n + '-leg parlay' : 'Straight';
    var pill;
    if (grade.status === 'won') pill = '<span class="pill won">Won +' + money(grade.ret - bet.stake) + '</span>';
    else if (grade.status === 'lost') pill = '<span class="pill lost">Lost</span>';
    else if (grade.status === 'push') pill = '<span class="pill">Push · stake back</span>';
    else if (grade.status === 'live') pill = '<span class="pill ' + (grade.value > bet.stake ? 'won">Winning' : grade.value < bet.stake ? 'lost">Losing' : '">Live') + '</span>';
    else pill = '<span class="pill">Open</span>';
    var h = '<div class="card bet"><div class="bet-head"><span>' + (opts.who ? '<b>' + esc(playerName(bet.playerId)) + '</b> · ' : '') + kind + ' · ' + money(bet.stake) +
      (grade.final ? '' : ' <span class="muted">to return ' + money(L.maxReturn(bet.type, bet.stake, n, bet.token)) + '</span>') + (bet.token ? ' ' + tokenTag(bet.token) : '') + '</span>' + pill + '</div>';
    h += grade.legs.map(function (l) {
      var g = (slate.games || {})[l.gameId];
      if (!g) return '<div class="leg muted">Game removed</div>';
      if (!closed(slate, g) && !opts.admin && bet.playerId !== me()) return '<div class="leg muted"><span class="ico">🔒</span>Hidden until ' + (byGame(slate) ? 'kickoff' : 'the first kickoff') + '</div>';
      var cls = l.r ? (l.state === 'post' ? l.r : l.r + ' trending') : '';
      return '<div class="leg ' + cls + '"><span class="ico">' + (l.r ? ICON[l.r] : '•') + '</span><b>' + esc(L.legLabel(l, L.tokenGame(bet.token, l, g))) + '</b> <span class="muted">' +
        esc(g.awayAbbr + ' @ ' + g.homeAbbr) + '</span></div>';
    }).join('');
    if (bet.adminEdit) h += '<div class="adminmark">✎ ' + (bet.adminEdit.action === 'added' ? 'Added' : 'Edited') + ' by admin · ' + stamp(bet.adminEdit.at) + '</div>';
    if (grade.needsReview) h += '<div class="flag">⚑ A leg pushed, so this pays as a smaller bet (' + money(grade.ret) + '). Waiting on Jon to confirm.</div>';
    if (opts.admin) h += '<button class="link" data-act="betFormEdit" data-id="' + bet.id + '">Edit</button> <button class="link danger" data-act="adminDelBet" data-id="' + bet.id + '">Delete</button>';
    return h + '</div>';
  }

  /* ---------- Live board: standings only ---------- */
  // Season standings: every round in this pool added up. Tapping a name shows the
  // round-by-round totals and that player's bets in the round picked at the top.
  function liveView(sid, slate, pid) {
    var now = Date.now(), ps = players();
    var rounds = slatesOf(pid).map(function (s) {
      var by = {};
      L.standings(s, ps, betsOf(s.id), live, now).forEach(function (r) { by[r.playerId] = r; });
      return { id: s.id, name: s.name, started: L.slateStarted(s, live, now), by: by };
    });
    var rows = ps.map(function (p) {
      var row = { playerId: p.id, name: p.name, total: 0, inPlay: 0 };
      rounds.forEach(function (rd) { row.total += rd.by[p.id].total; if (rd.started) row.inPlay += rd.by[p.id].inPlay; });
      return row;
    }).sort(function (a, b) { return b.total - a.total || a.name.localeCompare(b.name); });
    var sign = function (n) { return (n > 0 ? '+' : '') + full(n); }, cls = function (n) { return n > 0 ? ' up' : n < 0 ? ' down' : ''; };
    var h = '<div class="refresh"><span class="muted">' + (liveErr ? 'Scores unavailable: ' + esc(liveErr) : liveAt ? 'Scores updated ' + new Date(liveAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : 'Scores from ESPN') +
      '</span><button class="link" data-act="refresh">Refresh</button></div>';
    h += '<h2>Season standings</h2><p class="hint">Every round this season added up. In each round you are down whatever you have bet once its first game kicks off, and money comes back as each bet settles. Money you never bet is not lost. Tap a name for the round-by-round totals and bets.</p>';
    h += rows.map(function (r, i) {
      var open = ui.open['p:' + r.playerId], cur = (rounds.filter(function (rd) { return rd.id === sid; })[0] || {}).by;
      return '<div class="card stand' + (r.playerId === me() ? ' me' : '') + '"><button class="stand-row" data-act="toggle" data-k="p:' + r.playerId + '">' +
        '<span class="rank">' + (i + 1) + '</span><span class="name">' + esc(r.name) + '<small>' + full(r.inPlay) + ' still in play</small></span>' +
        '<b class="tot' + cls(r.total) + '">' + sign(r.total) + '</b></button>' +
        (open ? '<div class="stand-bets">' + rounds.map(function (rd) {
          return '<div class="rd-row"><span>' + esc(rd.name) + '</span><b class="' + cls(rd.by[r.playerId].total).trim() + '">' + (rd.started ? sign(rd.by[r.playerId].total) : 'Not started') + '</b></div>';
        }).join('') + (cur ? '<div class="rd-head">Bets in ' + esc(slate.name) + '</div>' +
          (cur[r.playerId].bets.map(function (x) { return betHtml(x.bet, x.grade, slate); }).join('') || '<p class="muted pad">No bets.</p>') : '') + '</div>' : '') + '</div>';
    }).join('');
    return h;
  }

  /* ---------- Rooting guide ---------- */
  /* One line of advice for me on one line of one game. root is that game's entry
     from L.rooting. If I have a bet on this line, just say so. If not, root against
     the side holding the most of the other guys' money (parlay stakes count in full). */
  function rootFor(root, g, market) {
    if (!L.hasLine(g, market)) return '';
    var sides = market === 'spread' ? ['away', 'home'] : ['over', 'under'];
    var now = L.legResult({ market: market, side: sides[0] }, g, live);
    if (now.state === 'post' || (market === 'total' && now.r)) return ''; // already decided
    var label = function (x) { return esc(L.legLabel({ market: market, side: x }, g)); };
    var mine = sides.filter(function (x) { return root[market][x].some(function (e) { return e.playerId === me(); }); });
    if (mine.length) return '<div class="best">Your bet: <b>' + mine.map(label).join(' and ') + '</b></div>';
    var others = sides.map(function (x) { return root[market][x].reduce(function (t, e) { return t + e.straight + e.parlay; }, 0); });
    if (others[0] === others[1]) return '<div class="best muted">' + (market === 'spread' ? 'Spread' : 'Total') + ': ' + (others[0] ? 'the other guys\' money is even, so it makes no difference to you.' : 'nobody has money on it.') + '</div>';
    var good = others[0] < others[1] ? 0 : 1, bad = 1 - good;
    return '<div class="best">👉 Root for <b>' + label(sides[good]) + '</b>: the other guys have ' + money(others[bad]) + ' on ' + label(sides[bad]) +
      (others[good] ? ' and ' + money(others[good]) + ' on ' + label(sides[good]) : '') + '.</div>';
  }

  function rootView(sid, slate) {
    var bets = betsOf(sid), all = players(), now = Date.now();
    // Other people's picks stay hidden until the round's first kickoff.
    var each = byGame(slate), any = started(slate);
    var root = L.rooting(slate, bets, live, function (b, l) { return b.playerId === me() || closed(slate, slate.games[l.gameId]); });
    function side(g, market, s) {
      var list = root[g.id][market][s].slice().sort(function (a, b) { return (b.straight + b.parlay) - (a.straight + a.parlay); });
      var sum = list.reduce(function (t, e) { return t + e.straight + e.parlay; }, 0);
      var res = L.legResult({ market: market, side: s }, g, live);
      return '<div class="side' + (res.r === 'win' ? ' winning' : '') + '"><div class="side-head"><b>' + esc(L.legLabel({ market: market, side: s }, g)) + '</b><span>' + (sum ? money(sum) : '—') + '</span></div>' +
        list.map(function (e) {
          return '<div class="rooter' + (e.playerId === me() ? ' me' : '') + '"><span>' + esc(playerName(e.playerId)) + '</span><span>' +
            (e.straight ? money(e.straight) : '') + (e.straight && e.parlay ? ' + ' : '') + (e.parlay ? money(e.parlay) + ' <i>parlay</i>' : '') + '</span></div>';
        }).join('') + '</div>';
    }
    var h = '<p class="hint">Once the round\'s first game kicks off you see everyone\'s money on every game. On a line you didn\'t bet, root against wherever the other guys have the most money. “Parlay” means the money is riding on a parlay leg. Dead parlays are left out.</p>';
    // Games in progress first, then upcoming, then the parlays, then finals.
    var order = { 'in': 0, pre: 1, post: 2 };
    function gameCard(g) {
      var r = root[g.id], inGame = {}, shown = closed(slate, g);
      [r.spread.away, r.spread.home, r.total.over, r.total.under].forEach(function (list) { list.forEach(function (e) { inGame[e.playerId] = 1; }); });
      var none = all.filter(function (p) { return !inGame[p.id]; }).map(function (p) { return p.name; });
      var sc = L.score(g, live);
      return '<div class="card root"><div class="g-head"><span><b>' + (sc.state === 'pre' ? esc(g.awayName + ' @ ' + g.homeName) + '</b> · ' + when(g.kickoff)
        : esc(g.awayAbbr) + ' ' + sc.away + ' – ' + esc(g.homeAbbr) + ' ' + sc.home + '</b>') + '</span>' + gameTag(g, shown) + '</div>' +
        (shown ? rootFor(r, g, 'spread') + rootFor(r, g, 'total') : '<div class="best muted">🔒 Everyone else\'s picks show when ' + (each ? 'this game' : 'the first game') + ' kicks off. Until then you only see your own.</div>') +
        '<div class="sides">' + side(g, 'spread', 'away') + side(g, 'spread', 'home') + '</div>' +
        '<div class="sides">' + side(g, 'total', 'over') + side(g, 'total', 'under') + '</div>' +
        (shown && none.length ? '<div class="none muted">No action: ' + esc(none.join(', ')) + '</div>' : '') + '</div>';
    }
    var gs = games(slate).sort(function (a, b) { return order[L.score(a, live).state] - order[L.score(b, live).state]; });
    var isDone = function (g) { return L.score(g, live).state === 'post'; };
    h += gs.filter(function (g) { return !isDone(g); }).map(gameCard).join('');
    var shown = each || any;
    var pars = bets.filter(function (b) { return b.type === 'parlay' && (shown || b.playerId === me()); })
      .map(function (b) { return { bet: b, grade: L.gradeBet(b, slate, live) }; })
      .sort(function (a, b) { return a.grade.final - b.grade.final; });
    h += '<h2>Parlays</h2>' + (each ? '<p class="hint">A leg stays hidden until its game kicks off.</p>' : shown ? '' : '<p class="hint">Everyone else\'s parlays show when the first game kicks off.</p>') +
      (pars.map(function (x) { return betHtml(x.bet, x.grade, slate, { who: true }); }).join('') || '<p class="muted pad">' + (shown ? 'Nobody played a parlay.' : 'You have no parlays.') + '</p>');
    var fin = gs.filter(isDone);
    if (fin.length) h += '<h2>Finished games</h2>' + fin.map(gameCard).join('');
    return h;
  }

  /* ---------- History (past seasons, from js/history.js) ---------- */
  function historyView(pid) {
    var hist = (window.JBB_HISTORY || {})[pid];
    if (!hist) return '<p class="muted pad">No past seasons for this pool yet.</p>';
    var sum = function (list) { return list.reduce(function (t, v) { return t + (v || 0); }, 0); };
    var rows = hist.players.map(function (r) { return { name: r[0], seasons: r.slice(1), total: sum(r.slice(1)) }; })
      .sort(function (a, b) { return b.total - a.total; });
    var book = hist.seasons.map(function (x, i) { return -sum(rows.map(function (r) { return r.seasons[i]; })); });
    var maxSeason = Math.max.apply(null, rows.map(function (r) { return Math.max.apply(null, r.seasons.map(Math.abs)); }));
    var maxTotal = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.total); }));
    // Season winner = biggest net winnings that season.
    var titles = {};
    var champ = hist.seasons.map(function (x, i) {
      var best = rows.reduce(function (b, r) { return r.seasons[i] != null && (!b || r.seasons[i] > b.seasons[i]) ? r : b; }, null);
      if (best) titles[best.name] = (titles[best.name] || 0) + 1;
      return best && best.name;
    });
    // Millions to one decimal; anything under a million in thousands ($925K).
    var m1 = function (v) {
      var a = Math.abs(v);
      return (v < 0 ? '-' : '') + '$' + (a < 1e6 ? Math.round(a / 1e3) + 'K' : (Math.round(a / 1e5) / 10).toFixed(1) + 'M');
    };
    // Greener for bigger wins, redder for bigger losses, like the spreadsheet.
    function cell(v, max, cls) {
      if (v == null) return '<td class="' + (cls || '') + '"></td>';
      var a = (0.12 + 0.6 * Math.min(1, Math.abs(v) / max)).toFixed(2);
      return '<td class="' + (cls || '') + '" style="background-image:linear-gradient(rgba(' + (v >= 0 ? '47,209,122,' : '255,107,107,') + (v === 0 ? 0 : a) + '),rgba(' + (v >= 0 ? '47,209,122,' : '255,107,107,') + (v === 0 ? 0 : a) + '))">' + m1(v) + '</td>';
    }
    var h = '<h2>All-time standings</h2><p class="hint">Net winnings by season. Gold box = won that season. Swipe sideways for older years.</p><div class="hist"><table><thead><tr><th class="stick">Player</th><th>All-time</th>' +
      hist.seasons.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>';
    h += rows.map(function (r, i) {
      var t = titles[r.name];
      return '<tr><td class="stick"><span class="muted">' + (i + 1) + '</span> ' + esc(r.name) + (t ? ' <span class="titles">🏆x' + t + '</span>' : '') + '</td>' + cell(r.total, maxTotal, 'all') +
        r.seasons.map(function (v, j) { return cell(v, maxSeason, champ[j] === r.name ? 'champ' : ''); }).join('') + '</tr>';
    }).join('');
    h += '<tr class="book"><td class="stick">Sportsbook</td>' + cell(sum(book), Math.abs(sum(book)) || 1, 'all') +
      book.map(function (v) { return cell(v, Math.max.apply(null, book.map(Math.abs))); }).join('') + '</tr>';
    return h + '</tbody></table></div>';
  }

  /* ---------- Admin ---------- */
  // An input that saves straight into the data tree when changed.
  function field(path, type, value, extra) {
    var id = 'f_' + path.replace(/[^a-zA-Z0-9]/g, '_');
    if (type === 'bool') return '<input id="' + id + '" type="checkbox" data-set="' + path + '" data-type="bool"' + (value ? ' checked' : '') + ' ' + (extra || '') + '>';
    var v = value == null ? '' : type === 'k' ? value / 1000 : type === 'dt' ? toLocalInput(value) : value;
    return '<input id="' + id + '" type="' + (type === 'dt' ? 'datetime-local' : 'text') + '" data-set="' + path + '" data-type="' + type + '" value="' + esc(v) + '" ' + (extra || '') + '>';
  }

  function adminView() {
    var d = D(), pid = curPool(), sid = curSlateId(), slate = sid && d.slates[sid];
    var h = '<header class="top"><div class="brand">JBB Book · Admin</div><span><button class="link" data-act="tab" data-tab="picks">← Back to the app</button> ' +
      '<button class="link" data-act="adminLogout">Lock admin</button></span></header><main class="admin">';
    if (!Store.shared) h += '<div class="banner warn"><b>No shared database yet.</b> Everything here is saved on this device only. Other phones will not see changes you make here until the database is connected.</div>';

    h += '<div class="agrid">';
    h += '<section class="card"><h2>Players</h2>' + players().map(function (p) {
      return '<div class="arow">' + field('players/' + p.id + '/name', 'text', p.name) +
        (p.pin ? '<button class="link" data-act="resetPin" data-id="' + p.id + '">Reset PIN</button>' : '<span class="tag">No PIN yet</span>') +
        '<button class="link danger" data-act="delPlayer" data-id="' + p.id + '">Remove</button></div>';
    }).join('') + '<div class="arow"><input id="newPlayer" type="text" placeholder="New player name"><button class="btn" data-act="addPlayer">Add</button></div>' +
      '<p class="hint">Guys create their own login with the pool code. You can fix the name shown here. “Reset PIN” (or “No PIN yet”) means the next PIN typed for that name becomes the new one.</p></section>';

    h += '<section class="card"><h2>Codes</h2><label>Pool code (needed once, to create a login)' + field('settings/poolPassword', 'text', d.settings.poolPassword) + '</label>' +
      '<label>Admin password (Jon only)' + field('settings/adminPassword', 'text', d.settings.adminPassword) + '</label></section>';

    h += '<section class="card"><h2>Pools</h2>' + pools().map(function (p) {
      return '<div class="arow"><input type="radio" name="poolPick" data-ui="poolId" value="' + p.id + '"' + (p.id === pid ? ' checked' : '') + ' title="Work on this pool">' +
        field('pools/' + p.id + '/name', 'text', p.name) + '</div>';
    }).join('') + '<div class="arow"><input id="newPool" type="text" placeholder="New pool name"><button class="btn" data-act="addPool">Add</button></div>' +
      '<p class="hint">New pools use the $1 Million Picks rules for now.</p></section>';

    h += '<section class="card"><h2>Slates in ' + esc((d.pools[pid] || {}).name) + '</h2>' + slatesOf(pid).map(function (s) {
      var active = d.pools[pid].activeSlateId === s.id;
      return '<div class="arow"><button class="btn' + (s.id === sid ? ' primary' : '') + '" data-act="editSlate" data-id="' + s.id + '">' + esc(s.name) + '</button>' +
        (active ? '<span class="tag final">Shown to players</span>' : '<button class="link" data-act="activeSlate" data-id="' + s.id + '">Show to players</button>') + '</div>';
    }).join('') + '<div class="arow"><input id="newSlate" type="text" placeholder="New slate name, e.g. Round 2"><button class="btn" data-act="addSlate">Add</button></div></section>';
    h += '</div>';

    if (slate) h += slateEditor(sid, slate);
    return h + '</main>';
  }

  // "Straight $200K: BYU -1.5" — one line describing a bet.
  function betText(b, slate) {
    return (TOKEN[b.token] ? TOKEN[b.token].name + ' token · ' : '') + (b.type === 'parlay' ? b.legs.length + '-leg parlay ' : 'Straight ') + money(b.stake) + ': ' + b.legs.map(function (l) {
      var g = L.tokenGame(b.token, l, (slate.games || {})[l.gameId]);
      return g ? L.legLabel(l, g) + (l.market === 'total' ? ' ' + g.awayAbbr + '@' + g.homeAbbr : '') : 'removed game';
    }).join(' + ');
  }

  // Jon adds or fixes a bet for a player. Allowed after kickoff, with a warning; always logged.
  function adminBetForm(sid, slate) {
    var f = ui.betForm, gs = games(slate), now = Date.now();
    if (!f) return '<div class="arow"><button class="btn primary" data-act="betFormNew">Add a bet for a player</button></div>';
    var left = D().players[f.playerId] ? L.balance(slate, f.playerId, betsOf(sid).filter(function (b) { return b.id !== f.id; })) : null;
    var late = f.legs.some(function (l) { return l.g && closed(slate, slate.games[l.g]); });
    var h = '<div class="card betform" id="betForm"><h2>' + (f.id ? 'Edit bet for ' + esc(playerName(f.playerId)) : 'Add a bet for a player') + '</h2><div class="formrow">' +
      '<label>Player<select id="bfPlayer" data-bf="playerId"' + (f.id ? ' disabled' : '') + '><option value="">Pick a player…</option>' + players().map(function (pl) {
        return '<option value="' + pl.id + '"' + (f.playerId === pl.id ? ' selected' : '') + '>' + esc(pl.name) + '</option>'; }).join('') + '</select></label>' +
      '<label>Bet amount (in $ thousands)<input id="bfStake" type="text" inputmode="numeric" data-bf="stake" value="' + esc(f.stake) + '"></label>' +
      (slate.tokens === 'on' ? '<label>Bonus token<select id="bfToken" data-bf="token"><option value="">None (normal bet)</option>' + L.TOKENS.map(function (t) {
        return '<option value="' + t + '"' + (f.token === t ? ' selected' : '') + '>' + TOKEN[t].name + ' token (' + money(L.TOKEN_STAKE) + ')</option>'; }).join('') + '</select></label>' : '') + '</div>' +
      (left != null ? '<p class="hint">' + esc(playerName(f.playerId)) + ' has ' + money(left) + ' to bet' + (f.id ? ' (not counting this bet)' : '') + '. Minimum bet ' + money(slate.minBet) + '.</p>' : '');
    h += f.legs.map(function (l, i) {
      var g = slate.games[l.g];
      return '<div class="formrow"><label>' + (i === 0 ? 'Pick' : 'Parlay leg ' + (i + 1) + ' (optional)') + '<select id="bfG' + i + '" data-bf="g' + i + '"><option value="">' + (i === 0 ? 'Choose a game…' : 'None') + '</option>' +
        gs.map(function (x) { return '<option value="' + x.id + '"' + (l.g === x.id ? ' selected' : '') + '>' + esc(x.awayName + ' @ ' + x.homeName) + '</option>'; }).join('') + '</select></label>' +
        '<label>Side<select id="bfP' + i + '" data-bf="p' + i + '"' + (g ? '' : ' disabled') + '><option value="">Choose…</option>' +
        (g ? [['spread', 'away'], ['spread', 'home'], ['total', 'over'], ['total', 'under']].map(function (o) {
          var v = o[0] + '|' + o[1];
          return '<option value="' + v + '"' + (l.p === v ? ' selected' : '') + (L.hasLine(g, o[0]) ? '' : ' disabled') + '>' + esc(L.legLabel({ market: o[0], side: o[1] }, g)) + '</option>';
        }).join('') : '') + '</select></label></div>';
    }).join('');
    if (late) h += '<div class="banner warn"><b>⚠️ Betting has already closed on a game in this bet.</b> You can still save this. It will be marked “by admin” on the bet and recorded in the change log.</div>';
    return h + '<div class="arow"><span><button class="btn primary" data-act="betFormSave">' + (f.id ? 'Save changes' : 'Add bet') + '</button> <button class="btn" data-act="betFormCancel">Cancel</button></span></div></div>';
  }

  // Find games on ESPN and add them to the slate.
  function espnFinder(slate) {
    var h = '';
    var today = toLocalInput(new Date().toISOString()).slice(0, 10), week = toLocalInput(new Date(Date.now() + 6 * 864e5).toISOString()).slice(0, 10);
    h += '<h3>Add games</h3><div class="formrow"><label>From<input id="espnFrom" type="date" value="' + ((ui.espn || {}).from || today) + '"></label>' +
      '<label>To<input id="espnTo" type="date" value="' + ((ui.espn || {}).to || week) + '"></label>' +
      '<label>League<select id="espnLeague">' + [['college-football', 'College football'], ['nfl', 'NFL']].map(function (v) {
        return '<option value="' + v[0] + '"' + (((ui.espn || {}).league || slate.league) === v[0] ? ' selected' : '') + '>' + v[1] + '</option>'; }).join('') + '</select></label>' +
      '<button class="btn" data-act="espnFind">Find games on ESPN</button></div>';
    if (ui.espn && ui.espn.msg) h += '<p class="muted">' + esc(ui.espn.msg) + '</p>';
    if (ui.espn && ui.espn.events) {
      h += '<div class="espnlist">' + ui.espn.events.map(function (e, i) {
        var have = !!(slate.games || {})['g' + e.espnId];
        return '<div class="arow"><span><b>' + esc(e.awayName + ' @ ' + e.homeName) + '</b> · ' + when(e.kickoff, true) + (e.note ? ' <span class="muted">· ' + esc(e.note) + '</span>' : '') + '</span>' +
          (have ? '<span class="tag final">On the slate</span>' : '<button class="btn" data-act="espnAdd" data-i="' + i + '">Add</button>') + '</div>';
      }).join('') + '</div>';
    }
    return h;
  }

  // The quick admin screen inside the app: pick games, set and lock the lines, see who still has to bet.
  function quickAdmin(sid, slate) {
    var p = 'slates/' + sid + '/', locked = !!slate.linesLocked, dis = locked ? 'disabled' : '', gs = games(slate), bets = betsOf(sid);
    var h = '<div class="qa"><h2>Admin · ' + esc(slate.name) + '</h2><p class="hint">Pick the round in the dropdown above. Changes save as you make them.</p>';
    h += '<div class="lockbox ' + (locked ? 'ok' : 'warn') + '"><span>' + (locked ? '🔒 <b>Lines are LOCKED.</b> Unlock to change a number.' : '⚠️ <b>Lines are NOT locked.</b>') + '</span>' +
      '<button class="btn ' + (locked ? '' : 'primary') + '" data-act="toggleLock">' + (locked ? 'Unlock lines' : 'Lock all lines') + '</button></div>';

    h += '<h2>Lines</h2><p class="hint">The spread is the <b>home team\'s</b> line (the second team): −6.5 means the home team is favored by 6.5.</p>';
    h += gs.map(function (g) {
      var gp = p + 'games/' + g.id + '/';
      return '<div class="card qa-game"><div class="g-head"><span><b>' + esc(g.awayAbbr + ' @ ' + g.homeAbbr) + '</b> · ' + when(g.kickoff) + '</span>' +
        '<button class="link danger" data-act="delGame" data-id="' + g.id + '">Remove</button></div><div class="qa-lines">' +
        '<label>' + esc(g.homeAbbr) + ' spread' + field(gp + 'spread', 'num', g.spread, 'class="num" inputmode="text" placeholder="-6.5" ' + dis) + '</label>' +
        '<label>Total' + field(gp + 'total', 'num', g.total, 'class="num" inputmode="decimal" placeholder="51.5" ' + dis) + '</label>' +
        '<span class="muted small">' + (L.hasLine(g, 'spread') ? esc(L.legLabel({ market: 'spread', side: 'away' }, g) + ' / ' + L.legLabel({ market: 'spread', side: 'home' }, g)) : 'no spread yet') + '</span></div></div>';
    }).join('') || '<p class="muted pad">No games on this round yet. Add some below.</p>';
    if (!locked && gs.length) h += '<div class="arow"><button class="btn" data-act="fillLines">Fill empty lines with ESPN\'s numbers</button></div>';

    h += '<div class="card">' + espnFinder(slate) + '</div>';

    var by = {}, tk = {};
    bets.forEach(function (b) { if (b.token) tk[b.playerId] = (tk[b.playerId] || 0) + 1; else by[b.playerId] = (by[b.playerId] || 0) + b.stake; (by[b.playerId] = by[b.playerId] || 0); });
    var ps = players(), none = ps.filter(function (x) { return !(x.id in by); }), part = ps.filter(function (x) { return (x.id in by) && by[x.id] < slate.allotment; }),
      done = ps.filter(function (x) { return by[x.id] >= slate.allotment; });
    var tokNote = function (x) { return slate.tokens === 'on' ? ' <span class="muted small">· ' + (tk[x.id] || 0) + ' of 3 tokens</span>' : ''; };
    var list = function (title, cls, arr2, extra) {
      return '<div class="qa-who"><b class="' + cls + '">' + title + ' (' + arr2.length + ')</b>' + (arr2.map(function (x) {
        return '<div class="rd-row"><span>' + esc(x.name) + tokNote(x) + '</span><span>' + extra(x) + '</span></div>'; }).join('') || '<div class="rd-row muted">Nobody</div>') + '</div>';
    };
    h += '<h2>Who has picked</h2><div class="card stand">' +
      list('No picks yet', 'down', none, function () { return money(slate.allotment) + ' left'; }) +
      list('Started, money left', 'gold', part, function (x) { return money(slate.allotment - by[x.id]) + ' left'; }) +
      list('All in', 'up', done, function () { return '✓'; }) + '</div>';
    h += '<div class="arow"><button class="link" data-act="tab" data-tab="admin">Open the full admin page →</button></div>';
    return h + '</div>';
  }

  function slateEditor(sid, slate) {
    var p = 'slates/' + sid + '/', locked = !!slate.linesLocked, dis = locked ? 'disabled' : '';
    var gs = games(slate), bets = betsOf(sid);
    var h = '<section class="card"><h2>Slate: ' + esc(slate.name) + '</h2><div class="formrow">' +
      '<label>Name' + field(p + 'name', 'text', slate.name) + '</label>' +
      '<label>Each player starts with<select id="f_allot" data-set="' + p + 'allotment" data-type="int">' +
      [1000000, 2000000].map(function (v) { return '<option value="' + v + '"' + (slate.allotment === v ? ' selected' : '') + '>' + money(v) + '</option>'; }).join('') + '</select></label>' +
      '<label>Minimum bet (in $ thousands)' + field(p + 'minBet', 'k', slate.minBet, 'inputmode="numeric"') + '</label>' +
      '<label>Bets lock<select id="f_lockMode" data-set="' + p + 'lockMode" data-type="text">' +
      [['round', 'All at the first kickoff'], ['game', 'Game by game']].map(function (v) { return '<option value="' + v[0] + '"' + ((slate.lockMode || 'round') === v[0] ? ' selected' : '') + '>' + v[1] + '</option>'; }).join('') + '</select></label>' +
      '<label>Bonus tokens<select id="f_tokens" data-set="' + p + 'tokens" data-type="text">' +
      [['off', 'Off'], ['on', 'On: 3 tokens, ' + money(L.TOKEN_STAKE) + ' each']].map(function (v) { return '<option value="' + v[0] + '"' + ((slate.tokens || 'off') === v[0] ? ' selected' : '') + '>' + v[1] + '</option>'; }).join('') + '</select></label>' +
      '<label>Default league<select id="f_league" data-set="' + p + 'league" data-type="text">' +
      [['college-football', 'College football'], ['nfl', 'NFL']].map(function (v) { return '<option value="' + v[0] + '"' + (slate.league === v[0] ? ' selected' : '') + '>' + v[1] + '</option>'; }).join('') + '</select></label></div>';

    h += '<div class="lockbox ' + (locked ? 'ok' : 'warn') + '"><span>' + (locked ? '🔒 <b>Lines are LOCKED.</b> Players see them as official. Unlock to change a number.'
      : '⚠️ <b>Lines are NOT locked.</b> Players can bet but are told the numbers may move.') + '</span>' +
      '<button class="btn ' + (locked ? '' : 'primary') + '" data-act="toggleLock">' + (locked ? 'Unlock lines' : 'Lock all lines') + '</button></div>';

    h += '<h3>Games and lines</h3><p class="hint">The spread you type is the <b>home team\'s</b> line: −6.5 means the home team is favored by 6.5, +3 means the home team is a 3-point underdog.</p>';
    h += '<div class="tablewrap"><table><thead><tr><th>Game (away @ home)</th><th>Kickoff (your time)</th><th>Home spread</th><th>Total</th><th>Reads as</th><th>Score</th><th>Manual score</th><th></th></tr></thead><tbody>';
    h += gs.map(function (g) {
      var gp = p + 'games/' + g.id + '/', sc = L.score(g, live), m = g.manual || {};
      var reads = (L.hasLine(g, 'spread') ? esc(L.legLabel({ market: 'spread', side: 'away' }, g) + ' / ' + L.legLabel({ market: 'spread', side: 'home' }, g)) : '<span class="bad">no spread</span>') +
        ' · ' + (L.hasLine(g, 'total') ? 'O/U ' + g.total : '<span class="bad">no total</span>');
      return '<tr><td><b>' + esc(g.awayName) + ' @ ' + esc(g.homeName) + '</b><br><span class="muted">' + esc(g.awayAbbr + ' @ ' + g.homeAbbr) + (g.espnId ? '' : ' · no ESPN scores') + '</span></td>' +
        '<td>' + field(gp + 'kickoff', 'dt', g.kickoff) + '</td>' +
        '<td>' + field(gp + 'spread', 'num', g.spread, 'class="num" inputmode="decimal" placeholder="-6.5" ' + dis) + '</td>' +
        '<td>' + field(gp + 'total', 'num', g.total, 'class="num" inputmode="decimal" placeholder="51.5" ' + dis) + '</td>' +
        '<td>' + reads + '</td>' +
        '<td>' + (sc.state === 'pre' ? '<span class="muted">Not started</span>' : sc.away + '–' + sc.home + ' <span class="muted">' + esc(sc.detail) + '</span>') + '</td>' +
        '<td class="manual"><label title="Use the score typed here instead of ESPN">' + field(gp + 'manual/on', 'bool', m.on) + ' use</label> ' +
        field(gp + 'manual/away', 'int', m.away, 'class="num sm" placeholder="' + esc(g.awayAbbr) + '"') + field(gp + 'manual/home', 'int', m.home, 'class="num sm" placeholder="' + esc(g.homeAbbr) + '"') +
        ' <label>' + field(gp + 'manual/final', 'bool', m.final) + ' final</label></td>' +
        '<td><button class="link danger" data-act="delGame" data-id="' + g.id + '">Remove</button></td></tr>';
    }).join('') || '<tr><td colspan="8" class="muted">No games yet. Add some below.</td></tr>';
    h += '</tbody></table></div>';
    if (!locked) h += '<button class="btn" data-act="fillLines">Fill empty lines with ESPN\'s current numbers</button>';

    h += espnFinder(slate);
    h += '<details><summary>Add a game by hand (no ESPN scores)</summary><div class="formrow">' +
      '<label>Away team<input id="mgAway" type="text"></label><label>Short<input id="mgAwayAb" type="text" class="num" placeholder="TEX"></label>' +
      '<label>Home team<input id="mgHome" type="text"></label><label>Short<input id="mgHomeAb" type="text" class="num" placeholder="OSU"></label>' +
      '<label>Kickoff<input id="mgKick" type="datetime-local"></label><button class="btn" data-act="addGameManual">Add game</button></div></details>';

    // Parlays with a pushed leg
    var graded = bets.map(function (b) { return { bet: b, grade: L.gradeBet(b, slate, live) }; });
    var review = graded.filter(function (x) { return x.grade.needsReview || (x.bet.review && x.grade.final); });
    h += '<h3>Pushed parlay legs to confirm' + (review.filter(function (x) { return x.grade.needsReview; }).length ? ' <span class="tag livetag">Needs you</span>' : '') + '</h3>';
    h += review.length ? review.map(function (x) {
      return '<div class="reviewrow">' + betHtml(x.bet, x.grade, slate, { who: true }) + '<div>' +
        (x.grade.needsReview ? '<button class="btn primary" data-act="confirmReview" data-id="' + x.bet.id + '">Confirm ' + money(x.grade.ret) + '</button> '
          : '<span class="tag final">Confirmed at ' + money(x.grade.ret) + '</span> ') +
        '<button class="btn" data-act="overrideReview" data-id="' + x.bet.id + '">Set a different payout</button></div></div>';
    }).join('') : '<p class="muted">None. If a parlay leg pushes, it shows up here: the app drops that leg and pays the smaller bet, and you confirm or change it.</p>';

    h += '<h3>All bets on this slate (' + bets.length + ')</h3>' + adminBetForm(sid, slate);
    h += '<div class="arow"><label class="inline">Show <select id="betFilter" data-ui="betFilter"><option value="">everyone</option>' + players().map(function (pl) {
      return '<option value="' + pl.id + '"' + (ui.betFilter === pl.id ? ' selected' : '') + '>' + esc(pl.name) + '</option>'; }).join('') + '</select></label></div>';
    h += '<div class="betgrid">' + graded.filter(function (x) { return !ui.betFilter || x.bet.playerId === ui.betFilter; })
      .map(function (x) { return betHtml(x.bet, x.grade, slate, { who: true, admin: true }); }).join('') + '</div>';
    var log = arr(D().audit).filter(function (a) { return a.slateId === sid; }).sort(function (a, b) { return b.at - a.at; });
    h += '<details><summary>Admin change log (' + log.length + ')</summary>' + (log.map(function (a) {
      return '<div class="logrow"><b>' + stamp(a.at) + '</b> · ' + esc(a.playerName || playerName(a.playerId)) + ' · ' +
        (a.action === 'create' ? 'added ' + esc(betText(a.after, slate)) : a.action === 'delete' ? 'deleted ' + esc(betText(a.before, slate))
          : 'changed ' + esc(betText(a.before, slate)) + ' → ' + esc(betText(a.after, slate))) + '</div>';
    }).join('') || '<p class="muted">Nothing yet. Every bet you add, change or delete for a player is recorded here.</p>') + '</details>';
    h += '<div class="arow dangerzone"><button class="link danger" data-act="clearBets">Delete ALL bets on this slate</button>' +
      '<button class="link danger" data-act="delSlate">Delete this slate</button></div></section>';
    return h;
  }

  /* ---------- actions ---------- */
  // PINs are stored scrambled, not as typed. This keeps honest people honest; it is not bank-grade.
  function hashPin(playerId, pin) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(playerId + ':' + pin)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    });
  }

  function val(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function nextOrder(map) { return arr(map).reduce(function (m, x) { return Math.max(m, x.order || 0); }, 0) + 1; }
  // Every admin add / change / delete of a bet is written to the change log.
  function logAdmin(action, betId, before, after) {
    var b = after || before;
    Store.set('audit/' + Store.newId(), { at: Date.now(), by: 'admin', action: action, betId: betId, playerId: b.playerId, playerName: playerName(b.playerId), slateId: b.slateId, before: before || null, after: after || null });
  }
  function adminRemoveBet(id) {
    var b = (D().bets || {})[id]; if (!b) return;
    logAdmin('delete', id, JSON.parse(JSON.stringify(b)), null);
    Store.remove('bets/' + id);
  }
  function removeBets(test) { arr(D().bets).forEach(function (b) { if (test(b)) adminRemoveBet(b.id); }); }
  function blankBetForm() { return { id: null, playerId: ui.betFilter || '', stake: '', legs: [{ g: '', p: '' }, { g: '', p: '' }, { g: '', p: '' }] }; }

  var actions = {
    hist: function (el) { ui.hist = !!el.dataset.v; },
    tab: function (el) {
      ui.tab = el.dataset.tab; ui.hist = false;
      history.replaceState(null, '', ui.tab === 'admin' ? '#admin' : location.pathname + location.search);
      window.scrollTo(0, 0);
      if (ui.tab === 'live') refreshScores();
    },
    loginMode: function (el) { ui.loginMode = el.dataset.mode; },
    login: function () {
      var id = val('loginName'), pin = val('loginPin'), p = (D().players || {})[id];
      if (!p) return toast('Pick your name.');
      if (!/^\d{4}$/.test(pin)) return toast('Your PIN is 4 digits.');
      hashPin(id, pin).then(function (h) {
        if (p.pin && p.pin !== h) return toast('Wrong PIN.');
        if (!p.pin) Store.set('players/' + id + '/pin', h); // no PIN yet (new or reset): this one becomes it
        session.playerId = id; saveSession(); scheduleRender();
      });
      return false;
    },
    signup: function () {
      var first = val('suFirst'), last = val('suLast').toUpperCase(), pin = val('suPin');
      if (!first || !/^[A-Z]$/.test(last)) return toast('Enter your first name and last initial.');
      if (!/^\d{4}$/.test(pin)) return toast('Pick a PIN of 4 digits.');
      if (val('suCode').toLowerCase() !== String(D().settings.poolPassword).toLowerCase()) return toast('Wrong pool code. Ask Jon.');
      var name = first.charAt(0).toUpperCase() + first.slice(1) + ' ' + last;
      if (players().some(function (p) { return p.name.toLowerCase() === name.toLowerCase(); })) return toast(name + ' already exists. Log in instead, or ask Jon.');
      var id = Store.newId();
      hashPin(id, pin).then(function (h) {
        Store.set('players/' + id, { name: name, order: nextOrder(D().players), pin: h });
        session.playerId = id; saveSession(); ui.loginMode = null; scheduleRender();
      });
      return false;
    },
    logout: function () {
      if (confirm('Log out ' + playerName(me()) + '?')) { delete session.playerId; saveSession(); ui.slip = []; }
    },
    adminLogin: function () {
      if (val('adminPw') !== String(D().settings.adminPassword)) return toast('Wrong password.');
      session.admin = true; saveSession();
      if (me() && window.innerWidth < 700) { ui.tab = 'madmin'; history.replaceState(null, '', location.pathname + location.search); }
    },
    adminLogout: function () { delete session.admin; saveSession(); },
    pool: function (el) { ui.poolId = el.dataset.id; ui.slateId = null; ui.slip = []; ui.editId = null; ui.token = null; },
    toggle: function (el) { ui.open[el.dataset.k] = !ui.open[el.dataset.k]; },
    refresh: function () { refreshScores(); toast('Refreshing scores…'); },

    pick: function (el) {
      var leg = { gameId: el.dataset.g, market: el.dataset.m, side: el.dataset.s };
      if (ui.token === 'mover') { // one straight bet: a new tap replaces the pick
        ui.slip = inSlip(leg.gameId, leg.market, leg.side) ? [] : [leg];
        return;
      }
      var same = ui.slip.filter(function (l) { return l.gameId === leg.gameId && l.market === leg.market; })[0];
      if (same) {
        ui.slip.splice(ui.slip.indexOf(same), 1);
        if (same.side === leg.side) return;
      } else if (ui.slip.length >= 3) return toast('3 legs is the max for a parlay.');
      ui.slip.push(leg);
    },
    slipRemove: function (el) { ui.slip.splice(+el.dataset.i, 1); },
    slipClear: function () { ui.slip = []; ui.stake = ''; ui.editId = null; ui.token = null; },
    token: function (el) {
      if (ui.editId) return toast('Finish or undo the bet you are editing first.');
      ui.token = ui.token === el.dataset.t ? null : el.dataset.t; ui.slip = []; ui.stake = '';
    },
    editBet: function (el) {
      var b = (D().bets || {})[el.dataset.id]; if (!b) return;
      if (betLocked(b, D().slates[b.slateId])) return toast('Too late, a game in this bet has kicked off.');
      ui.editId = el.dataset.id; ui.stake = String(b.stake / 1000); ui.token = b.token || null;
      ui.slip = b.legs.map(function (l) { return { gameId: l.gameId, market: l.market, side: l.side }; });
    },
    stake: function (el) {
      var sid = curSlateId(), slate = D().slates[sid], v = el.dataset.v;
      var bal = L.balance(slate, me(), betsOf(sid).filter(function (b) { return b.id !== ui.editId; }));
      var cur = parseFloat(ui.stake) || 0;
      var next = v === 'min' ? slate.minBet / 1000 : v === 'max' ? bal / 1000 : cur + +v;
      ui.stake = String(Math.max(0, Math.min(next, bal / 1000)));
    },
    place: function () {
      var sid = curSlateId(), slate = D().slates[sid], stake = ui.token ? L.TOKEN_STAKE : stakeDollars(), ed = editing(sid);
      if (ed && betLocked(ed, slate)) { ui.slip = []; ui.stake = ''; ui.editId = null; ui.token = null; toast('Too late, a game in this bet has kicked off. Your bet stays as it was.'); return; }
      var err = L.validateBet(slate, me(), ui.slip, stake, betsOf(sid).filter(function (b) { return !ed || b.id !== ed.id; }), live, Date.now(), false, ui.token);
      if (err) return toast(err);
      var bet = {
        slateId: sid, playerId: me(), type: ui.slip.length > 1 ? 'parlay' : 'straight', stake: stake,
        legs: ui.slip.map(function (l) { return { gameId: l.gameId, market: l.market, side: l.side }; }), placedAt: ed ? ed.placedAt : Date.now()
      };
      if (ed) bet.editedAt = Date.now();
      if (ui.token) bet.token = ui.token;
      Store.set('bets/' + (ed ? ed.id : Store.newId()), bet);
      ui.slip = []; ui.stake = ''; ui.editId = null; ui.token = null;
      toast(ed ? 'Bet changed.' : 'Bet placed. Good luck.');
    },
    cancelBet: function (el) {
      var b = (D().bets || {})[el.dataset.id]; if (!b) return;
      var slate = D().slates[b.slateId], now = Date.now();
      if (betLocked(b, slate)) return toast('Too late, betting on this has closed.');
      if (!confirm('Remove this bet and get your ' + money(b.stake) + ' back?')) return false;
      Store.remove('bets/' + el.dataset.id);
      if (ui.editId === el.dataset.id) { ui.slip = []; ui.stake = ''; ui.editId = null; ui.token = null; }
    },

    // --- admin ---
    addPlayer: function () {
      var n = val('newPlayer'); if (!n) return;
      Store.set('players/' + Store.newId(), { name: n, order: nextOrder(D().players) });
    },
    resetPin: function (el) {
      if (confirm('Reset the PIN for ' + playerName(el.dataset.id) + '? The next PIN typed for this name becomes the new one.')) Store.remove('players/' + el.dataset.id + '/pin');
    },
    delPlayer: function (el) {
      var id = el.dataset.id;
      if (!confirm('Remove ' + playerName(id) + ' and all of their bets?')) return;
      removeBets(function (b) { return b.playerId === id; });
      Store.remove('players/' + id);
    },
    addPool: function () {
      var n = val('newPool'); if (!n) return;
      var id = Store.newId();
      Store.set('pools/' + id, { name: n, type: 'million', order: nextOrder(D().pools) });
      ui.poolId = id; ui.slateId = null;
    },
    addSlate: function () {
      var n = val('newSlate'), pid = curPool(); if (!n) return;
      var id = Store.newId();
      Store.set('slates/' + id, { poolId: pid, name: n, league: 'college-football', allotment: 1000000, minBet: 100000, linesLocked: false, order: nextOrder(D().slates) });
      if (!D().pools[pid].activeSlateId) Store.set('pools/' + pid + '/activeSlateId', id);
      ui.slateId = id; ui.espn = null;
    },
    editSlate: function (el) { ui.slateId = el.dataset.id; ui.espn = null; },
    activeSlate: function (el) { Store.set('pools/' + curPool() + '/activeSlateId', el.dataset.id); },
    toggleLock: function () {
      var sid = curSlateId(), slate = D().slates[sid];
      if (!slate.linesLocked) {
        var missing = games(slate).filter(function (g) { return !L.hasLine(g, 'spread') || !L.hasLine(g, 'total'); });
        if (missing.length && !confirm(missing.length + ' game(s) are missing a spread or total. Lock anyway?')) return;
      }
      Store.set('slates/' + sid + '/linesLocked', !slate.linesLocked);
    },
    fillLines: function () {
      var sid = curSlateId(), slate = D().slates[sid], n = 0;
      games(slate).forEach(function (g) {
        var e = live[g.espnId]; if (!e) return;
        ['spread', 'total'].forEach(function (k) {
          if (!L.hasLine(g, k) && typeof e[k] === 'number') { Store.set('slates/' + sid + '/games/' + g.id + '/' + k, e[k]); n++; }
        });
      });
      toast(n ? 'Filled ' + n + ' number(s). Check them before you lock.' : 'Nothing to fill (ESPN has no numbers, or none are empty).');
    },
    delGame: function (el) {
      var gid = el.dataset.id, sid = curSlateId();
      var hit = betsOf(sid).filter(function (b) { return b.legs.some(function (l) { return l.gameId === gid; }); });
      if (!confirm('Remove this game?' + (hit.length ? ' ' + hit.length + ' bet(s) that include it will be deleted and the money returned.' : ''))) return;
      hit.forEach(function (b) { adminRemoveBet(b.id); });
      Store.remove('slates/' + sid + '/games/' + gid);
    },
    espnFind: function () {
      var from = val('espnFrom'), to = val('espnTo'), league = val('espnLeague');
      if (!from || !to) return toast('Pick both dates.');
      ui.espn = { from: from, to: to, league: league, msg: 'Looking…' };
      ESPN.fetchRange(league, new Date(from + 'T12:00:00'), new Date(to + 'T12:00:00')).then(function (evs) {
        evs.sort(function (a, b) { return Date.parse(a.kickoff) - Date.parse(b.kickoff); });
        ui.espn = { from: from, to: to, league: league, events: evs, msg: evs.length ? '' : 'ESPN lists no games in those dates.' };
        scheduleRender(true);
      }).catch(function (e) { ui.espn = { from: from, to: to, league: league, msg: 'Could not reach ESPN (' + e.message + '). Try again, or add the game by hand.' }; scheduleRender(true); });
    },
    espnAdd: function (el) {
      var e = ui.espn.events[+el.dataset.i], sid = curSlateId();
      live[e.espnId] = e;
      Store.set('slates/' + sid + '/games/g' + e.espnId, {
        espnId: e.espnId, awayName: e.awayName, awayAbbr: e.awayAbbr, homeName: e.homeName, homeAbbr: e.homeAbbr,
        kickoff: e.kickoff, spread: e.spread, total: e.total, league: ui.espn.league
      });
    },
    addGameManual: function () {
      var a = val('mgAway'), h = val('mgHome'), k = val('mgKick');
      if (!a || !h || !k) return toast('Fill in both teams and the kickoff time.');
      Store.set('slates/' + curSlateId() + '/games/' + Store.newId(), {
        awayName: a, awayAbbr: (val('mgAwayAb') || a.slice(0, 4)).toUpperCase(), homeName: h, homeAbbr: (val('mgHomeAb') || h.slice(0, 4)).toUpperCase(),
        kickoff: new Date(k).toISOString(), spread: null, total: null
      });
    },
    confirmReview: function (el) { Store.set('bets/' + el.dataset.id + '/review/confirmed', true); },
    overrideReview: function (el) {
      var b = D().bets[el.dataset.id];
      var ans = prompt('Total to return to ' + playerName(b.playerId) + ', in $ thousands (their stake was ' + b.stake / 1000 + '). Leave empty to go back to the automatic payout.');
      if (ans === null) return;
      var n = parseFloat(ans);
      Store.set('bets/' + el.dataset.id + '/review', ans.trim() === '' || isNaN(n) ? null : { confirmed: true, payout: Math.round(n * 1000) });
    },
    adminDelBet: function (el) {
      var b = D().bets[el.dataset.id];
      if (confirm('Delete this bet by ' + playerName(b.playerId) + '? Their ' + money(b.stake) + ' goes back to their balance.')) adminRemoveBet(el.dataset.id);
    },
    betFormNew: function () { ui.betForm = blankBetForm(); },
    betFormCancel: function () { ui.betForm = null; },
    betFormEdit: function (el) {
      var b = D().bets[el.dataset.id], f = blankBetForm();
      f.id = el.dataset.id; f.playerId = b.playerId; f.stake = String(b.stake / 1000); f.token = b.token || '';
      b.legs.forEach(function (l, i) { f.legs[i] = { g: l.gameId, p: l.market + '|' + l.side }; });
      ui.betForm = f;
      setTimeout(function () { var el2 = document.getElementById('betForm'); if (el2) el2.scrollIntoView({ block: 'center' }); }, 50);
    },
    betFormSave: function () {
      var f = ui.betForm, sid = curSlateId(), slate = D().slates[sid];
      f.stake = val('bfStake');
      if (!(D().players || {})[f.playerId]) return toast('Pick a player.');
      if (f.legs.some(function (l) { return l.g && !l.p; })) return toast('Choose a side for each game.');
      var legs = f.legs.filter(function (l) { return l.g && l.p; }).map(function (l) { return { gameId: l.g, market: l.p.split('|')[0], side: l.p.split('|')[1] }; });
      var stake = Math.round((parseFloat(f.stake) || 0) * 1000);
      var err = L.validateBet(slate, f.playerId, legs, stake, betsOf(sid).filter(function (b) { return b.id !== f.id; }), live, Date.now(), true, f.token || null);
      if (err) return toast(err);
      var before = f.id ? JSON.parse(JSON.stringify(D().bets[f.id])) : null, at = Date.now(), id = f.id || Store.newId();
      var after = { slateId: sid, playerId: f.playerId, type: legs.length > 1 ? 'parlay' : 'straight', stake: stake, legs: legs,
        placedAt: before ? before.placedAt : at, adminEdit: { at: at, action: before ? 'edited' : 'added' } };
      if (f.token) after.token = f.token;
      Store.set('bets/' + id, after);
      logAdmin(before ? 'edit' : 'create', id, before, after);
      ui.betForm = null;
      toast(before ? 'Bet changed and logged.' : 'Bet added and logged.');
    },
    clearBets: function () {
      var sid = curSlateId();
      if (confirm('Delete EVERY bet on this slate? This cannot be undone.')) removeBets(function (b) { return b.slateId === sid; });
    },
    delSlate: function () {
      var sid = curSlateId(), pid = curPool();
      if (!confirm('Delete this slate, its games and all its bets? This cannot be undone.')) return;
      removeBets(function (b) { return b.slateId === sid; });
      if (D().pools[pid].activeSlateId === sid) Store.remove('pools/' + pid + '/activeSlateId');
      Store.remove('slates/' + sid);
      ui.slateId = null;
    }
  };

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    if (actions[el.dataset.act](el) !== false) scheduleRender();
  });

  document.addEventListener('change', function (e) {
    var el = e.target;
    if (el.dataset.bf && ui.betForm) { // the admin's add / edit bet form
      var k = el.dataset.bf, leg = /^[gp]\d$/.test(k) && ui.betForm.legs[+k[1]];
      if (leg) { leg[k[0]] = el.value; if (k[0] === 'g') leg.p = ''; } else ui.betForm[k] = el.value;
      return scheduleRender();
    }
    if (el.dataset.ui) { ui[el.dataset.ui] = el.value; ui.slip = []; ui.token = null; ui.editId = null; ui.espn = null; return scheduleRender(); }
    var path = el.dataset.set;
    if (!path) return;
    var v, raw = el.value.trim();
    switch (el.dataset.type) {
      case 'bool': v = el.checked; break;
      case 'num': v = raw === '' || isNaN(parseFloat(raw)) ? null : parseFloat(raw); break;
      case 'int': v = parseInt(raw, 10) || 0; break;
      case 'k': v = Math.round((parseFloat(raw) || 0) * 1000); break;
      case 'dt': v = raw ? new Date(raw).toISOString() : null; break;
      default: v = raw; if (!v) return scheduleRender(); // never blank out a name or password
    }
    Store.set(path, v);
  });

  document.addEventListener('input', function (e) {
    if (e.target.id !== 'stake') return;
    ui.stake = e.target.value.replace(/[^0-9.]/g, '');
    var out = document.getElementById('slipRet');
    if (out) out.textContent = slipReturnText();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var go = { loginPin: 'login', suCode: 'signup', adminPw: 'adminLogin', newPlayer: 'addPlayer', newPool: 'addPool', newSlate: 'addSlate', stake: 'place' }[e.target.id];
    if (go && actions[go](e.target) !== false) scheduleRender();
  });

  /* ---------- live scores ---------- */
  function refreshScores() {
    var sid = Store.data && curSlateId(), slate = sid && D().slates[sid];
    if (!slate) return;
    // A slate can mix college and NFL games, so fetch each league over its own dates.
    var byLeague = {};
    games(slate).forEach(function (g) { if (g.espnId && g.kickoff) (byLeague[g.league || slate.league] = byLeague[g.league || slate.league] || []).push(Date.parse(g.kickoff)); });
    var jobs = Object.keys(byLeague).map(function (lg) { return [lg, new Date(Math.min.apply(null, byLeague[lg])), new Date(Math.max.apply(null, byLeague[lg]))]; });
    // Season standings need the finals of the pool's other rounds too. Fetch a past
    // game's day only until its final score is saved on this device.
    var seen = {};
    slatesOf(slate.poolId).forEach(function (s) {
      if (s.id === sid) return;
      games(s).forEach(function (g) {
        if (!g.espnId || !g.kickoff || Date.parse(g.kickoff) > Date.now() || (live[g.espnId] || {}).state === 'post') return;
        var d = new Date(g.kickoff), lg = g.league || s.league, k = lg + '|' + ESPN.etDay(d);
        if (!seen[k]) { seen[k] = 1; jobs.push([lg, d, d]); }
      });
    });
    if (!jobs.length) return;
    Promise.all(jobs.map(function (j) { return ESPN.fetchRange(j[0], j[1], j[2]); })).then(function (lists) {
      lists.forEach(function (evs) { evs.forEach(function (e) { live[e.espnId] = e; }); });
      liveAt = Date.now(); liveErr = '';
      localStorage.setItem(SCORES_KEY, JSON.stringify(live));
      // Don't redraw the admin page under Jon while he is typing in it.
      if (/admin/.test(ui.tab) && /INPUT|SELECT/.test((document.activeElement || {}).tagName)) return;
      scheduleRender(true);
    }).catch(function (e) { liveErr = e.message; scheduleRender(true); });
  }

  // Every 30 seconds while the app is on screen and a game is under way (or about to be).
  function tick() {
    if (document.hidden || !Store.data) return;
    var sid = curSlateId(), slate = sid && D().slates[sid], now = Date.now();
    if (!slate) return;
    var needed = games(slate).some(function (g) {
      return g.espnId && g.kickoff && L.score(g, live).state !== 'post' && Date.parse(g.kickoff) - 15 * 60000 <= now;
    });
    if (needed) refreshScores();
    else if (ui.tab !== 'admin') scheduleRender(true); // still redraw so kickoff locks show up on time
  }

  Store.init().then(function () {
    Store.onChange(function () { scheduleRender(true); });
    render();
    refreshScores();
    setInterval(tick, 30000);
    window.addEventListener('hashchange', function () { if (location.hash === '#admin') { ui.tab = 'admin'; scheduleRender(); } });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshScores(); });
  }).catch(function (e) {
    app.innerHTML = '<p class="muted pad">Could not load the pool (' + esc(e.message) + '). Check your connection and reopen the app.</p>';
  });

})();

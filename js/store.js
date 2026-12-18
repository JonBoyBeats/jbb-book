/* JBB Book — where the data lives.

   Everything the app knows (players, pools, slates, games, lines, bets) is ONE
   tree of data. The app only ever reads Store.data and writes with
   Store.set('some/path', value). That is exactly how Firebase Realtime
   Database works, so swapping phone storage for a shared database means
   replacing the small "adapter" below and nothing else.

   Shape of the tree (maps keyed by id, never arrays, except a bet's legs):
     settings: { poolPassword, adminPassword }
     players:  { id: { name, order, pin (scrambled) } }
     pools:    { id: { name, type, order, activeSlateId } }
     slates:   { id: { poolId, name, league, allotment, minBet, linesLocked, order,
                       games: { id: { espnId, awayName, awayAbbr, homeName, homeAbbr,
                                      kickoff, spread (home team's line), total,
                                      manual: { on, away, home, final } } } } }
     bets:     { id: { slateId, playerId, type, stake, legs: [{ gameId, market, side }],
                       placedAt, review: { confirmed, payout },
                       adminEdit: { at, action } (set when Jon added or changed it) } }
     audit:    { id: { at, by, action (create|edit|delete), betId, playerId, playerName,
                       slateId, before, after } }   every admin change to a bet
*/
(function () {
  'use strict';

  var KEY = 'jbb-book:data:v1';

  // What a brand-new install starts with.
  function seed() {
    function game(espnId, awayName, awayAbbr, homeName, homeAbbr, kickoff) {
      return { espnId: espnId, awayName: awayName, awayAbbr: awayAbbr, homeName: homeName, homeAbbr: homeAbbr, kickoff: kickoff, spread: null, total: null };
    }
    return {
      settings: { poolPassword: 'jbb2026', adminPassword: 'commish' },
      players: {}, // everyone creates their own login
      pools: { million: { name: '$1 Million Picks', type: 'million', order: 1, activeSlateId: 'cfp_r1' } },
      slates: {
        cfp_r1: {
          poolId: 'million', name: 'Round 1 — CFP First Round', league: 'college-football',
          allotment: 1000000, minBet: 100000, linesLocked: false, order: 1,
          games: {
            g401874295: game('401874295', 'Indiana', 'IU', 'BYU', 'BYU', '2026-12-19T01:00:00.000Z'),
            g401874296: game('401874296', 'Iowa', 'IOWA', 'Tennessee', 'TENN', '2026-12-19T17:00:00.000Z'),
            g401874297: game('401874297', 'Boise St', 'BOIS', 'Texas', 'TEX', '2026-12-19T20:30:00.000Z'),
            g401874298: game('401874298', 'Texas Tech', 'TTU', 'Miami', 'MIA', '2026-12-20T00:30:00.000Z')
          }
        }
      },
      bets: {}
    };
  }

  /* ---- Adapter: this phone's storage. --------------------------------------
     A Firebase adapter needs the same three functions:
       load()              -> Promise of the whole tree (or null if empty)
       write(path, value)  -> save one value (null = delete)   e.g. set(ref(db, path), value)
       listen(callback)    -> call back with the whole tree whenever someone
                              else changes it                    e.g. onValue(ref(db), ...)
  */
  var LocalAdapter = {
    load: function () {
      var raw = localStorage.getItem(KEY);
      return Promise.resolve(raw ? JSON.parse(raw) : null);
    },
    write: function (path, value, whole) {
      localStorage.setItem(KEY, JSON.stringify(whole));
    },
    listen: function (cb) {
      // Fires when another browser tab on this same device saves.
      window.addEventListener('storage', function (e) {
        if (e.key === KEY && e.newValue) cb(JSON.parse(e.newValue));
      });
    }
  };

  /* ---- Adapter: Firebase Realtime Database, shared by every phone. -------- */
  var SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  var db = null;
  function loadScript(src) {
    return new Promise(function (ok, fail) {
      var el = document.createElement('script');
      el.src = src; el.onload = ok; el.onerror = function () { fail(new Error('Could not load ' + src)); };
      document.head.appendChild(el);
    });
  }
  var FirebaseAdapter = {
    load: function () {
      return loadScript(SDK + 'firebase-app-compat.js')
        .then(function () { return loadScript(SDK + 'firebase-database-compat.js'); })
        .then(function () {
          window.firebase.initializeApp(window.JBB_FIREBASE);
          db = window.firebase.database();
          return db.ref().once('value');
        })
        .then(function (snap) { return snap.val(); });
    },
    write: function (path, value) {
      db.ref(path).set(value).catch(function (e) { alert('That change could not be saved: ' + e.message); });
    },
    listen: function (cb) {
      db.ref().on('value', function (snap) { cb(snap.val()); });
    }
  };

  var adapter = window.JBB_FIREBASE ? FirebaseAdapter : LocalAdapter;
  var listeners = [];

  function notify() { listeners.forEach(function (fn) { fn(); }); }

  var Store = {
    data: null,
    shared: !!window.JBB_FIREBASE, // true once every phone is on the same database

    init: function () {
      return adapter.load().then(function (d) {
        if (!d) {
          d = seed();
          Object.keys(d).forEach(function (k) { adapter.write(k, d[k], d); });
        }
        Store.data = d;
        adapter.listen(function (fresh) { Store.data = fresh || {}; notify(); });
      });
    },

    // Store.set('slates/abc/minBet', 50000). A value of null deletes.
    set: function (path, value) {
      var parts = path.split('/'), node = Store.data;
      for (var i = 0; i < parts.length - 1; i++) {
        if (node[parts[i]] == null || typeof node[parts[i]] !== 'object') node[parts[i]] = {};
        node = node[parts[i]];
      }
      var last = parts[parts.length - 1];
      if (value === null || value === undefined) delete node[last];
      else node[last] = value;
      adapter.write(path, value === undefined ? null : value, Store.data);
      notify();
    },

    remove: function (path) { Store.set(path, null); },

    onChange: function (fn) { listeners.push(fn); },

    newId: function () {
      return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    }
  };

  window.Store = Store;
})();

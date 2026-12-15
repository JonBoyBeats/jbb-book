/* JBB Book — scores from ESPN's public scoreboard. */
(function () {
  'use strict';

  var BASE = 'https://site.api.espn.com/apis/site/v2/sports/football/';

  // ESPN files games under the US Eastern calendar day. Returns 'YYYYMMDD'.
  function etDay(date) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(date).replace(/-/g, '');
  }

  function normalize(ev) {
    var c = ev.competitions[0], home, away;
    c.competitors.forEach(function (t) { if (t.homeAway === 'home') home = t; else away = t; });
    var type = ev.status.type, odds = (c.odds || [])[0] || {};
    // Postponed / cancelled games come through as "post" without being completed.
    var state = type.completed ? 'post' : (type.state === 'post' ? 'pre' : type.state);
    return {
      espnId: ev.id,
      kickoff: new Date(ev.date).toISOString(),
      awayName: away.team.shortDisplayName || away.team.displayName, awayAbbr: away.team.abbreviation,
      homeName: home.team.shortDisplayName || home.team.displayName, homeAbbr: home.team.abbreviation,
      awayScore: parseInt(away.score, 10) || 0, homeScore: parseInt(home.score, 10) || 0,
      state: state, detail: type.shortDetail || '',
      spread: typeof odds.spread === 'number' ? odds.spread : null, // home team's line
      total: typeof odds.overUnder === 'number' ? odds.overUnder : null,
      note: ((c.notes || [])[0] || {}).headline || ''
    };
  }

  function fetchDay(league, day) {
    var url = BASE + league + '/scoreboard?dates=' + day + '&limit=300' + (league === 'college-football' ? '&groups=80' : '');
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('ESPN answered ' + r.status);
      return r.json();
    }).then(function (j) { return (j.events || []).map(normalize); });
  }

  window.ESPN = {
    etDay: etDay,
    // league: 'college-football' or 'nfl'. from/to: Date objects. Returns all games in that span.
    fetchRange: function (league, from, to) {
      var days = [], d = new Date(from.getTime());
      for (var i = 0; i < 14; i++) {
        var day = etDay(d);
        if (days.indexOf(day) < 0) days.push(day);
        if (day >= etDay(to)) break;
        d = new Date(d.getTime() + 12 * 3600 * 1000);
      }
      return Promise.all(days.map(function (day) { return fetchDay(league, day); }))
        .then(function (lists) { return [].concat.apply([], lists); });
    }
  };
})();

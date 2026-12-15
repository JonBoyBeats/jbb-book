/* JBB Book — past seasons, keyed by pool id. Each number is that player's net
   winnings for the season in dollars; null means they didn't play that year.
   All-time totals and the Sportsbook row are worked out from these numbers.
   To add a season: put its name at the FRONT of "seasons" and a new first
   number in every player's row. */
window.JBB_HISTORY = {
  million: {
    seasons: ['2025-26', '2024-25', '2023-24', '2022-23', '2021-22', '2020-21', '2019-20'],
    players: [
      ['Turner', 8700000, 5100000, 700000, -925000, 14500000, -5100000, 350000],
      ['Nick', null, -1700000, 1400000, 5700000, 14150000, -700000, -500000],
      ['Mark M', 14500000, null, null, 5800000, 4500000, -6250000, -4850000],
      ['Chase', 3200000, 2000000, 2750000, 1000000, -4800000, 7600000, -200000],
      ['Matt', 11200000, null, null, null, null, null, null],
      ['Cullen', 10650000, 8050000, -1100000, -2000000, -5500000, 5750000, -6000000],
      ['Loftus', -5500000, 7900000, 950000, -1400000, 1700000, 3700000, -5150000],
      ['Ryan', null, null, 1450000, null, null, null, null],
      ['Bryson', 3550000, null, -1050000, null, -1350000, 200000, -1600000],
      ['Jon', -6000000, 5000000, -600000, -700000, 8700000, -4800000, -2060000],
      ['Chris', null, null, -1550000, null, null, null, null],
      ['Trevor', 1200000, 4900000, -4800000, -7800000, 2800000, -3900000, 3200000],
      ['Austin', null, null, null, null, 1250000, -7050000, -800000],
      ['Rob', -4600000, -1000000, 2600000, -4800000, 3300000, -5200000, -890000],
      ['Royce', null, null, null, -1600000, -2800000, -7600000, null]
    ]
  }
};

# JBB Book

A web app for the pools Jon runs with his buddies. One app, one tab per pool.
The first pool is **$1 Million Picks** (football playoffs).

Lives at: **https://jonboybeats.github.io/jbb-book/** (once GitHub Pages is turned on, see below).

## Where things stand

- Working: logins, making picks (straight bets and 2 or 3 leg parlays), live scores from ESPN,
  live grading, standings, rooting guide, and the admin page.
- Everyone shares one database (Firebase Realtime Database, project `jbb-book`). A change on one
  phone or on Jon's computer shows up on every other device within a second or two.
- The database rules are open (anyone with the database address can read or write). That is a
  deliberate "keep it simple" choice for a pool between friends.

## Turning on GitHub Pages (one time, about a minute)

1. The app's files need to be on the `main` branch of this repo. (Merge the branch they were
   built on into `main`.)
2. On github.com open the **jbb-book** repo and click **Settings** (top right of the repo).
3. In the left menu click **Pages**.
4. Under "Build and deployment", set **Source** to **Deploy from a branch**.
5. Set **Branch** to **main** and the folder to **/ (root)**, then click **Save**.
6. Wait a minute or two, refresh the page, and GitHub shows the address:
   `https://jonboybeats.github.io/jbb-book/`

After that, any change that lands on `main` goes live by itself within a minute or two.

## Putting it on an iPhone home screen

Open the address in **Safari**, tap the **Share** button (square with an arrow), then
**Add to Home Screen**. It then opens full screen like a regular app.

## Logging in

- First time: tap **First time? Create your login**, enter first name, last initial, a 4-digit PIN,
  and the pool code Jon gives out. The phone remembers you after that.
- Pool code (to create a login): `jbb2026`
- Admin password (Jon): `commish`
- Forgot a PIN: Jon clicks **Reset PIN** next to the name on the Admin page. The next PIN typed for
  that name becomes the new one.

Change the pool code and admin password on the Admin page. The starting values are visible to anyone
who reads this repo, and PINs are a "keep honest people honest" lock, not real security.

## Who can see what

Other people's picks stay hidden until the round's first game kicks off. From then on the rooting
guide shows everyone's money on every game, with the live score, and lists every parlay with its status. On a line you didn't bet, it tells you to
root against the side holding the most of the other players' money. The Standings tab shows the running standings.

## Admin page

Go to `https://jonboybeats.github.io/jbb-book/#admin` (or tap **Admin** on the login screen).
It is laid out for a computer. From there Jon can:

- fix player names, reset PINs, remove players
- change the pool code and admin password
- add pools and slates, and choose which slate players see
- set each slate's starting money ($1M or $2M) and minimum bet
- add games (search ESPN by date, or type one in by hand)
- type in the spread and total for each game, then **Lock all lines**
- confirm the payout when a parlay leg pushes
- add, change or delete a bet for any player (each change is marked "by admin" on the bet for the
  player to see and recorded in the change log, with the before and after)

Round 1 (the four College Football Playoff first-round games, Dec 18 and 19) is already loaded,
with the lines left empty for Jon.

## The rules the app follows

- Everyone starts each slate fresh with the slate's amount. Nothing rolls over.
- The Standings tab adds up every round in the pool for the season; tap a name for round-by-round totals.
- Each round: level until the slate's first kickoff. From then on everyone is down whatever
  they have bet (money never bet is not lost), and money comes back only as each bet settles (a parlay when its last game
  ends, or at $0 as soon as a leg loses).
- Straight bet on a spread or total: even money ($200K returns $400K).
- Parlays: 2 legs pays 3 to 1 ($100K returns $400K), 3 legs pays 6 to 1 ($100K returns $700K).
- A push returns the stake. If a parlay leg pushes, that leg drops out and the parlay pays as the
  smaller bet (3 legs becomes 2 legs, 2 legs becomes a straight bet). It is flagged on the Admin
  page for Jon to confirm or change.
- Players can bet before lines are locked, with a clear warning. Bets always grade at the lines
  as they stand when Jon locks them, not the number showing when the bet was made.
- All bets in a round lock when its first game kicks off. Until then a bet can be edited or removed.
  Jon can switch a round to "Game by game" in its settings: then each game locks, and shows everyone's
  picks on it, at its own kickoff.

## For whoever works on the code

Plain HTML, CSS and JavaScript. No build step, nothing to install.

- `js/logic.js` – the rules (grading, payouts, standings, rooting guide). Test: `node tests/logic.test.js`
- `js/store.js` – where data is kept. Everything goes through `Store.set(path, value)`.
- `js/firebase-config.js` – the shared database connection. Set it to `null` to keep data on one
  device only (handy for testing without touching the real pool).
- `js/espn.js` – scores from ESPN's scoreboard
- `js/app.js` – the screens

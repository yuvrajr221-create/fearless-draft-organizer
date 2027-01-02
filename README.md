# fearless-draft-organizer
Built for the Cloud9 x JetBrains Sky's The Limit Hackathon 2026, Category 2 (LoL) Macro Scouting & Draft Management System.

## Try it now

Open the [live demo](https://fearless-draft-organizer.onrender.com). The first load can take 30 to 60 seconds because the free host sleeps when idle. For the quickest demo, press **Load demo series (Cloud9 vs Team Liquid)**.

Hard Fearless draft organizer for League of Legends coaches (Cloud9 x JetBrains Hackathon)

## Demo video

[Watch the walkthrough](https://www.youtube.com/watch?v=uJrD9T4uU7w) of the draft board, Hard Fearless locks, undo, pool estimates, results and sharing.

## Who it's for

Coaches and analysts preparing for Hard Fearless League of Legends series need to track locked champions and each team's remaining options across a best-of-5. This is easy to get wrong and is often done by hand or in spreadsheets.

The organizer provides:

- Automatic Hard Fearless locks.
- Team champion pools with low-pool warnings.
- An estimate of how many more games each pool can last.
- Enforced draft order with a turn timer.
- Undo and redo.
- Results and notes.
- Image export and a read-only share link.

## Hard Fearless rule

A champion picked by either team in any game of the series cannot be picked again by either team in later games.

## Getting started

Install Node.js 18 or later, then run:

```sh
npm install
npm start
```

The server listens on port 3000 by default; set `PORT` to use a different port. Run `npm test` to check the application.

Open `http://localhost:3000` to create a series and draft. Select the highlighted active pick/ban slot, then select a champion; on a phone, the slot opens a searchable picker. Each turn has a 30-second timer that can be turned off; expiration does not prevent drafting. The order and timer duration can be configured in `src/draft-config.js`. Start the next game to lock previous picks for both teams. The browser remembers the last edited series. Use the share link to open a read-only view; anyone with the link can see the series.

Use Undo and Redo on the draft board to revise the current game. A new pick or ban after undo clears the redo history; earlier games cannot be changed.
Older drafts recorded before ordered drafting may not have enough history to undo safely; undo is rejected when their actions conflict with the configured order.

Choose **Load demo series** to create a saved Cloud9 vs Team Liquid best-of-five example. It opens in game three with two completed drafts, locked champions, and room to continue drafting. Loading it creates a separate series; it does not delete your previous series, although the browser will resume the demo instead.

Use **Series results** to record or correct each game's winner and notes. The running score and saved notes are also visible in the read-only share view.

Use **Team champion pools** to select each team's comfortable champions for each role; selections save automatically and are visible in shared views. The series summary shows each team's previous picks and remaining selected champions per role, excluding earlier picks by either team and current picks or bans. A warning appears at two or fewer remaining options. For configured pools, it also estimates one pick per role per game and warns if the available pool is smaller than the maximum number of unstarted games. This snapshot includes temporary current-game bans and does not predict future bans or overlapping role pools. New and existing series start with empty pools until configured; role selections are independent of curated champion role metadata.

On startup the server loads the latest champion list and icon URLs from Riot's Data Dragon and caches it in memory. If Data Dragon is unavailable, it uses a bundled champion list; icons require a connection to Data Dragon.

## Built with JetBrains Junie

This app was built from an Android phone using Chrome, with the Junie CLI running in a GitHub Codespace because it does not run on the phone's 32-bit ARM. The workflow was to write a focused prompt, let Junie edit the code and run the tests, review the result in the browser on the phone, push to GitHub, and deploy on Render.

Junie built the Hard Fearless series API, draft board UI, Data Dragon champion loading, team champion pools with low-pool warnings, persistence and share links, the mobile bottom-sheet picker, and the test suite.

### What needed human judgment

- Choosing the product scope.
- Checking the draft order against the rules.
- Testing on a real phone.
- Catching small issues such as demo data and wording.

## Deploy

With Node.js 18 or later, build with `npm install` and start with `npm start`. The server binds to `0.0.0.0` on `PORT` (default `3000`).

For persistent storage, use a writable, persistent directory and set `SERIES_FILE` to a file within it if needed. A missing data file starts an empty store and is created when a series is saved.

## Known limitations

- The free host sleeps after 15 minutes idle, so the next request can experience a cold start.
- Saved series and share links can be lost when the free host restarts. Use **Load demo series** for demos.
- There is no user login, so keep the editing link private.

## Screenshots

**Series setup** — Configure teams and series settings.

![Series setup](docs/series-setup.jpg)

**Draft board** — Track picks and bans across the series.

![Draft board](docs/draft-board.jpg)

**Hard Fearless locks** — See champions locked by previous games.

![Hard Fearless locks](docs/hard-fearless-locks.jpg)

**Champion picker** — Search and select champions for the draft.

![Champion picker](docs/champion-picker.jpg)

**Series results** — Game results, series score and notes.

![Series results](docs/series-results.jpg)

**Series summary** — Pool health and how many games each team's pool can last.

![Series summary](docs/series-summary.jpg)

## JSON API

Series are saved to `series-data.json` in the project directory and restored on restart. Set `SERIES_FILE` to change the file path; its parent directory must exist and be writable. Back up this file to preserve your data. Use one server process per file. All request and response bodies are JSON.

- `GET /champions` returns the cached list of champion names, lane roles, and icon URLs (or `null` icons when using the fallback).
- `GET /draft-config` returns the draft order and turn timer duration in seconds; side `0` is blue and side `1` is red.

- `POST /demo` creates and saves a new example series.

- `POST /series` with `{ "teams": ["Cloud9", "Opponent"], "bestOf": 3 }` creates a series. `bestOf` must be a positive odd integer. The response includes its `id`.
- `GET /series/:id` returns the series and its games.
- `PUT /series/:id/pools` with `{ "team": "Cloud9", "role": "Mid", "champions": ["Ahri", "Orianna"] }` replaces that team and role's pool.
- `GET /shared/:token` returns a read-only series without its editing ID or share token. The view link is `/view/:token`.
- `POST /series/:id/games` creates the next game, up to `bestOf` games.
- `POST /series/:id/games/:number/picks` or `/bans` with `{ "team": "Cloud9", "champion": "Ahri" }` records an action in the current game.
- `POST /series/:id/games/:number/undo` or `/redo` undoes or restores the current game's most recent action and returns the updated series. Redo history persists until replaced by a new action.

Games are numbered from 1. Once a new game is created, earlier games cannot be changed. Actions must follow the configured order and team; out-of-order actions are rejected. Champion comparisons ignore case and surrounding whitespace. A champion cannot be picked or banned twice in the same game; picks in earlier games cannot be picked by either team in later games, but earlier bans do not carry over. Invalid requests return a JSON `error` with status 400, and unknown series or games return 404.

The editing ID grants write access and should be kept private. There is no user authentication; use HTTPS and protect access to the server and storage file when deploying it.

## Disclaimer

Fearless Draft Organizer isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

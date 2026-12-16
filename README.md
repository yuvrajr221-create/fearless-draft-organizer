# fearless-draft-organizer
Hard Fearless draft organizer for League of Legends coaches (Cloud9 x JetBrains Hackathon)

## Hard Fearless rule

A champion picked by either team in any game of the series cannot be picked again by either team in later games.

## Getting started

Install Node.js 18 or later, then run:

```sh
npm install
npm start
```

The server listens on port 3000 by default; set `PORT` to use a different port. Run `npm test` to check the application.

Open `http://localhost:3000` to create a series and draft. Select an empty blue or red pick/ban slot, then select a champion. Start the next game to lock previous picks for both teams. The browser remembers the last edited series. Use the share link to open a read-only view; anyone with the link can see the series.

Choose **Load demo series** to create a saved Cloud9 vs Team Liquid best-of-five example. It opens in game three with two completed drafts, locked champions, and room to continue drafting. Loading it creates a separate series; it does not delete your previous series, although the browser will resume the demo instead.

The series summary shows each team's previous picks and the champions available for each lane role. Both teams share the same pool: earlier picks and current picks or bans are unavailable. A warning appears at two or fewer options. Role assignments are curated, may include multiple roles, and do not guarantee viability; champions without role data are listed separately.

On startup the server loads the latest champion list and icon URLs from Riot's Data Dragon and caches it in memory. If Data Dragon is unavailable, it uses a bundled champion list; icons require a connection to Data Dragon.

## Screenshots

To capture the interface, start the app, select **Load demo series**, and take a screenshot of the draft board and champion pool. Resize your browser to a phone width for a mobile view.

## JSON API

Series are saved to `series-data.json` in the project directory and restored on restart. Set `SERIES_FILE` to change the file path; its parent directory must exist and be writable. Back up this file to preserve your data. Use one server process per file. All request and response bodies are JSON.

- `GET /champions` returns the cached list of champion names, lane roles, and icon URLs (or `null` icons when using the fallback).

- `POST /demo` creates and saves a new example series.

- `POST /series` with `{ "teams": ["Cloud9", "Opponent"], "bestOf": 3 }` creates a series. `bestOf` must be a positive odd integer. The response includes its `id`.
- `GET /series/:id` returns the series and its games.
- `GET /shared/:token` returns a read-only series without its editing ID or share token. The view link is `/view/:token`.
- `POST /series/:id/games` creates the next game, up to `bestOf` games.
- `POST /series/:id/games/:number/picks` or `/bans` with `{ "team": "Cloud9", "champion": "Ahri" }` records an action in the current game.

Games are numbered from 1. Once a new game is created, earlier games cannot be changed. Champion comparisons ignore case and surrounding whitespace. A champion cannot be picked or banned twice in the same game; picks in earlier games cannot be picked by either team in later games, but earlier bans do not carry over. Invalid requests return a JSON `error` with status 400, and unknown series or games return 404.

The editing ID grants write access and should be kept private. There is no user authentication; use HTTPS and protect access to the server and storage file when deploying it.

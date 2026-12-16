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

## JSON API

Series are stored in memory and are lost when the server restarts. All request and response bodies are JSON.

- `POST /series` with `{ "teams": ["Cloud9", "Opponent"], "bestOf": 3 }` creates a series. `bestOf` must be a positive odd integer. The response includes its `id`.
- `GET /series/:id` returns the series and its games.
- `POST /series/:id/games` creates the next game, up to `bestOf` games.
- `POST /series/:id/games/:number/picks` or `/bans` with `{ "team": "Cloud9", "champion": "Ahri" }` records an action in the current game.

Games are numbered from 1. Once a new game is created, earlier games cannot be changed. Champion comparisons ignore case and surrounding whitespace. A champion cannot be picked or banned twice in the same game; picks in earlier games cannot be picked by either team in later games, but earlier bans do not carry over. Invalid requests return a JSON `error` with status 400, and unknown series or games return 404.

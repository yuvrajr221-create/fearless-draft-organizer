const express = require('express');
const path = require('node:path');
const Series = require('./series');
const champions = require('./champions');
const SeriesStore = require('./series-store');
const draftConfig = require('./draft-config');

function createApp({ storagePath = process.env.SERIES_FILE || path.join(__dirname, '../series-data.json') } = {}) {
const app = express();
const series = new SeriesStore(storagePath);

app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));
app.get('/view/:id', (req, res) => res.sendFile(path.join(__dirname, '../public/index.html')));

app.get('/champions', (req, res) => res.json(champions.get()));
app.get('/draft-config', (req, res) => res.json(draftConfig));
app.get('/shared/:token', (req, res) => {
  const draft = series.getShared(req.params.token);
  if (!draft) return res.status(404).json({ error: 'series not found' });
  res.json(draft);
});

app.post('/demo', (req, res) => {
  const draft = new Series(['Cloud9', 'Team Liquid'], 5);
  const games = [
    { picks: [['Aatrox', 'Sejuani', 'Ahri', 'Jinx', 'Thresh'], ['Renekton', 'Vi', 'Orianna', 'Xayah', 'Rakan']], bans: [['Maokai', 'Syndra', 'Kalista', 'Rumble', 'Nautilus'], ['Poppy', 'Azir', 'Varus', 'Gnar', 'Leona']] },
    { picks: [['Gnar', 'Jarvan IV', 'Syndra', 'Kai\'Sa', 'Nautilus'], ['Ornn', 'Maokai', 'Azir', 'Varus', 'Leona']], bans: [['Poppy', 'Taliyah', 'Kalista', 'Rumble', 'Alistar'], ['Vi', 'Caitlyn', 'Ashe', 'Renata Glasc', 'Braum']] },
    { picks: [['Rumble'], ['Poppy']], bans: [['Taliyah'], ['Caitlyn']] },
  ];
  for (const game of games) {
    const { number } = draft.addGame();
    for (const { type, side, slot } of draftConfig.order) {
      const name = game[type][side][slot - 1];
      if (!name) break;
      draft.addAction(number, type, draft.teams[side], name);
    }
  }
  draft.updateGame(1, { winner: 'Cloud9', notes: 'Cloud9 takes the opening game.' });
  draft.updateGame(2, { winner: 'Team Liquid', notes: 'Team Liquid levels the series.' });
  const pools = [
    { Top: ['Aatrox', 'Gnar', 'Rumble', 'Jax'], Jungle: ['Sejuani', 'Jarvan IV', 'Vi', 'Lee Sin'], Mid: ['Ahri', 'Syndra', 'Azir', 'Viktor'], Bot: ['Jinx', "Kai'Sa", 'Varus', 'Ezreal'], Support: ['Thresh', 'Nautilus', 'Leona', 'Lulu'] },
    { Top: ['Renekton', 'Ornn', 'Poppy', 'K\'Sante'], Jungle: ['Vi', 'Maokai', 'Sejuani', 'Viego'], Mid: ['Orianna', 'Azir', 'Ahri', 'Taliyah'], Bot: ['Xayah', 'Varus', 'Jinx', 'Aphelios'], Support: ['Rakan', 'Leona', 'Thresh', 'Braum'] },
  ];
  pools.forEach((pool, side) => Object.entries(pool).forEach(([role, names]) => draft.setPool(draft.teams[side], role, names)));
  series.save(draft);
  res.status(201).json(draft);
});

app.post('/series', (req, res) => {
  let draft;
  try {
    draft = new Series(req.body?.teams, req.body?.bestOf);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  series.save(draft);
  res.status(201).json(draft);
});

app.use('/series/:id', (req, res, next) => {
  req.series = series.get(req.params.id);
  if (!req.series) return res.status(404).json({ error: 'series not found' });
  next();
});

app.get('/series/:id', (req, res) => res.json(req.series));

app.put('/series/:id/pools', (req, res) => {
  try {
    req.series.setPool(req.body?.team, req.body?.role, req.body?.champions);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  series.save(req.series);
  res.json(req.series);
});

app.post('/series/:id/games', (req, res) => {
  let game;
  try {
    game = req.series.addGame();
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  series.save(req.series);
  res.status(201).json(game);
});

app.patch('/series/:id/games/:number', (req, res) => {
  const number = Number(req.params.number);
  if (!Number.isSafeInteger(number) || number < 1 || !req.series.games[number - 1]) {
    return res.status(404).json({ error: 'game not found' });
  }
  try {
    req.series.updateGame(number, req.body);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  series.save(req.series);
  res.json(req.series);
});

app.post('/series/:id/games/:number/:type(picks|bans)', (req, res) => {
  const number = Number(req.params.number);
  if (!Number.isSafeInteger(number) || number < 1 || !req.series.games[number - 1]) {
    return res.status(404).json({ error: 'game not found' });
  }
  let action;
  try {
    action = req.series.addAction(number, req.params.type, req.body?.team, req.body?.champion);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  series.save(req.series);
  res.status(201).json(action);
});

app.post('/series/:id/games/:number/:operation(undo|redo)', (req, res) => {
  const number = Number(req.params.number);
  if (!Number.isSafeInteger(number) || number < 1 || !req.series.games[number - 1]) {
    return res.status(404).json({ error: 'game not found' });
  }
  try {
    req.series.changeHistory(number, req.params.operation);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  series.save(req.series);
  res.json(req.series);
});

app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return res.status(400).json({ error: 'invalid JSON' });
  }
  res.status(500).json({ error: 'internal server error' });
});

return app;
}

module.exports = createApp();
module.exports.createApp = createApp;
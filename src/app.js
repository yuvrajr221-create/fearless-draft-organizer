const express = require('express');
const Series = require('./series');

const app = express();
const series = new Map();

app.use(express.json());

app.get('/', (req, res) => {
  res.json({ name: 'Fearless Draft Organizer' });
});

app.post('/series', (req, res) => {
  try {
    const draft = new Series(req.body?.teams, req.body?.bestOf);
    series.set(draft.id, draft);
    res.status(201).json(draft);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.use('/series/:id', (req, res, next) => {
  req.series = series.get(req.params.id);
  if (!req.series) return res.status(404).json({ error: 'series not found' });
  next();
});

app.get('/series/:id', (req, res) => res.json(req.series));

app.post('/series/:id/games', (req, res) => {
  try {
    res.status(201).json(req.series.addGame());
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/series/:id/games/:number/:type(picks|bans)', (req, res) => {
  const number = Number(req.params.number);
  if (!Number.isSafeInteger(number) || number < 1 || !req.series.games[number - 1]) {
    return res.status(404).json({ error: 'game not found' });
  }
  try {
    const action = req.series.addAction(number, req.params.type, req.body?.team, req.body?.champion);
    res.status(201).json(action);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.use((error, req, res, next) => {
  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return res.status(400).json({ error: 'invalid JSON' });
  }
  res.status(500).json({ error: 'internal server error' });
});

module.exports = app;
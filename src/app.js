const express = require('express');

const app = express();

app.use(express.json());

app.get('/', (req, res) => {
  res.json({ name: 'Fearless Draft Organizer' });
});

module.exports = app;
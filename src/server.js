const app = require('./app');
const champions = require('./champions');

const port = process.env.PORT || 3000;

champions.load().then(() => {
  app.listen(port, () => {
    console.log(`Fearless Draft Organizer listening on port ${port}`);
  });
});
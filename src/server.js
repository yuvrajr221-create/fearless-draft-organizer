const app = require('./app');

const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`Fearless Draft Organizer listening on port ${port}`);
});
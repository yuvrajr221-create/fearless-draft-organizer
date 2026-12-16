const { test } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');

test('GET / identifies the application', async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { name: 'Fearless Draft Organizer' });
});
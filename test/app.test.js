const { test } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');

test('GET / serves the draft interface and its assets', async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.match(await response.text(), /Fearless Draft/);
  const script = await fetch(`http://127.0.0.1:${server.address().port}/app.js`);
  assert.equal(script.status, 200);
});
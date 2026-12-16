const { test } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');

test('series API records games and enforces Hard Fearless for both teams', async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, body) {
    const response = await fetch(base + path, body === undefined ? {} : {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  assert.equal((await request('/series', { teams: ['A', 'B'], bestOf: 2 })).status, 400);
  assert.equal((await request('/series', { teams: ['A', ' a '], bestOf: 3 })).status, 400);
  assert.equal((await request('/series/missing')).status, 404);
  const created = await request('/series', { teams: ['A', 'B'], bestOf: 3 });
  assert.equal(created.status, 201);
  const path = `/series/${created.body.id}`;
  assert.equal((await request(`${path}/games/1/picks`, { team: 'A', champion: 'Ahri' })).status, 404);
  assert.equal((await request(`${path}/games`, {})).status, 201);
  assert.equal((await request(`${path}/games/1/picks`, { team: 'A', champion: ' Ahri ' })).status, 201);
  assert.equal((await request(`${path}/games/1/picks`, { team: 'B', champion: 'Garen' })).status, 201);
  assert.equal((await request(`${path}/games/1/bans`, { team: 'B', champion: 'Lux' })).status, 201);
  assert.equal((await request(`${path}/games/1/picks`, { team: 'B', champion: 'lux' })).status, 400);
  assert.equal((await request(`${path}/games/1/picks`, { team: 'C', champion: 'Ashe' })).status, 400);
  assert.equal((await request(`${path}/games/1/picks`, { team: 'A', champion: ' ' })).status, 400);
  assert.equal((await request(`${path}/games`, {})).status, 201);
  assert.equal((await request(`${path}/games/2/picks`, { team: 'A', champion: 'garen' })).status, 400);
  assert.equal((await request(`${path}/games/2/picks`, { team: 'B', champion: 'AHRI' })).status, 400);
  assert.equal((await request(`${path}/games/2/picks`, { team: 'A', champion: 'Lux' })).status, 201);
  assert.equal((await request(`${path}/games/2/bans`, { team: 'B', champion: 'Ahri' })).status, 201);
  assert.equal((await request(`${path}/games/1/picks`, { team: 'A', champion: 'Ashe' })).status, 400);
  assert.equal((await request(`${path}/games`, {})).status, 201);
  assert.equal((await request(`${path}/games/3/picks`, { team: 'B', champion: 'lux' })).status, 400);
  assert.equal((await request(`${path}/games`, {})).status, 400);
  const result = await request(path);
  assert.equal(result.body.games.length, 3);
  assert.deepEqual(result.body.games[0].picks[0], { team: 'A', champion: 'Ahri' });
  assert.deepEqual(result.body.games[1].bans, [{ team: 'B', champion: 'Ahri' }]);
});

test('malformed JSON receives a JSON error', async (t) => {
  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/series`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{',
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid JSON' });
});
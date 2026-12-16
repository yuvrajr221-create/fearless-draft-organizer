const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const nodePath = require('node:path');
const { createApp } = require('../src/app');

test('series API records games and enforces Hard Fearless for both teams', async (t) => {
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'draft-api-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const app = createApp({ storagePath: nodePath.join(dir, 'series.json') });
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
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'draft-api-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const app = createApp({ storagePath: nodePath.join(dir, 'series.json') });
  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/series`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{',
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid JSON' });
});

test('demo creates a persisted, shareable best-of-five with valid fearless drafts', async (t) => {
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'draft-demo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = nodePath.join(dir, 'series.json');
  const server = createApp({ storagePath: file }).listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(base + '/demo', { method: 'POST' });
  assert.equal(response.status, 201);
  const demo = await response.json();
  assert.equal(demo.bestOf, 5);
  for (const team of demo.teams) {
    for (const role of ['Top', 'Jungle', 'Mid', 'Bot', 'Support']) {
      const pool = demo.pools[team][role];
      assert.ok(pool.length >= 3);
      const used = new Set(demo.games.flatMap((game) => game.picks.map((pick) => pick.champion.toLowerCase())));
      assert.ok(pool.filter((champion) => !used.has(champion.toLowerCase())).length <= 2);
    }
  }
  assert.deepEqual(demo.games.map((game) => game.picks.length), [10, 10, 2]);
  assert.deepEqual(demo.games.map((game) => game.bans.length), [10, 10, 2]);
  const reopened = createApp({ storagePath: file }).listen(0);
  t.after(() => new Promise((resolve) => reopened.close(resolve)));
  const restoredBase = `http://127.0.0.1:${reopened.address().port}`;
  assert.deepEqual(await (await fetch(`${restoredBase}/series/${demo.id}`)).json(), demo);
  assert.equal((await fetch(`${restoredBase}/shared/${demo.shareToken}`)).status, 200);
  const locked = await fetch(`${restoredBase}/series/${demo.id}/games/3/picks`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ team: demo.teams[1], champion: 'Ahri' }),
  });
  assert.equal(locked.status, 400);
});

test('pools are validated, persisted, shared, and available on legacy series', async (t) => {
  const dir = fs.mkdtempSync(nodePath.join(os.tmpdir(), 'draft-pools-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = nodePath.join(dir, 'series.json');
  fs.writeFileSync(file, JSON.stringify([{ id: 'legacy', shareToken: 'token', teams: ['A', 'B'], bestOf: 3, games: [] }]));
  const server = createApp({ storagePath: file }).listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (path) => (await fetch(base + path)).json();
  const put = async (path, body) => fetch(base + path, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const empty = { Top: [], Jungle: [], Mid: [], Bot: [], Support: [] };
  assert.deepEqual((await get('/series/legacy')).pools, { A: empty, B: empty });
  assert.deepEqual((await get('/shared/token')).pools, { A: empty, B: empty });
  for (const body of [
    {}, { team: 'C', role: 'Top', champions: [] }, { team: 'A', role: 'top', champions: [] },
    { team: 'A', role: 'Top', champions: 'Ahri' }, { team: 'A', role: 'Top', champions: [' '] },
    { team: 'A', role: 'Top', champions: [1] }, { team: 'A', role: 'Top', champions: ['Ahri', ' ahri '] },
  ]) assert.equal((await put('/series/legacy/pools', body)).status, 400);
  assert.equal((await put('/series/missing/pools', { team: 'A', role: 'Top', champions: [] })).status, 404);
  const response = await put('/series/legacy/pools', { team: 'A', role: 'Top', champions: [' Aatrox ', 'Gnar'] });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).pools.A.Top, ['Aatrox', 'Gnar']);
  assert.equal((await put('/series/legacy/pools', { team: 'B', role: 'Mid', champions: ['Ahri'] })).status, 200);
  const reopened = createApp({ storagePath: file }).listen(0);
  t.after(() => new Promise((resolve) => reopened.close(resolve)));
  const restoredBase = `http://127.0.0.1:${reopened.address().port}`;
  const restored = await (await fetch(`${restoredBase}/series/legacy`)).json();
  const shared = await (await fetch(`${restoredBase}/shared/token`)).json();
  assert.deepEqual(restored.pools.A.Top, ['Aatrox', 'Gnar']);
  assert.deepEqual(restored.pools.B.Mid, ['Ahri']);
  assert.deepEqual(shared.pools, restored.pools);
  assert.equal((await put('/series/legacy/pools', { team: 'A', role: 'Top', champions: [] })).status, 200);
  assert.deepEqual((await get('/series/legacy')).pools.A.Top, []);
});
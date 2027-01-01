const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

test('undo and redo persist, respect game boundaries and preserve fearless locks', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-undo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'series.json');
  const servers = [];
  t.after(async () => { for (const server of servers) await new Promise((resolve) => server.close(resolve)); });
  function start() {
    const server = createApp({ storagePath: file }).listen(0);
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}`;
  }
  async function post(base, route, body = {}) {
    return fetch(base + route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }
  let base = start();
  const draft = await (await post(base, '/series', { teams: ['A', 'B'], bestOf: 3 })).json();
  const root = `/series/${draft.id}`;
  await post(base, `${root}/games`);
  for (const [i, team] of ['A', 'B', 'A', 'B', 'A', 'B'].entries()) {
    assert.equal((await post(base, `${root}/games/1/bans`, { team, champion: `Ban ${i}` })).status, 201);
  }
  await post(base, `${root}/games/1/picks`, { team: 'A', champion: 'Ahri' });
  await post(base, `${root}/games`);
  const game = `${root}/games/2`;
  assert.equal((await post(base, `${root}/games/1/undo`)).status, 400);
  assert.equal((await post(base, `${game}/undo`)).status, 400);
  assert.equal((await post(base, `${game}/redo`)).status, 400);
  for (const [i, team] of ['A', 'B', 'A', 'B', 'A', 'B'].entries()) {
    await post(base, `${game}/bans`, { team, champion: `New ban ${i}` });
  }
  assert.equal((await post(base, `${game}/picks`, { team: 'A', champion: 'Ahri' })).status, 400);
  assert.equal((await post(base, `${game}/picks`, { team: 'A', champion: 'Lux' })).status, 201);
  assert.equal((await post(base, `${game}/undo`)).status, 200);
  assert.equal((await post(base, `${game}/undo`)).status, 200);
  base = start();
  let restored = await (await fetch(base + root)).json();
  assert.equal(restored.games[0].picks[0].champion, 'Ahri');
  assert.equal(restored.games[1].picks.length, 0);
  assert.equal(restored.games[1].bans.length, 5);
  assert.equal(restored.games[1].redo.length, 2);
  assert.equal((await post(base, `${game}/redo`)).status, 200);
  assert.equal((await post(base, `${game}/redo`)).status, 200);
  assert.equal((await post(base, `${game}/redo`)).status, 400);
  restored = await (await fetch(base + root)).json();
  assert.equal(restored.games[1].picks[0].champion, 'Lux');
  await post(base, `${game}/undo`);
  assert.equal((await post(base, `${game}/picks`, { team: 'A', champion: 'Ahri' })).status, 400);
  assert.equal((await post(base, `${game}/picks`, { team: 'A', champion: 'Garen' })).status, 201);
  assert.equal((await post(base, `${game}/redo`)).status, 400);
  await post(base, `${game}/undo`);
  await post(base, `${root}/games`);
  assert.equal((await post(base, `${game}/redo`)).status, 400);
  assert.equal((await post(base, `${root}/games/999/undo`)).status, 404);
});
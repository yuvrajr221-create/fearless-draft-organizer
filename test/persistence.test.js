const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

test('series and draft rules survive reopening the JSON store', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'series.json');
  const servers = [];
  t.after(async () => { for (const server of servers) await new Promise((resolve) => server.close(resolve)); });
  function start() {
    const server = createApp({ storagePath: file }).listen(0);
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}`;
  }
  async function post(url, body = {}) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  }
  const base = start();
  const created = await (await post(`${base}/series`, { teams: ['A', 'B'], bestOf: 3 })).json();
  const route = `/series/${created.id}`;
  assert.equal((await post(base + route + '/games')).status, 201);
  assert.equal((await post(base + route + '/games/1/picks', { team: 'A', champion: 'Ahri' })).status, 201);
  assert.equal((await post(base + route + '/games/1/bans', { team: 'B', champion: 'Lux' })).status, 201);
  assert.equal((await post(base + route + '/games')).status, 201);
  const restarted = start();
  const restored = await (await fetch(restarted + route)).json();
  assert.equal(restored.games.length, 2);
  assert.deepEqual(restored.games[0].bans, [{ team: 'B', champion: 'Lux' }]);
  assert.equal((await post(restarted + route + '/games/2/picks', { team: 'B', champion: 'ahri' })).status, 400);
  assert.equal((await post(restarted + route + '/games/2/picks', { team: 'B', champion: 'Lux' })).status, 201);
  const again = start();
  assert.equal((await (await fetch(again + route)).json()).games[1].picks[0].champion, 'Lux');
  assert.equal((await fetch(again + '/view/' + created.shareToken)).status, 200);
  const shared = await (await fetch(again + '/shared/' + created.shareToken)).json();
  assert.equal(shared.id, undefined);
  assert.equal(shared.shareToken, undefined);
  assert.deepEqual(shared.games, (await (await fetch(again + route)).json()).games);
  assert.equal((await post(again + `/series/${created.shareToken}/games`)).status, 404);
  assert.equal((await fetch(again + '/shared/missing')).status, 404);
});

test('storage errors do not acknowledge or retain failed mutations', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'series.json');
  const app = createApp({ storagePath: file });
  const server = app.listen(0);
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body) => fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const draft = await (await post('/series', { teams: ['A', 'B'], bestOf: 3 })).json();
  fs.renameSync(dir, dir + '-moved');
  t.after(() => fs.rmSync(dir + '-moved', { recursive: true, force: true }));
  assert.equal((await post(`/series/${draft.id}/games`, {})).status, 500);
  assert.deepEqual((await (await fetch(base + `/series/${draft.id}`)).json()).games, []);
});
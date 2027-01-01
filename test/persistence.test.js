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
  for (const [i, team] of ['A', 'B', 'A', 'B', 'A', 'B'].entries()) {
    assert.equal((await post(base + route + '/games/1/bans', { team, champion: i === 1 ? 'Lux' : `Ban ${i}` })).status, 201);
  }
  assert.equal((await post(base + route + '/games/1/picks', { team: 'A', champion: 'Ahri' })).status, 201);
  assert.equal((await post(base + route + '/games')).status, 201);
  const restarted = start();
  const restored = await (await fetch(restarted + route)).json();
  assert.equal(restored.games.length, 2);
  assert.deepEqual(restored.games[0].bans[1], { team: 'B', champion: 'Lux' });
  for (const [i, team] of ['A', 'B', 'A', 'B', 'A', 'B'].entries()) {
    assert.equal((await post(restarted + route + '/games/2/bans', { team, champion: `New ban ${i}` })).status, 201);
  }
  assert.equal((await post(restarted + route + '/games/2/picks', { team: 'A', champion: 'ahri' })).status, 400);
  assert.equal((await post(restarted + route + '/games/2/picks', { team: 'A', champion: 'Lux' })).status, 201);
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

test('game results and notes persist, can be corrected, and are shared', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-results-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'series.json');
  const servers = [];
  t.after(async () => { for (const server of servers) await new Promise((resolve) => server.close(resolve)); });
  const start = () => {
    const server = createApp({ storagePath: file }).listen(0);
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}`;
  };
  const request = (url, method, body) => fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const base = start();
  const draft = await (await request(base + '/series', 'POST', { teams: ['A', 'B'], bestOf: 3 })).json();
  const route = `/series/${draft.id}/games`;
  await request(base + route, 'POST', {});
  await request(base + route, 'POST', {});
  assert.equal((await request(base + route + '/1', 'PATCH', { winner: 'A', notes: 'First\nnotes' })).status, 200);
  assert.equal((await request(base + route + '/2', 'PATCH', { winner: 'B', notes: '<script>text</script>' })).status, 200);
  assert.equal((await request(base + route + '/1', 'PATCH', { winner: 'B', notes: 42 })).status, 400);
  assert.equal((await request(base + route + '/1', 'PATCH', { winner: 'C' })).status, 400);
  assert.equal((await request(base + route + '/1', 'PATCH', {})).status, 400);
  assert.equal((await request(base + route + '/3', 'PATCH', { winner: 'A' })).status, 404);
  const restarted = start();
  let restored = await (await fetch(restarted + `/series/${draft.id}`)).json();
  assert.equal(restored.games[0].winner, 'A');
  assert.equal(restored.games[0].notes, 'First\nnotes');
  assert.equal(restored.games[1].winner, 'B');
  const shared = await (await fetch(restarted + '/shared/' + draft.shareToken)).json();
  assert.deepEqual(shared.games, restored.games);
  assert.equal((await request(restarted + route + '/1', 'PATCH', { winner: null })).status, 200);
  restored = await (await fetch(start() + `/series/${draft.id}`)).json();
  assert.equal(restored.games[0].winner, null);
  assert.equal(restored.games[0].notes, 'First\nnotes');
  assert.equal((await request(restarted + `/series/${draft.shareToken}/games/1`, 'PATCH', { winner: 'A' })).status, 404);
});

test('demo results and notes are returned and persist after reopening', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-demo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'series.json');
  const servers = [];
  t.after(async () => { for (const server of servers) await new Promise((resolve) => server.close(resolve)); });
  const start = () => {
    const server = createApp({ storagePath: file }).listen(0);
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}`;
  };
  const response = await fetch(start() + '/demo', { method: 'POST' });
  assert.equal(response.status, 201);
  const demo = await response.json();
  assert.deepEqual(demo.teams, ['Cloud9', 'Team Liquid']);
  assert.equal(demo.games.length, 3);
  assert.equal(demo.games[0].winner, 'Cloud9');
  assert.equal(demo.games[1].winner, 'Team Liquid');
  for (const game of demo.games.slice(0, 2)) {
    assert.equal(typeof game.notes, 'string');
    assert.ok(game.notes.trim().length > 0);
  }
  assert.equal(demo.games[2].winner, null);
  assert.equal(demo.games[2].notes, '');
  const restarted = start();
  const restored = await (await fetch(restarted + `/series/${demo.id}`)).json();
  assert.deepEqual(restored.games, demo.games);
  const shared = await (await fetch(restarted + `/shared/${demo.shareToken}`)).json();
  assert.deepEqual(shared.games, demo.games);
});
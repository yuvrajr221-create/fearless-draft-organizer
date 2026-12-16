const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createChampionCache } = require('../src/champions');
const app = require('../src/app');
const champions = require('../src/champions');

const response = (data, ok = true) => ({ ok, json: async () => data });

test('loads Data Dragon once and serves the cached champion objects', async (t) => {
  const calls = [];
  const server = app.listen(0);
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const url = `http://127.0.0.1:${server.address().port}/champions`;
  const fallback = await fetch(url);
  assert.deepEqual((await fallback.json())[0], { name: 'Aatrox', icon: null, roles: ['Top'] });
  await champions.load(async (url) => {
    calls.push(url);
    return calls.length === 1
      ? response(['15.1.1'])
      : response({ data: {
        MonkeyKing: { name: 'Wukong', tags: ['Fighter'], image: { full: 'MonkeyKing.png' } },
        Unknown: { name: 'Future Champion', tags: ['Mage'], image: { full: 'Future.png' } },
      } });
  });
  await champions.load(async () => { throw new Error('must not fetch again'); });
  const expected = [
    { name: 'Wukong', icon: 'https://ddragon.leagueoflegends.com/cdn/15.1.1/img/champion/MonkeyKing.png', roles: ['Top', 'Jungle'] },
    { name: 'Future Champion', icon: 'https://ddragon.leagueoflegends.com/cdn/15.1.1/img/champion/Future.png', roles: [] },
  ];
  for (let i = 0; i < 2; i++) {
    const result = await fetch(url);
    assert.equal(result.status, 200);
    assert.match(result.headers.get('content-type'), /application\/json/);
    assert.deepEqual(await result.json(), expected);
  }
  assert.equal(calls.length, 2);
  assert.equal(calls[0], 'https://ddragon.leagueoflegends.com/api/versions.json');
  assert.equal(calls[1], 'https://ddragon.leagueoflegends.com/cdn/15.1.1/data/en_US/champion.json');
});

test('uses the complete frontend list when loading fails or responses are malformed', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
  const names = source.match(/const CHAMPIONS = `([^`]*)`\.split\('\|'\)/)[1].split('|');
  for (const fetcher of [
    async () => { throw new Error('offline'); },
    async () => response(null, false),
    async () => response([]),
    async (url) => url.endsWith('versions.json') ? response(['15.1.1']) : response({ data: {} }),
    async (url) => url.endsWith('versions.json') ? response(['15.1.1']) : response({ data: { Ahri: { name: 'Ahri' } } }),
  ]) {
    const cache = createChampionCache();
    await cache.load(fetcher);
    assert.deepEqual(cache.get().map(({ name }) => name), names);
    assert.ok(cache.get().every(({ icon, roles }) => icon === null && Array.isArray(roles) && roles.length > 0));
    assert.deepEqual(cache.get().find(({ name }) => name === 'Kai\'Sa').roles, ['Bot']);
    assert.deepEqual(cache.get().find(({ name }) => name === 'Lux').roles, ['Mid', 'Support']);
  }
});

test('fallback roles are valid, distinct lane positions and do not share arrays', () => {
  const cache = createChampionCache();
  const valid = new Set(['Top', 'Jungle', 'Mid', 'Bot', 'Support']);
  for (const { roles } of cache.get()) {
    assert.ok(roles.every((role) => valid.has(role)));
    assert.equal(new Set(roles).size, roles.length);
  }
  const aatrox = cache.get().find(({ name }) => name === 'Aatrox');
  const ahri = cache.get().find(({ name }) => name === 'Ahri');
  assert.notEqual(aatrox.roles, ahri.roles);
  assert.notEqual(aatrox.roles, createChampionCache().get()[0].roles);
});
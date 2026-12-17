const { test } = require('node:test');
const assert = require('node:assert/strict');
const { championStatus, seriesSummary, lowOptions } = require('../public/app');

test('champion availability includes earlier picks from both teams but not earlier bans', () => {
  const series = { games: [
    { picks: [{ team: 'Blue', champion: ' Ahri ' }, { team: 'Red', champion: 'Jinx' }], bans: [{ team: 'Blue', champion: 'Lux' }] },
    { picks: [{ team: 'Red', champion: 'Garen' }], bans: [{ team: 'Blue', champion: 'Ashe' }] },
  ] };
  assert.equal(championStatus(series, 'ahri'), 'locked');
  assert.equal(championStatus(series, 'JINX'), 'locked');
  assert.equal(championStatus(series, 'Lux'), 'available');
  assert.equal(championStatus(series, 'Garen'), 'used');
  assert.equal(championStatus(series, 'Ashe'), 'used');
  assert.equal(championStatus(series, 'Zed'), 'available');
});

test('series summary uses each team pool and excludes locks, current picks and bans', () => {
  const series = { teams: ['Blue', 'Red'], pools: {
    Blue: { Mid: ['Ahri', 'Lux', 'Zed', 'Garen', 'Ashe'], Support: ['Lux'] },
    Red: { Mid: ['Jinx', 'Zed'], Support: ['Ashe'] },
  }, games: [
    { picks: [{ team: 'Blue', champion: ' Ahri ' }, { team: 'Red', champion: 'Jinx' }], bans: [{ team: 'Blue', champion: 'Lux' }] },
    { picks: [{ team: 'Red', champion: 'Garen' }], bans: [{ team: 'Blue', champion: 'Ashe' }] },
  ] };
  const champions = [
    { name: 'Ahri', roles: ['Mid'] }, { name: 'Jinx', roles: ['Bot'] },
    { name: 'Garen', roles: ['Top'] }, { name: 'Ashe', roles: ['Bot', 'Support'] },
    { name: 'Lux', roles: ['Mid', 'Support'] }, { name: 'Zed', roles: ['Mid'] },
    { name: 'Unknown', roles: [] },
  ];
  const summary = seriesSummary(series, champions);
  assert.deepEqual(summary.teams.map((team) => team.locked), [['Ahri'], ['Jinx']]);
  assert.deepEqual(summary.teams[0].available.Mid, ['Lux', 'Zed']);
  assert.deepEqual(summary.teams[0].available.Support, ['Lux']);
  assert.deepEqual(summary.teams[1].available.Mid, ['Zed']);
  assert.deepEqual(summary.teams[1].available.Support, []);
});

test('series summary has no locks in the first game and handles empty games', () => {
  const champions = [{ name: 'Ahri', roles: ['Mid'] }];
  for (const games of [[], [{ picks: [{ team: 'Blue', champion: 'Ahri' }], bans: [] }]]) {
    const summary = seriesSummary({ teams: ['Blue', 'Red'], pools: { Blue: { Mid: ['Ahri'] } }, games }, champions);
    assert.deepEqual(summary.teams.map((team) => team.locked), [[], []]);
    assert.deepEqual(summary.teams[0].available.Mid, games.length ? [] : ['Ahri']);
  }
});

test('legacy series without pools has empty team pools', () => {
  const summary = seriesSummary({ teams: ['Blue', 'Red'], games: [] }, [{ name: 'Ahri' }]);
  assert.deepEqual(summary.teams[0].available.Mid, []);
});

test('low-options warning threshold includes zero, one and two champions', () => {
  assert.equal(lowOptions([]), true);
  assert.equal(lowOptions(['A']), true);
  assert.equal(lowOptions(['A', 'B']), true);
  assert.equal(lowOptions(['A', 'B', 'C']), false);
});

function browser(pathname, respond, storage = new Map(), mobile = false) {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const elements = new Map();
  const requests = [];
  function element() {
    return {
      hidden: false, value: '', textContent: '', children: [], listeners: {},
      classList: { add() {} },
      append(...children) { this.children.push(...children); },
      replaceChildren() { this.children = []; },
      setAttribute() {},
      addEventListener(type, listener) { this.listeners[type] = listener; },
      showModal() { this.open = true; },
      close() { this.open = false; },
      focus() {},
      getBoundingClientRect() { return { left: 0, right: 400, top: 200, bottom: 800 }; },
      select() {},
    };
  }
  const document = {
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, element());
      return elements.get(selector);
    },
    createElement: element,
  };
  const context = {
    document,
    window: {
      location: { pathname, origin: 'https://example.test' }, confirm: () => true,
      matchMedia: () => ({ matches: mobile, addEventListener() {} }),
      localStorage: {
        getItem: (key) => storage.get(key) || null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: (key) => storage.delete(key),
      },
    },
    FormData: class { get(name) { return { blue: 'Blue', red: 'Red', bestOf: '3' }[name]; } },
    fetch: async (url, options) => {
      requests.push({ url, options });
      const { data, ok = true, status = ok ? 200 : 404 } = respond(url, options);
      return { ok, status, json: async () => data };
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/app.js'), 'utf8'), context);
  return { elements, requests };
}

const sharedSeries = { teams: ['Blue', 'Red'], bestOf: 3, games: [{ number: 1, picks: [], bans: [] }] };
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('viewer loads a token without an id and disables mutation controls', async () => {
  const { elements, requests } = browser('/view/secret%2Btoken', (url) => ({
    data: url === '/champions' ? [{ name: 'Ahri' }] : sharedSeries,
  }));
  await settle();
  assert.deepEqual(requests.map(({ url }) => url), ['/shared/secret%2Btoken', '/champions']);
  assert.equal(elements.get('#draft').hidden, false);
  assert.equal(elements.get('#setup').hidden, true);
  assert.equal(elements.get('#next-game').hidden, true);
  assert.equal(elements.get('#board').children[0].children[2].children[0].disabled, true);
  assert.equal(elements.get('#champions').children[0].disabled, true);
  assert.equal(elements.get('#pool-editor').hidden, true);
  await elements.get('#next-game').listeners.click();
  assert.equal(requests.length, 2);
});

test('viewer displays an error for an unknown token', async () => {
  const { elements } = browser('/view/missing', (url) => url === '/champions'
    ? { data: [] } : { ok: false, data: { error: 'share not found' } });
  await settle();
  assert.equal(elements.get('#message').textContent, 'share not found');
});

test('editable series share link contains the encoded token, not its id', async () => {
  const storage = new Map();
  const { elements } = browser('/', (url) => {
    if (url === '/champions') return { data: [] };
    return { data: { ...sharedSeries, id: 'private-id', shareToken: 'secret+token' } };
  }, storage);
  await elements.get('#series-form').listeners.submit({ preventDefault() {}, currentTarget: {} });
  assert.equal(elements.get('#share-link').value, 'https://example.test/view/secret%2Btoken');
  assert.equal(storage.get('editingSeriesId'), 'private-id');
});

test('normal startup resumes the stored editable series', async () => {
  const storage = new Map([['editingSeriesId', 'private-id']]);
  const { elements, requests } = browser('/', (url) => ({
    data: url === '/champions' ? [] : { ...sharedSeries, id: 'private-id', shareToken: 'token' },
  }), storage);
  await settle();
  assert.equal(requests[0].url, '/series/private-id');
  assert.equal(elements.get('#draft').hidden, false);
  assert.equal(elements.get('#share-link').value, 'https://example.test/view/token');
  assert.equal(elements.get('#next-game').disabled, false);
});

test('missing stored series is forgotten and reported', async () => {
  const storage = new Map([['editingSeriesId', 'missing']]);
  const { elements } = browser('/', (url) => url === '/champions'
    ? { data: [] } : { ok: false, data: { error: 'series not found' } }, storage);
  await settle();
  assert.equal(storage.has('editingSeriesId'), false);
  assert.equal(elements.get('#message').textContent, 'series not found');
});

test('shared view never loads or changes the stored editing id', async () => {
  const storage = new Map([['editingSeriesId', 'private-id']]);
  const { requests } = browser('/view/token', (url) => ({ data: url === '/champions' ? [] : sharedSeries }), storage);
  await settle();
  assert.deepEqual(requests.map(({ url }) => url), ['/shared/token', '/champions']);
  assert.equal(storage.get('editingSeriesId'), 'private-id');
});

test('demo button loads and remembers a new editable series', async () => {
  const storage = new Map();
  const demo = { ...sharedSeries, bestOf: 5, id: 'demo-id', shareToken: 'demo-token' };
  const { elements, requests } = browser('/', (url) => ({ data: url === '/champions' ? [] : demo }), storage);
  await elements.get('#load-demo').listeners.click();
  assert.equal(requests.find(({ url }) => url === '/demo').options.method, 'POST');
  assert.equal(storage.get('editingSeriesId'), 'demo-id');
  assert.equal(elements.get('#draft').hidden, false);
  assert.equal(elements.get('#share-link').value, 'https://example.test/view/demo-token');
});

test('pool editor saves selected champions for the chosen team and role', async () => {
  const draft = { ...sharedSeries, id: 'id', shareToken: 'token', pools: {} };
  const { elements, requests } = browser('/', (url, options) => {
    if (url === '/champions') return { data: [{ name: 'Ahri' }, { name: 'Lux' }] };
    if (options?.method === 'PUT') return { data: { ...draft, pools: { Blue: { Top: ['Ahri'] } } } };
    return { data: draft };
  });
  await settle();
  await elements.get('#series-form').listeners.submit({ preventDefault() {}, currentTarget: {} });
  const checkbox = elements.get('#pool-options').children[0].children[0];
  checkbox.checked = true;
  await checkbox.listeners.change();
  const saved = requests.find(({ options }) => options?.method === 'PUT');
  assert.equal(saved.url, '/series/id/pools');
  assert.deepEqual(JSON.parse(saved.options.body), { team: 'Blue', role: 'Top', champions: ['Ahri'] });
  assert.equal(elements.get('#pool-options').children[0].children[0].checked, true);
});

test('mobile picker orders availability, filters, and closes from controls or backdrop', async () => {
  const draft = { ...sharedSeries, id: 'id', shareToken: 'token', games: [
    { number: 1, picks: [{ team: 'Blue', champion: 'Ahri' }], bans: [] },
    { number: 2, picks: [], bans: [{ team: 'Red', champion: 'Lux' }] },
  ] };
  const storage = new Map([['editingSeriesId', 'id']]);
  const { elements, requests } = browser('/', (url) => ({ data: url === '/champions'
    ? [{ name: 'Ahri' }, { name: 'Lux' }, { name: 'Zed' }] : draft }), storage, true);
  await settle();
  const open = () => elements.get('#board').children[0].children[2].children[0].listeners.click();
  open();
  const picker = elements.get('#picker');
  const grid = elements.get('#picker-champions');
  assert.equal(picker.open, true);
  assert.deepEqual(grid.children.map((button) => button.children[0].textContent), ['Zed', 'Lux', 'Ahri']);
  assert.deepEqual(grid.children.map((button) => button.disabled), [false, true, true]);
  await grid.children[2].listeners.click();
  assert.equal(requests.length, 2);
  elements.get('#picker-search').value = 'ah';
  elements.get('#picker-search').listeners.input();
  assert.equal(grid.children.length, 1);
  assert.equal(grid.children[0].children[0].textContent, 'Ahri');
  picker.listeners.click({ target: picker, clientX: 10, clientY: 300 });
  assert.equal(picker.open, true);
  picker.listeners.click({ target: picker, clientX: 10, clientY: 100 });
  assert.equal(picker.open, false);
  open();
  elements.get('#picker-close').listeners.click();
  assert.equal(picker.open, false);
});
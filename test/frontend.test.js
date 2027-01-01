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

function browser(pathname, respond, storage = new Map(), mobile = false, configResponse = null) {
  const vm = require('node:vm');
  const fs = require('node:fs');
  const elements = new Map();
  const requests = [];
  const drawings = [];
  const downloads = [];
  const clipboard = { values: [], async writeText(value) { this.values.push(value); } };
  let now = 0;
  let tick;
  function element() {
    return {
      hidden: false, value: '', textContent: '', children: [], listeners: {},
      classList: { values: new Set(), add(name) { this.values.add(name); }, toggle(name, force) { if (force) this.values.add(name); else this.values.delete(name); }, contains(name) { return this.values.has(name); } },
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
      if (!elements.has(selector)) {
        const created = element();
        if (selector === '#timer-enabled') created.checked = true;
        elements.set(selector, created);
      }
      return elements.get(selector);
    },
    createElement(tag) {
      const created = element();
      if (tag === 'canvas') {
        created.getContext = () => ({ fillRect() {}, fillText(text) { drawings.push(text); } });
        created.toDataURL = (type) => `data:${type};base64,test`;
      }
      if (tag === 'a') created.click = () => downloads.push({ href: created.href, filename: created.download });
      return created;
    },
  };
  const context = {
    document,
    window: {
      location: { pathname, origin: 'https://example.test' }, confirm: () => true,
      setInterval(callback) { tick = callback; },
      setTimeout() { return 1; }, clearTimeout() {},
      matchMedia: () => ({ matches: mobile, addEventListener() {} }),
      localStorage: {
        getItem: (key) => storage.get(key) || null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: (key) => storage.delete(key),
      },
    },
    navigator: { clipboard },
    FormData: class { get(name) { return { blue: 'Blue', red: 'Red', bestOf: '3' }[name]; } },
    Date: class extends Date { static now() { return now; } },
    fetch: async (url, options) => {
      requests.push({ url, options });
      const { data, ok = true, status = ok ? 200 : 404 } = url === '/draft-config' ? (configResponse || { data: { order: [
        { type: 'bans', side: 1, slot: 1 }, { type: 'bans', side: 0, slot: 1 }, { type: 'picks', side: 1, slot: 1 },
      ], timerSeconds: 30 } }) : await respond(url, options);
      return { ok, status, json: async () => data };
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/app.js'), 'utf8'), context);
  return { elements, requests, drawings, downloads, clipboard, advance(ms) { now += ms; tick(); } };
}

const sharedSeries = { teams: ['Blue', 'Red'], bestOf: 3, games: [{ number: 1, picks: [], bans: [] }] };
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('active slot advances on submission and timer expires, toggles and resets', async () => {
  const draft = { ...sharedSeries, id: 'id', shareToken: 'token', games: [{ number: 1, picks: [], bans: [] }] };
  const storage = new Map([['editingSeriesId', 'id']]);
  const { elements, requests, advance } = browser('/', (url, options) => {
    if (url === '/champions') return { data: [{ name: 'Ahri' }, { name: 'Lux' }] };
    if (options?.method === 'POST') draft.games[0].bans.push(JSON.parse(options.body));
    return { data: draft };
  }, storage);
  await settle();
  const slot = (side, group, index) => elements.get('#board').children[side].children[group].children[index];
  assert.equal(slot(0, 2, 0).disabled, true);
  assert.equal(slot(1, 2, 0).disabled, false);
  assert.equal(slot(1, 2, 0).classList.contains('active'), true);
  assert.equal(slot(1, 4, 0).disabled, true);
  assert.equal(elements.get('#turn-timer').textContent, '30s');
  advance(30000);
  assert.equal(elements.get('#turn-timer').textContent, 'Expired');
  slot(1, 2, 0).listeners.click();
  await elements.get('#champions').children[0].listeners.click();
  assert.equal(requests.filter(({ options }) => options?.method === 'POST').length, 1);
  assert.equal(slot(0, 2, 0).disabled, false);
  assert.equal(slot(0, 2, 0).classList.contains('active'), true);
  assert.equal(slot(1, 2, 0).disabled, true);
  assert.equal(elements.get('#turn-timer').textContent, '30s');
  const toggle = elements.get('#timer-enabled');
  toggle.checked = false;
  toggle.listeners.change();
  advance(60000);
  assert.equal(elements.get('#turn-timer').textContent, '');
  toggle.checked = true;
  toggle.listeners.change();
  assert.equal(elements.get('#turn-timer').textContent, '30s');
  advance(1000);
  assert.equal(elements.get('#turn-timer').textContent, '29s');
});

test('configured timer duration is used and missing configuration disables drafting', async () => {
  const draft = { ...sharedSeries, id: 'id', shareToken: 'token' };
  const storage = new Map([['editingSeriesId', 'id']]);
  const respond = (url) => ({ data: url === '/champions' ? [] : draft });
  const configured = browser('/', respond, storage, false, { data: { order: [{ type: 'picks', side: 0, slot: 1 }], timerSeconds: 12 } });
  await settle();
  assert.equal(configured.elements.get('#turn-timer').textContent, '12s');
  assert.equal(configured.elements.get('#board').children[0].children[4].children[0].disabled, false);
  const unavailable = browser('/', respond, storage, false, { ok: false, data: { error: 'config unavailable' } });
  await settle();
  assert.equal(unavailable.elements.get('#turn-label').textContent, 'Draft configuration unavailable');
  assert.equal(unavailable.elements.get('#board').children[0].children[2].children[0].disabled, true);
  assert.equal(unavailable.elements.get('#board').children[1].children[2].children[0].disabled, true);
});

test('viewer loads a token without an id and disables mutation controls', async () => {
  const { elements, requests } = browser('/view/secret%2Btoken', (url) => ({
    data: url === '/champions' ? [{ name: 'Ahri' }] : sharedSeries,
  }));
  await settle();
  assert.deepEqual(requests.map(({ url }) => url), ['/draft-config', '/shared/secret%2Btoken', '/champions']);
  assert.equal(elements.get('#draft').hidden, false);
  assert.equal(elements.get('#setup').hidden, true);
  assert.equal(elements.get('#next-game').hidden, true);
  assert.equal(elements.get('#board').children[0].children[2].children[0].disabled, true);
  assert.equal(elements.get('#champions').children[0].disabled, true);
  assert.equal(elements.get('#pool-editor').hidden, true);
  await elements.get('#next-game').listeners.click();
  assert.equal(requests.length, 3);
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

test('copy share link confirms success and reports clipboard failures', async () => {
  const draft = { ...sharedSeries, id: 'private-id', shareToken: 'secret+token' };
  const view = browser('/', (url) => ({ data: url === '/champions' ? [] : draft }), new Map([['editingSeriesId', 'private-id']]));
  await settle();
  await view.elements.get('#copy-share').listeners.click();
  assert.deepEqual(view.clipboard.values, ['https://example.test/view/secret%2Btoken']);
  assert.equal(view.elements.get('#toast').textContent, 'Share link copied');
  assert.equal(view.elements.get('#toast').hidden, false);
  view.clipboard.writeText = async () => { throw new Error('denied'); };
  await view.elements.get('#copy-share').listeners.click();
  assert.match(view.elements.get('#toast').textContent, /Could not copy/);
});

test('export draws current game slots and downloads a PNG in the shared view', async () => {
  const draft = { ...sharedSeries, games: [
    { number: 1, picks: [{ team: 'Blue', champion: 'Old' }], bans: [] },
    { number: 2, picks: [{ team: 'Blue', champion: 'Ahri' }], bans: [{ team: 'Red', champion: 'Lux' }] },
  ] };
  const view = browser('/view/token', (url) => ({ data: url === '/champions' ? [] : draft }));
  await settle();
  view.elements.get('#export-draft').listeners.click();
  assert.ok(view.drawings.includes('1. Ahri'));
  assert.ok(view.drawings.includes('1. Lux'));
  assert.ok(view.drawings.includes('2. Empty'));
  assert.equal(view.drawings.includes('1. Old'), false);
  assert.deepEqual(view.downloads, [{ href: 'data:image/png;base64,test', filename: 'draft-game-2.png' }]);
});

test('normal startup resumes the stored editable series', async () => {
  const storage = new Map([['editingSeriesId', 'private-id']]);
  const { elements, requests } = browser('/', (url) => ({
    data: url === '/champions' ? [] : { ...sharedSeries, id: 'private-id', shareToken: 'token' },
  }), storage);
  await settle();
  assert.equal(requests[1].url, '/series/private-id');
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
  assert.deepEqual(requests.map(({ url }) => url), ['/draft-config', '/shared/token', '/champions']);
  assert.equal(storage.get('editingSeriesId'), 'private-id');
});

test('demo button loads and remembers a new editable series', async () => {
  const storage = new Map();
  const demo = { ...sharedSeries, teams: ['Cloud9', 'Team Liquid'], bestOf: 5, id: 'demo-id', shareToken: 'demo-token', games: [
    { number: 1, picks: [], bans: [], winner: 'Cloud9', notes: 'Cloud9 takes the opening game.' },
    { number: 2, picks: [], bans: [], winner: 'Team Liquid', notes: 'Team Liquid levels the series.' },
    { number: 3, picks: [], bans: [], winner: null, notes: '' },
  ] };
  const { elements, requests } = browser('/', (url) => ({ data: url === '/champions' ? [] : demo }), storage);
  await elements.get('#load-demo').listeners.click();
  assert.equal(requests.find(({ url }) => url === '/demo').options.method, 'POST');
  assert.equal(storage.get('editingSeriesId'), 'demo-id');
  assert.equal(elements.get('#draft').hidden, false);
  assert.equal(elements.get('#share-link').value, 'https://example.test/view/demo-token');
  assert.equal(elements.get('#series-score').textContent, 'Cloud9 1 – Team Liquid 1');
  const cards = elements.get('#game-results').children;
  assert.equal(cards[0].children[1].children[0].children[0].value, 'Cloud9');
  assert.equal(cards[0].children[1].children[1].children[0].value, demo.games[0].notes);
  assert.equal(cards[1].children[1].children[0].children[0].value, 'Team Liquid');
  assert.equal(cards[1].children[1].children[1].children[0].value, demo.games[1].notes);
});

test('summary estimates configured pools and warns only below unstarted games', async () => {
  const draft = { ...sharedSeries, bestOf: 5, pools: {
    Blue: { Top: ['Ahri', 'Lux', 'Zed'], Jungle: ['Ahri'], Mid: ['Ahri', 'Lux', 'Zed', 'Garen'] },
    Red: { Top: ['Lux'] },
  }, games: [
    { number: 1, picks: [{ team: 'Red', champion: 'AHRI' }], bans: [] },
    { number: 2, picks: [], bans: [{ team: 'Blue', champion: 'Garen' }] },
  ] };
  const { elements } = browser('/view/token', (url) => ({ data: url === '/champions' ? [] : draft }));
  await settle();
  const cards = elements.get('#summary').children;
  assert.equal(cards[0].children[1].open, false);
  assert.equal(cards[1].children[1].open, false);
  const row = (team, role) => cards[team].children[1].children[role + 2];
  assert.equal(row(0, 0).children[2].textContent, 'Pool lasts about 2 more games (3 unstarted games in series)');
  assert.equal(row(0, 1).children[2].textContent, 'Pool lasts about 0 more games (3 unstarted games in series)');
  assert.equal(row(0, 2).children[2].textContent, 'Pool lasts about 2 more games (3 unstarted games in series)');
  assert.equal(row(1, 0).children[2].textContent, 'Pool lasts about 1 more game (3 unstarted games in series)');
  assert.equal(row(1, 0).children.filter((child) => child.className === 'role-warning').length, 1);
  assert.equal(row(1, 0).children[1].textContent, '⚠ Pool may run out');
  assert.equal(row(1, 1).children.some((child) => child.textContent.startsWith('Pool lasts')), false);

  const enough = { ...draft, bestOf: 4 };
  const view = browser('/view/token', (url) => ({ data: url === '/champions' ? [] : enough }));
  await settle();
  const top = view.elements.get('#summary').children[0].children[1].children[2];
  const estimate = top.children[2];
  assert.equal(estimate.textContent, 'Pool lasts about 2 more games (2 unstarted games in series)');
  assert.equal(top.children[1].textContent, '⚠ Low pool');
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
  elements.get('#summary').children[0].children[1].open = true;
  const checkbox = elements.get('#pool-options').children[0].children[0];
  checkbox.checked = true;
  await checkbox.listeners.change();
  const saved = requests.find(({ options }) => options?.method === 'PUT');
  assert.equal(saved.url, '/series/id/pools');
  assert.deepEqual(JSON.parse(saved.options.body), { team: 'Blue', role: 'Top', champions: ['Ahri'] });
  assert.equal(elements.get('#pool-options').children[0].children[0].checked, true);
  assert.equal(elements.get('#summary').children[0].children[1].open, true);
});

test('team champion pool editor is collapsed by default', () => {
  const html = require('node:fs').readFileSync(require.resolve('../public/index.html'), 'utf8');
  assert.match(html, /id="pool-editor"[^>]*>\s*<details>\s*<summary>/);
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
  assert.equal(requests.length, 3);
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

test('undo and redo update the board, availability, timer and mobile picker', async () => {
  const action = { type: 'bans', team: 'Red', champion: 'Ahri' };
  const base = { ...sharedSeries, id: 'id', shareToken: 'token' };
  const before = { ...base, games: [{ number: 2, picks: [], bans: [{ team: 'Red', champion: 'Ahri' }] }] };
  const undone = { ...base, games: [{ number: 2, picks: [], bans: [], redo: [action] }] };
  const redone = { ...base, games: [{ number: 2, picks: [], bans: [{ team: 'Red', champion: 'Ahri' }], redo: [] }] };
  const { elements, requests, advance } = browser('/', (url) => ({ data: url === '/champions' ? [{ name: 'Ahri' }] : url.endsWith('/undo') ? undone : url.endsWith('/redo') ? redone : before }), new Map([['editingSeriesId', 'id']]), true);
  await settle();
  const undo = elements.get('#undo');
  const redo = elements.get('#redo');
  assert.equal(undo.disabled, false);
  assert.equal(redo.disabled, true);
  elements.get('#board').children[0].children[2].children[0].listeners.click();
  assert.equal(elements.get('#picker').open, true);
  advance(5000);
  await undo.listeners.click();
  assert.equal(elements.get('#picker').open, false);
  assert.equal(undo.disabled, true);
  assert.equal(redo.disabled, false);
  assert.equal(elements.get('#turn-label').textContent, 'Red · Ban 1');
  assert.equal(elements.get('#turn-timer').textContent, '30s');
  assert.equal(elements.get('#champions').children[0].className, 'champion available');
  await redo.listeners.click();
  assert.equal(undo.disabled, false);
  assert.equal(redo.disabled, true);
  assert.equal(elements.get('#turn-label').textContent, 'Blue · Ban 1');
  assert.equal(elements.get('#champions').children[0].className, 'champion used');
  assert.deepEqual(requests.filter(({ options }) => options?.method === 'POST').map(({ url }) => url), ['/series/id/games/2/undo', '/series/id/games/2/redo']);
});

test('history controls guard read-only and busy states and report errors', async () => {
  const draft = { ...sharedSeries, id: 'id', shareToken: 'token', games: [{ number: 1, picks: [{ team: 'Red', champion: 'Ahri' }], bans: [], redo: [{ type: 'bans', team: 'Blue', champion: 'Lux' }] }] };
  let resolveUndo;
  const { elements, requests } = browser('/', (url) => {
    if (url.endsWith('/undo')) return new Promise((resolve) => { resolveUndo = resolve; });
    return { data: url === '/champions' ? [] : draft };
  }, new Map([['editingSeriesId', 'id']]));
  await settle();
  const pending = elements.get('#undo').listeners.click();
  assert.equal(elements.get('#undo').disabled, true);
  assert.equal(elements.get('#redo').disabled, true);
  await elements.get('#redo').listeners.click();
  resolveUndo({ ok: false, data: { error: 'Cannot undo' } });
  await pending;
  assert.equal(elements.get('#message').textContent, 'Cannot undo');
  assert.equal(elements.get('#undo').disabled, false);
  assert.equal(elements.get('#redo').disabled, false);
  assert.equal(requests.filter(({ options }) => options?.method === 'POST').length, 1);
  const viewer = browser('/view/token', (url) => ({ data: url === '/champions' ? [] : draft }));
  await settle();
  assert.equal(viewer.elements.get('#undo').hidden, true);
  assert.equal(viewer.elements.get('#redo').hidden, true);
  await viewer.elements.get('#undo').listeners.click();
  await viewer.elements.get('#redo').listeners.click();
  assert.equal(viewer.requests.filter(({ options }) => options?.method === 'POST').length, 0);
});

test('game results save past games, retain failed edits, and update the score', async () => {
  const draft = { ...sharedSeries, id: 'id', shareToken: 'token', games: [
    { number: 1, picks: [], bans: [] },
    { number: 2, picks: [], bans: [], winner: 'Red', notes: 'First note' },
  ] };
  let fail = true;
  const { elements, requests } = browser('/', (url, options) => {
    if (url === '/champions') return { data: [] };
    if (options?.method === 'PATCH') {
      if (fail) return { ok: false, data: { error: 'Save failed' } };
      return { data: { ...draft, games: [{ ...draft.games[0], ...JSON.parse(options.body) }, draft.games[1]] } };
    }
    return { data: draft };
  }, new Map([['editingSeriesId', 'id']]));
  await settle();
  const form = () => elements.get('#game-results').children[0].children[1];
  assert.equal(elements.get('#series-score').textContent, 'Blue 0 – Red 1');
  assert.equal(form().children[0].children[0].value, '');
  const winner = form().children[0].children[0];
  const notes = form().children[1].children[0];
  winner.value = 'Blue'; winner.listeners.change();
  notes.value = 'Line one\nLine two'; notes.listeners.input();
  await form().listeners.submit({ preventDefault() {} });
  assert.equal(elements.get('#message').textContent, 'Save failed');
  assert.equal(form().children[1].children[0].value, 'Line one\nLine two');
  assert.equal(elements.get('#series-score').textContent, 'Blue 0 – Red 1');
  fail = false;
  await form().listeners.submit({ preventDefault() {} });
  const patch = requests.filter(({ options }) => options?.method === 'PATCH').at(-1);
  assert.equal(patch.url, '/series/id/games/1');
  assert.deepEqual(JSON.parse(patch.options.body), { winner: 'Blue', notes: 'Line one\nLine two' });
  assert.equal(elements.get('#series-score').textContent, 'Blue 1 – Red 1');
  assert.equal(elements.get('#message').textContent, '');
  const cleared = form().children[0].children[0];
  cleared.value = ''; cleared.listeners.change();
  await form().listeners.submit({ preventDefault() {} });
  assert.equal(JSON.parse(requests.filter(({ options }) => options?.method === 'PATCH').at(-1).options.body).winner, null);
  assert.equal(elements.get('#series-score').textContent, 'Blue 0 – Red 1');
});

test('shared results show saved notes and legacy games without editing controls', async () => {
  const draft = { ...sharedSeries, games: [
    { number: 1, picks: [], bans: [], winner: 'Blue', notes: '<b>Plan</b>\nNext' },
    { number: 2, picks: [], bans: [] },
  ] };
  const { elements, requests } = browser('/view/token', (url) => ({ data: url === '/champions' ? [] : draft }));
  await settle();
  const cards = elements.get('#game-results').children;
  assert.equal(elements.get('#series-score').textContent, 'Blue 1 – Red 0');
  assert.equal(cards[0].children[1].textContent, 'Winner: Blue');
  assert.equal(cards[0].children[2].textContent, 'Notes: <b>Plan</b>\nNext');
  assert.equal(cards[1].children[1].textContent, 'Winner: Not recorded');
  assert.equal(cards[1].children[2].textContent, 'Notes: None');
  assert.equal(cards[0].children.length, 3);
  assert.equal(requests.filter(({ options }) => options?.method === 'PATCH').length, 0);
});
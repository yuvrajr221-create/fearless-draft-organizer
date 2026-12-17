const CHAMPIONS = `Aatrox|Ahri|Akali|Akshan|Alistar|Ambessa|Amumu|Anivia|Annie|Aphelios|Ashe|Aurelion Sol|Aurora|Azir|Bard|Bel'Veth|Blitzcrank|Brand|Braum|Briar|Caitlyn|Camille|Cassiopeia|Cho'Gath|Corki|Darius|Diana|Dr. Mundo|Draven|Ekko|Elise|Evelynn|Ezreal|Fiddlesticks|Fiora|Fizz|Galio|Gangplank|Garen|Gnar|Gragas|Graves|Gwen|Hecarim|Heimerdinger|Hwei|Illaoi|Irelia|Ivern|Janna|Jarvan IV|Jax|Jayce|Jhin|Jinx|K'Sante|Kai'Sa|Kalista|Karma|Karthus|Kassadin|Katarina|Kayle|Kayn|Kennen|Kha'Zix|Kindred|Kled|Kog'Maw|LeBlanc|Lee Sin|Leona|Lillia|Lissandra|Lucian|Lulu|Lux|Malphite|Malzahar|Maokai|Master Yi|Mel|Milio|Miss Fortune|Mordekaiser|Morgana|Naafiri|Nami|Nasus|Nautilus|Neeko|Nidalee|Nilah|Nocturne|Nunu & Willump|Olaf|Orianna|Ornn|Pantheon|Poppy|Pyke|Qiyana|Quinn|Rakan|Rammus|Rek'Sai|Rell|Renata Glasc|Renekton|Rengar|Riven|Rumble|Ryze|Samira|Sejuani|Senna|Seraphine|Sett|Shaco|Shen|Shyvana|Singed|Sion|Sivir|Skarner|Smolder|Sona|Soraka|Swain|Sylas|Syndra|Tahm Kench|Taliyah|Talon|Taric|Teemo|Thresh|Tristana|Trundle|Tryndamere|Twisted Fate|Twitch|Udyr|Urgot|Varus|Vayne|Veigar|Vel'Koz|Vex|Vi|Viego|Viktor|Vladimir|Volibear|Warwick|Wukong|Xayah|Xerath|Xin Zhao|Yasuo|Yone|Yorick|Yunara|Yuumi|Zac|Zed|Zeri|Ziggs|Zilean|Zoe|Zyra`.split('|');

function championStatus(series, name) {
  const key = name.trim().toLowerCase();
  const games = series.games;
  if (games.slice(0, -1).some((game) => game.picks.some((pick) => pick.champion.trim().toLowerCase() === key))) return 'locked';
  const current = games[games.length - 1];
  if (current && [...current.picks, ...current.bans].some((action) => action.champion.trim().toLowerCase() === key)) return 'used';
  return 'available';
}

const ROLES = ['Top', 'Jungle', 'Mid', 'Bot', 'Support'];
const lowOptions = (options) => options.length <= 2;

function seriesSummary(series) {
  const teams = series.teams.map((team) => ({
    name: team,
    locked: series.games.slice(0, -1).flatMap((game) => game.picks.filter((pick) => pick.team === team).map((pick) => pick.champion.trim())),
    available: Object.fromEntries(ROLES.map((role) => [role, ((series.pools || {})[team]?.[role] || []).filter((name) => championStatus(series, name) === 'available')])),
  }));
  return { teams };
}

if (typeof module !== 'undefined') module.exports = { championStatus, seriesSummary, lowOptions };

if (typeof document !== 'undefined') {
  const $ = (selector) => document.querySelector(selector);
  let series = null;
  let selected = null;
  let busy = false;
  let champions = CHAMPIONS.map((name) => ({ name, icon: null }));
  let poolTeam = 0;
  let poolRole = 'Top';
  let pickerTarget = null;
  let pickerSlot = null;
  const mobile = window.matchMedia('(max-width: 700px)');
  const viewMatch = window.location.pathname.match(/^\/view\/([^/]+)\/?$/);
  const readOnly = Boolean(viewMatch);

  if (readOnly) {
    $('#setup').hidden = true;
    $('#welcome').hidden = true;
    $('#share').hidden = true;
    $('#next-game').hidden = true;
    $('#view-label').hidden = false;
    $('#draft-instructions').hidden = true;
  }

  async function request(url, options) {
    const response = await fetch(url, options);
    const data = await response.json();
    if (!response.ok) {
      const error = new Error(data.error || 'Something went wrong.');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  async function post(url, body = {}) {
    return request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  function showError(error) { $('#message').textContent = $('#picker-message').textContent = error ? error.message : ''; }

  function closePicker() {
    if (!$('#picker').open) return;
    $('#picker').close();
    selected = null;
    render();
    if (pickerSlot && !pickerSlot.disabled) pickerSlot.focus();
    pickerTarget = null;
    pickerSlot = null;
  }

  function renderBoard() {
    const game = series.games[series.games.length - 1];
    $('#game-label').textContent = game ? `GAME ${game.number} / ${series.bestOf}` : 'NO GAME STARTED';
    $('#next-game').disabled = readOnly || busy || series.games.length >= series.bestOf;
    const board = $('#board');
    board.replaceChildren();
    series.teams.forEach((team, sideIndex) => {
      const side = document.createElement('div');
      side.className = `side${sideIndex ? ' red' : ''}`;
      const header = document.createElement('div');
      header.className = 'side-header';
      const name = document.createElement('span');
      name.className = 'side-name';
      name.textContent = team;
      const tag = document.createElement('span');
      tag.className = 'side-tag';
      tag.textContent = sideIndex ? 'RED SIDE' : 'BLUE SIDE';
      header.append(name, tag);
      side.append(header);
      ['bans', 'picks'].forEach((type) => {
        const label = document.createElement('div');
        label.className = 'slot-label';
        label.textContent = type.toUpperCase();
        const slots = document.createElement('div');
        slots.className = 'slots';
        const actions = game ? game[type].filter((action) => action.team === team) : [];
        for (let index = 0; index < 5; index++) {
          const button = document.createElement('button');
          const action = actions[index];
          button.type = 'button';
          button.className = 'slot';
          if (action) button.classList.add('filled');
          if (!action && selected && selected.team === team && selected.type === type && selected.index === index) button.classList.add('selected');
          button.textContent = action ? action.champion : `+ ${type === 'picks' ? 'PICK' : 'BAN'} ${index + 1}`;
          button.setAttribute('aria-label', `${team} ${type === 'picks' ? 'pick' : 'ban'} ${index + 1}: ${action ? action.champion : 'empty'}`);
          button.disabled = readOnly || !game || Boolean(action) || index !== actions.length || busy;
          if (pickerTarget && pickerTarget.team === team && pickerTarget.type === type && pickerTarget.index === index) pickerSlot = button;
          button.addEventListener('click', () => {
            if (button.disabled) return;
            selected = { team, type, index };
            showError(null);
            if (mobile.matches) {
              pickerTarget = selected;
              $('#picker-search').value = '';
              render();
              $('#picker').showModal();
              $('#picker-search').focus();
            } else render();
          });
          slots.append(button);
        }
        side.append(label, slots);
      });
      board.append(side);
    });
  }

  function renderChampions(gridSelector = '#champions', searchSelector = '#search', emptySelector = '#empty') {
    const grid = $(gridSelector);
    const query = $(searchSelector).value.trim().toLowerCase();
    const matches = champions.filter((champion) => champion.name.toLowerCase().includes(query));
    if (gridSelector === '#picker-champions') {
      const order = { available: 0, used: 1, locked: 2 };
      matches.sort((a, b) => order[championStatus(series, a.name)] - order[championStatus(series, b.name)]);
    }
    grid.replaceChildren();
    $('#champion-count').textContent = `${champions.length} CHAMPIONS`;
    $(emptySelector).hidden = matches.length > 0;
    matches.forEach(({ name, icon }) => {
      const status = championStatus(series, name);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `champion ${status}`;
      button.disabled = readOnly || status !== 'available' || !selected || busy;
      if (icon) {
        const image = document.createElement('img');
        image.src = icon;
        image.alt = '';
        image.loading = 'lazy';
        image.addEventListener('error', () => image.remove());
        button.append(image);
      }
      const title = document.createElement('span');
      title.textContent = name;
      button.append(title);
      if (status !== 'available') {
        const label = document.createElement('small');
        label.textContent = status === 'locked' ? '🔒 Fearless' : 'In draft';
        button.append(label);
      }
      button.addEventListener('click', () => selectChampion(name));
      grid.append(button);
    });
  }

  function renderSummary() {
    const summary = seriesSummary(series);
    const container = $('#summary');
    container.replaceChildren();
    summary.teams.forEach((team, index) => {
      const card = document.createElement('article');
      card.className = `summary-team${index ? ' red' : ''}`;
      const title = document.createElement('h3');
      title.textContent = team.name;
      const locked = document.createElement('p');
      locked.textContent = `Locked picks: ${team.locked.length ? team.locked.join(', ') : 'None'}`;
      card.append(title, locked);
      ROLES.forEach((role) => {
        const options = team.available[role];
        const row = document.createElement('div');
        row.className = 'summary-role';
        const heading = document.createElement('strong');
        heading.textContent = `${role} · ${options.length} available`;
        row.append(heading);
        if (lowOptions(options)) {
          const warning = document.createElement('span');
          warning.className = 'role-warning';
          warning.textContent = '⚠ Low pool: 2 or fewer remain';
          row.append(warning);
        }
        const names = document.createElement('p');
        names.textContent = options.length ? options.join(', ') : 'None';
        row.append(names);
        card.append(row);
      });
      container.append(card);
    });
  }

  function renderPoolEditor() {
    const editor = $('#pool-editor');
    editor.hidden = readOnly;
    if (readOnly) return;
    const teamSelect = $('#pool-team');
    const roleSelect = $('#pool-role');
    teamSelect.replaceChildren();
    roleSelect.replaceChildren();
    series.teams.forEach((team, index) => {
      const option = document.createElement('option');
      option.value = String(index); option.textContent = team;
      teamSelect.append(option);
    });
    ROLES.forEach((role) => {
      const option = document.createElement('option');
      option.value = role; option.textContent = role;
      roleSelect.append(option);
    });
    teamSelect.value = String(poolTeam);
    roleSelect.value = poolRole;
    teamSelect.disabled = busy;
    roleSelect.disabled = busy;
    const team = series.teams[poolTeam];
    const role = poolRole;
    const pool = (series.pools || {})[team]?.[role] || [];
    const list = $('#pool-options');
    list.replaceChildren();
    champions.forEach(({ name }) => {
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = pool.some((entry) => entry.toLowerCase() === name.toLowerCase());
      checkbox.disabled = busy;
      checkbox.addEventListener('change', async () => {
        if (readOnly || busy) return;
        const updated = pool.filter((entry) => entry.toLowerCase() !== name.toLowerCase());
        if (checkbox.checked) updated.push(name);
        busy = true;
        render();
        try {
          series = await request(`/series/${series.id}/pools`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ team, role, champions: updated }) });
          showError(null);
        } catch (error) { showError(error); }
        finally { busy = false; render(); }
      });
      const text = document.createElement('span');
      text.textContent = name;
      label.append(checkbox, text);
      list.append(label);
    });
  }

  $('#pool-team').addEventListener('change', (event) => { poolTeam = Number(event.target.value); renderPoolEditor(); });
  $('#pool-role').addEventListener('change', (event) => { poolRole = event.target.value; renderPoolEditor(); });

  function render() { renderBoard(); renderChampions(); if (pickerTarget) renderChampions('#picker-champions', '#picker-search', '#picker-empty'); renderSummary(); renderPoolEditor(); }

  function showEditableSeries() {
    $('#share-link').value = `${window.location.origin}/view/${encodeURIComponent(series.shareToken)}`;
    $('#draft').hidden = false;
    $('#welcome').hidden = true;
  }

  function saveEditingId(id) {
    try {
      if (id) window.localStorage.setItem('editingSeriesId', id);
      else window.localStorage.removeItem('editingSeriesId');
    } catch (error) { /* Storage may be unavailable. */ }
  }

  async function selectChampion(champion) {
    if (readOnly || !selected || busy || championStatus(series, champion) !== 'available') return;
    busy = true;
    render();
    try {
      const game = series.games[series.games.length - 1];
      await post(`/series/${series.id}/games/${game.number}/${selected.type}`, { team: selected.team, champion });
      series = await request(`/series/${series.id}`);
      selected = null;
      showError(null);
      if ($('#picker').open) closePicker();
    } catch (error) { showError(error); }
    finally { busy = false; render(); }
  }

  $('#series-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (readOnly || busy) return;
    const form = new FormData(event.currentTarget);
    busy = true;
    try {
      const created = await post('/series', { teams: [form.get('blue'), form.get('red')], bestOf: Number(form.get('bestOf')) });
      await post(`/series/${created.id}/games`);
      series = await request(`/series/${created.id}`);
      selected = null;
      saveEditingId(series.id);
      showEditableSeries();
      showError(null);
    } catch (error) { showError(error); }
    finally { busy = false; if (series) render(); }
  });

  $('#load-demo').addEventListener('click', async () => {
    if (readOnly || busy) return;
    if (series && !window.confirm('Load a new demo series? Your current series remains saved.')) return;
    busy = true;
    try {
      series = await post('/demo');
      selected = null;
      saveEditingId(series.id);
      showEditableSeries();
      showError(null);
    } catch (error) { showError(error); }
    finally { busy = false; if (series) render(); }
  });

  $('#next-game').addEventListener('click', async () => {
    if (readOnly || busy || !series || series.games.length >= series.bestOf) return;
    if (!window.confirm('Start the next game? The current game can no longer be changed.')) return;
    busy = true;
    render();
    try {
      await post(`/series/${series.id}/games`);
      series = await request(`/series/${series.id}`);
      selected = null;
      showError(null);
    } catch (error) { showError(error); }
    finally { busy = false; render(); }
  });
  $('#search').addEventListener('input', () => { if (series) renderChampions(); });
  $('#picker-search').addEventListener('input', () => { if (series) renderChampions('#picker-champions', '#picker-search', '#picker-empty'); });
  $('#picker-close').addEventListener('click', closePicker);
  $('#picker').addEventListener('cancel', (event) => { event.preventDefault(); closePicker(); });
  $('#picker').addEventListener('click', (event) => {
    const rect = $('#picker').getBoundingClientRect();
    if (event.target === $('#picker') && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) closePicker();
  });
  mobile.addEventListener('change', () => { if (!mobile.matches) closePicker(); });
  $('#share-link').addEventListener('click', (event) => event.currentTarget.select());
  if (readOnly) {
    request(`/shared/${viewMatch[1]}`).then((data) => {
      series = data;
      $('#draft').hidden = false;
      render();
    }).catch(showError);
  } else {
    let editingId;
    try { editingId = window.localStorage.getItem('editingSeriesId'); } catch (error) { /* Storage may be unavailable. */ }
    if (editingId) {
      busy = true;
      request(`/series/${encodeURIComponent(editingId)}`).then((data) => {
        series = data;
        showEditableSeries();
        showError(null);
      }).catch((error) => {
        if (error.status === 404) saveEditingId(null);
        showError(error);
      }).finally(() => { busy = false; if (series) render(); });
    }
  }
  request('/champions').then((data) => {
    champions = data;
    if (series) render();
  }).catch((error) => { if (!readOnly) showError(error); });
}
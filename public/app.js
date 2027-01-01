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
  const remainingGames = Math.max(0, series.bestOf - series.games.length);
  const teams = series.teams.map((team) => ({
    name: team,
    locked: series.games.slice(0, -1).flatMap((game) => game.picks.filter((pick) => pick.team === team).map((pick) => pick.champion.trim())),
    available: Object.fromEntries(ROLES.map((role) => [role, ((series.pools || {})[team]?.[role] || []).filter((name) => championStatus(series, name) === 'available')])),
    configured: Object.fromEntries(ROLES.map((role) => [role, Boolean((series.pools || {})[team]?.[role]?.length)])),
  }));
  return { teams, remainingGames };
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
  let draftConfig = null;
  let configFailed = false;
  let timerKey = null;
  let deadline = null;
  let resultDrafts = new Map();
  let resultSeries = null;
  const mobile = window.matchMedia('(max-width: 700px)');
  const viewMatch = window.location.pathname.match(/^\/view\/([^/]+)\/?$/);
  const readOnly = Boolean(viewMatch);

  if (readOnly) {
    $('#setup').hidden = true;
    $('#welcome').hidden = true;
    $('#share').hidden = true;
    $('#next-game').hidden = true;
    $('#undo').hidden = true;
    $('#redo').hidden = true;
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

  function activeTurn() {
    const game = series?.games[series.games.length - 1];
    return game && draftConfig ? draftConfig.order[game.picks.length + game.bans.length] : null;
  }

  function isActiveSelection(selection) {
    const turn = activeTurn();
    return Boolean(turn && selection && series.teams[turn.side] === selection.team && turn.type === selection.type && turn.slot === selection.index + 1);
  }

  function renderTimer() {
    const timer = $('#turn-timer');
    if (!activeTurn() || !$('#timer-enabled').checked || deadline === null) {
      timer.textContent = '';
      return;
    }
    const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    timer.textContent = remaining ? `${remaining}s` : 'Expired';
    timer.classList.toggle('expired', remaining === 0);
  }

  function updateTurn() {
    const game = series.games[series.games.length - 1];
    const turn = activeTurn();
    const key = turn ? `${series.id}:${game.number}:${game.picks.length + game.bans.length}` : null;
    if (key !== timerKey) {
      timerKey = key;
      deadline = key && $('#timer-enabled').checked ? Date.now() + draftConfig.timerSeconds * 1000 : null;
    }
    if (selected && !isActiveSelection(selected)) selected = null;
    $('#turn-label').textContent = !draftConfig ? (configFailed ? 'Draft configuration unavailable' : 'Loading draft configuration…') : turn ? `${series.teams[turn.side]} · ${turn.type === 'picks' ? 'Pick' : 'Ban'} ${turn.slot}` : game ? 'Draft complete' : 'No active game';
    renderTimer();
  }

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
    $('#undo').disabled = readOnly || busy || !game || game.picks.length + game.bans.length === 0;
    $('#redo').disabled = readOnly || busy || !game || !game.redo?.length;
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
          const active = !action && isActiveSelection({ team, type, index });
          if (active) button.classList.add('active');
          if (!action && selected && selected.team === team && selected.type === type && selected.index === index) button.classList.add('selected');
          button.textContent = action ? action.champion : `+ ${type === 'picks' ? 'PICK' : 'BAN'} ${index + 1}`;
          button.setAttribute('aria-label', `${team} ${type === 'picks' ? 'pick' : 'ban'} ${index + 1}: ${action ? action.champion : active ? 'active' : 'empty'}`);
          button.disabled = readOnly || !active || index !== actions.length || busy;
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
      button.disabled = readOnly || status !== 'available' || !isActiveSelection(selected) || busy;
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

  let summarySeries = null;
  function renderSummary() {
    const summary = seriesSummary(series);
    const container = $('#summary');
    const expanded = summarySeries === series.id ? Array.from(container.children, (card) => card.children[1]?.open || false) : [];
    summarySeries = series.id;
    container.replaceChildren();
    summary.teams.forEach((team, index) => {
      const card = document.createElement('article');
      card.className = `summary-team${index ? ' red' : ''}`;
      const title = document.createElement('h3');
      title.textContent = team.name;
      const locked = document.createElement('p');
      locked.textContent = `Locked picks: ${team.locked.length ? team.locked.join(', ') : 'None'}`;
      const details = document.createElement('details');
      details.open = expanded[index] || false;
      const toggle = document.createElement('summary');
      toggle.textContent = 'Role pools';
      details.append(toggle, locked);
      card.append(title, details);
      ROLES.forEach((role) => {
        const options = team.available[role];
        const row = document.createElement('div');
        row.className = 'summary-role';
        const heading = document.createElement('strong');
        heading.textContent = `${role} · ${options.length} available`;
        row.append(heading);
        const games = options.length;
        const runsOut = team.configured[role] && games < summary.remainingGames;
        if (lowOptions(options) || runsOut) {
          const warning = document.createElement('span');
          warning.className = 'role-warning';
          warning.textContent = runsOut ? '⚠ Pool may run out' : '⚠ Low pool';
          row.append(warning);
        }
        if (team.configured[role]) {
          const estimate = document.createElement('span');
          estimate.className = 'pool-estimate';
          estimate.textContent = `Pool lasts about ${games} more game${games === 1 ? '' : 's'} (${summary.remainingGames} unstarted games in series)`;
          row.append(estimate);
        }
        const names = document.createElement('span');
        names.className = 'pool-names';
        names.textContent = options.length ? options.join(', ') : 'None';
        row.append(names);
        details.append(row);
      });
      container.append(card);
    });
  }

  function renderResults() {
    if (resultSeries !== series.id) {
      resultSeries = series.id;
      resultDrafts = new Map();
    }
    const scores = series.teams.map((team) => series.games.filter((game) => game.winner === team).length);
    $('#series-score').textContent = series.teams.map((team, index) => `${team} ${scores[index]}`).join(' – ');
    const container = $('#game-results');
    container.replaceChildren();
    if (!series.games.length) {
      container.textContent = 'No games started.';
      return;
    }
    series.games.forEach((game) => {
      const card = document.createElement('article');
      card.className = 'game-result';
      const title = document.createElement('h3');
      title.textContent = `Game ${game.number}`;
      card.append(title);
      if (readOnly) {
        const winner = document.createElement('p');
        winner.textContent = `Winner: ${game.winner || 'Not recorded'}`;
        const notes = document.createElement('p');
        notes.className = 'result-notes';
        notes.textContent = `Notes: ${game.notes || 'None'}`;
        card.append(winner, notes);
      } else {
        const draft = resultDrafts.get(game.number) || { winner: game.winner || '', notes: game.notes || '' };
        resultDrafts.set(game.number, draft);
        const form = document.createElement('form');
        form.className = 'result-form';
        const winnerLabel = document.createElement('label');
        winnerLabel.textContent = 'Winner';
        const winner = document.createElement('select');
        const choices = [{ value: '', label: 'Not recorded' }, ...series.teams.map((team) => ({ value: team, label: team }))];
        choices.forEach((choice) => {
          const option = document.createElement('option');
          option.value = choice.value;
          option.textContent = choice.label;
          winner.append(option);
        });
        winner.value = draft.winner;
        winner.disabled = busy;
        winner.addEventListener('change', () => { draft.winner = winner.value; });
        winnerLabel.append(winner);
        const notesLabel = document.createElement('label');
        notesLabel.textContent = 'Notes';
        const notes = document.createElement('textarea');
        notes.value = draft.notes;
        notes.rows = 3;
        notes.disabled = busy;
        notes.addEventListener('input', () => { draft.notes = notes.value; });
        notesLabel.append(notes);
        const save = document.createElement('button');
        save.type = 'submit';
        save.className = 'secondary';
        save.textContent = 'Save result';
        save.disabled = busy;
        form.append(winnerLabel, notesLabel, save);
        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          if (readOnly || busy) return;
          busy = true;
          render();
          try {
            series = await request(`/series/${encodeURIComponent(series.id)}/games/${game.number}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ winner: draft.winner || null, notes: draft.notes }) });
            resultDrafts.delete(game.number);
            showError(null);
          } catch (error) { showError(error); }
          finally { busy = false; render(); }
        });
        card.append(form);
      }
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

  function render() { updateTurn(); renderBoard(); renderChampions(); if (pickerTarget) renderChampions('#picker-champions', '#picker-search', '#picker-empty'); renderResults(); renderSummary(); renderPoolEditor(); }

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
    if (readOnly || !isActiveSelection(selected) || busy || championStatus(series, champion) !== 'available') return;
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
    if (series) render();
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
    if (series) render();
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
    if (!window.confirm('Start the next game? The current draft can no longer be changed.')) return;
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
  async function changeHistory(operation) {
    const game = series?.games[series.games.length - 1];
    if (readOnly || busy || !game || (operation === 'undo' ? game.picks.length + game.bans.length === 0 : !game.redo?.length)) return;
    busy = true;
    render();
    try {
      series = await post(`/series/${series.id}/games/${game.number}/${operation}`);
      selected = null;
      if ($('#picker').open) closePicker();
      showError(null);
    } catch (error) { showError(error); }
    finally { busy = false; render(); }
  }
  $('#undo').addEventListener('click', () => changeHistory('undo'));
  $('#redo').addEventListener('click', () => changeHistory('redo'));
  $('#search').addEventListener('input', () => { if (series) renderChampions(); });
  $('#timer-enabled').addEventListener('change', () => {
    deadline = $('#timer-enabled').checked && activeTurn() ? Date.now() + draftConfig.timerSeconds * 1000 : null;
    renderTimer();
  });
  window.setInterval(renderTimer, 250);
  $('#picker-search').addEventListener('input', () => { if (series) renderChampions('#picker-champions', '#picker-search', '#picker-empty'); });
  $('#picker-close').addEventListener('click', closePicker);
  $('#picker').addEventListener('cancel', (event) => { event.preventDefault(); closePicker(); });
  $('#picker').addEventListener('click', (event) => {
    const rect = $('#picker').getBoundingClientRect();
    if (event.target === $('#picker') && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) closePicker();
  });
  mobile.addEventListener('change', () => { if (!mobile.matches) closePicker(); });
  let toastTimer;
  function toast(message) {
    const element = $('#toast');
    element.textContent = message;
    element.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { element.hidden = true; }, 3000);
  }

  $('#copy-share').addEventListener('click', async () => {
    if (!series || readOnly) return;
    try {
      await navigator.clipboard.writeText($('#share-link').value);
      toast('Share link copied');
    } catch (error) {
      toast('Could not copy share link. Select the link to copy it.');
    }
  });

  $('#export-draft').addEventListener('click', () => {
    if (!series) return;
    try {
      const game = series.games[series.games.length - 1];
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 620;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#10131c';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(game ? `Draft board · Game ${game.number} / ${series.bestOf}` : 'Draft board · No game started', 40, 55, 1120);
      series.teams.forEach((team, side) => {
        const x = 40 + side * 570;
        ctx.fillStyle = side ? '#ed6a72' : '#6caeff';
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText(`${team} · ${side ? 'RED' : 'BLUE'} SIDE`, x, 110, 530);
        ['bans', 'picks'].forEach((type, row) => {
          const top = 150 + row * 220;
          ctx.fillStyle = '#aab4c7';
          ctx.font = 'bold 18px sans-serif';
          ctx.fillText(type.toUpperCase(), x, top);
          const actions = game ? game[type].filter((action) => action.team === team) : [];
          for (let index = 0; index < 5; index++) {
            const y = top + 18 + index * 36;
            ctx.fillStyle = '#202737';
            ctx.fillRect(x, y, 530, 30);
            ctx.fillStyle = actions[index] ? '#ffffff' : '#aab4c7';
            ctx.font = '18px sans-serif';
            ctx.fillText(`${index + 1}. ${actions[index]?.champion || 'Empty'}`, x + 10, y + 21, 510);
          }
        });
      });
      const link = document.createElement('a');
      link.download = `draft-game-${game?.number || 'none'}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (error) {
      toast('Could not export draft image.');
    }
  });
  $('#share-link').addEventListener('click', (event) => event.currentTarget.select());
  request('/draft-config').then((data) => {
    if (!Array.isArray(data.order) || !data.order.length || !data.order.every((turn) => ['bans', 'picks'].includes(turn.type) && [0, 1].includes(turn.side) && Number.isInteger(turn.slot) && turn.slot >= 1 && turn.slot <= 5) || !Number.isFinite(data.timerSeconds) || data.timerSeconds <= 0) throw new Error('Invalid draft configuration.');
    draftConfig = data;
    if (series) render();
  }).catch((error) => { configFailed = true; if (series) render(); showError(error); });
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
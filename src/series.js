const { randomUUID } = require('node:crypto');
const { order } = require('./draft-config');
const roles = ['Top', 'Jungle', 'Mid', 'Bot', 'Support'];

class Series {
  constructor(teams, bestOf) {
    if (!Array.isArray(teams) || teams.length !== 2 ||
        teams.some((team) => typeof team !== 'string' || !team.trim()) ||
        teams[0].trim().toLowerCase() === teams[1].trim().toLowerCase()) {
      throw new Error('teams must contain two distinct non-empty names');
    }
    if (!Number.isSafeInteger(bestOf) || bestOf < 1 || bestOf % 2 === 0) {
      throw new Error('bestOf must be a positive odd integer');
    }
    this.id = randomUUID();
    this.shareToken = randomUUID();
    this.teams = teams.map((team) => team.trim());
    this.bestOf = bestOf;
    this.games = [];
    this.pools = Series.emptyPools(this.teams);
  }

  static emptyPools(teams) {
    return Object.fromEntries(teams.map((team) => [team, Object.fromEntries(roles.map((role) => [role, []]))]));
  }

  setPool(team, role, champions) {
    if (!this.teams.includes(team)) throw new Error('team must be a team in the series');
    if (!roles.includes(role)) throw new Error('invalid role');
    if (!Array.isArray(champions) || champions.some((champion) => typeof champion !== 'string' || !champion.trim())) {
      throw new Error('champions must be an array of non-empty strings');
    }
    const names = champions.map((champion) => champion.trim());
    if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
      throw new Error('champions must be distinct');
    }
    this.pools[team][role] = names;
  }

  addGame() {
    if (this.games.length >= this.bestOf) throw new Error('series already has the maximum number of games');
    const game = { number: this.games.length + 1, picks: [], bans: [], winner: null, notes: '' };
    this.games.push(game);
    return game;
  }

  updateGame(gameNumber, changes) {
    const game = this.games[gameNumber - 1];
    if (!game || game.number !== gameNumber) throw new Error('game not found');
    if (!changes || typeof changes !== 'object' || Array.isArray(changes) ||
        !Object.keys(changes).length || Object.keys(changes).some((key) => !['winner', 'notes'].includes(key))) {
      throw new Error('provide winner or notes');
    }
    if ('winner' in changes && changes.winner !== null && !this.teams.includes(changes.winner)) {
      throw new Error('winner must be a team in the series or null');
    }
    if ('notes' in changes && typeof changes.notes !== 'string') throw new Error('notes must be a string');
    Object.assign(game, changes);
  }

  addAction(gameNumber, type, team, champion) {
    const game = this.games[gameNumber - 1];
    if (!game || game.number !== gameNumber) throw new Error('game not found');
    if (gameNumber !== this.games.length) throw new Error('only the current game can be changed');
    if (!this.teams.includes(team)) throw new Error('team must be a team in the series');
    const turn = order[game.picks.length + game.bans.length];
    if (!turn) throw new Error('draft is complete');
    if (turn.type !== type || this.teams[turn.side] !== team) throw new Error('action is out of draft order');
    if (typeof champion !== 'string' || !champion.trim()) throw new Error('champion must be a non-empty string');
    champion = champion.trim();
    const key = champion.toLowerCase();
    if (type === 'picks' && this.games.slice(0, -1).some((previous) =>
      previous.picks.some((pick) => pick.champion.toLowerCase() === key))) {
      throw new Error('champion was picked in an earlier game');
    }
    if ([...game.picks, ...game.bans].some((action) => action.champion.toLowerCase() === key)) {
      throw new Error('champion is already picked or banned in this game');
    }
    const action = { team, champion };
    game[type].push(action);
    game.redo = [];
    return action;
  }

  changeHistory(gameNumber, operation) {
    const game = this.games[gameNumber - 1];
    if (!game || game.number !== gameNumber) throw new Error('game not found');
    if (gameNumber !== this.games.length) throw new Error('only the current game can be changed');
    const count = game.picks.length + game.bans.length;
    if (operation === 'undo') {
      if (!count) throw new Error('nothing to undo');
      const turn = order[count - 1];
      if (!turn || game[turn.type].at(-1)?.team !== this.teams[turn.side]) {
        throw new Error('draft history does not match the configured order');
      }
      const { type } = turn;
      const action = game[type].pop();
      (game.redo ||= []).push({ type, ...action });
    } else {
      if (!game.redo?.length) throw new Error('nothing to redo');
      const redo = game.redo.slice();
      const { type, team, champion } = redo.pop();
      this.addAction(gameNumber, type, team, champion);
      game.redo = redo;
    }
  }
}

module.exports = Series;
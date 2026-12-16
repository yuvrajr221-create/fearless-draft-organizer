const { randomUUID } = require('node:crypto');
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
    const game = { number: this.games.length + 1, picks: [], bans: [] };
    this.games.push(game);
    return game;
  }

  addAction(gameNumber, type, team, champion) {
    const game = this.games[gameNumber - 1];
    if (!game || game.number !== gameNumber) throw new Error('game not found');
    if (gameNumber !== this.games.length) throw new Error('only the current game can be changed');
    if (!this.teams.includes(team)) throw new Error('team must be a team in the series');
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
    return action;
  }
}

module.exports = Series;
const order = [
  ['bans', 0, 1], ['bans', 1, 1], ['bans', 0, 2], ['bans', 1, 2], ['bans', 0, 3], ['bans', 1, 3],
  ['picks', 0, 1], ['picks', 1, 1], ['picks', 1, 2], ['picks', 0, 2], ['picks', 0, 3], ['picks', 1, 3],
  ['bans', 1, 4], ['bans', 0, 4], ['bans', 1, 5], ['bans', 0, 5],
  ['picks', 1, 4], ['picks', 0, 4], ['picks', 0, 5], ['picks', 1, 5],
].map(([type, side, slot]) => ({ type, side, slot }));

module.exports = { order, timerSeconds: 30 };
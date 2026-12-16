const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const Series = require('./series');

function restore(data) {
  const draft = Object.assign(Object.create(Series.prototype), data);
  if (!draft.pools) draft.pools = Series.emptyPools(draft.teams);
  return draft;
}

class SeriesStore {
  constructor(file) {
    this.file = file;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      data = [];
    }
    if (!Array.isArray(data)) throw new Error('Invalid series storage');
    this.series = new Map(data.map((draft) => [draft.id, restore(draft)]));
  }

  get(id) {
    const draft = this.series.get(id);
    return draft && restore(structuredClone(draft));
  }

  getShared(token) {
    const draft = [...this.series.values()].find((item) => item.shareToken === token);
    if (!draft) return undefined;
    const { id, shareToken, ...shared } = draft;
    return shared;
  }

  save(draft) {
    const next = new Map(this.series);
    next.set(draft.id, draft);
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify([...next.values()], null, 2));
      fs.renameSync(temporary, this.file);
    } catch (error) {
      try { fs.unlinkSync(temporary); } catch {}
      throw error;
    }
    this.series = next;
  }
}

module.exports = SeriesStore;
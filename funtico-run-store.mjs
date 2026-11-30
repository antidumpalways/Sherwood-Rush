// Keeps each player's unfinished room run so that it survives reloads and server restarts.
// One JSON file per player. Without a folder, records live in memory only.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function createRunStore(folder, log = () => {}) {
  const records = new Map();
  if (folder) mkdirSync(folder, { recursive: true });
  const fileFor = playerId => join(folder, `${createHash('sha256').update(String(playerId)).digest('hex')}.json`);

  function read(playerId) {
    if (!folder) return {};
    let text;
    try {
      text = readFileSync(fileFor(playerId), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw error;
    }
    try {
      return JSON.parse(text);
    } catch (error) {
      // A damaged file is set aside so the player is not stuck, and can be inspected later.
      renameSync(fileFor(playerId), `${fileFor(playerId)}.${Date.now()}.damaged`);
      log('read saved run', error);
      return {};
    }
  }

  return {
    get(playerId) {
      const key = String(playerId);
      if (!records.has(key)) records.set(key, read(playerId));
      return records.get(key);
    },
    // Writes the changes first and applies them only if that worked.
    update(playerId, changes) {
      const record = this.get(playerId);
      const next = { ...record, ...changes };
      for (const [name, value] of Object.entries(next)) {
        if (value === undefined) delete next[name];
      }
      if (folder) {
        const file = fileFor(playerId);
        writeFileSync(`${file}.tmp`, JSON.stringify(next));
        renameSync(`${file}.tmp`, file);
      }
      records.set(String(playerId), next);
      return next;
    }
  };
}

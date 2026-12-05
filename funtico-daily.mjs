// The daily challenge: one ranked run per player per day, a leaderboard and a streak.
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { createRunStore } from './funtico-run-store.mjs';

const boardSize = 10;
const dayOf = time => new Date(time).toISOString().slice(0, 10);
const dayBefore = date => dayOf(Date.parse(`${date}T00:00:00Z`) - 24 * 60 * 60 * 1000);

export function createDailyBoard({ store, dataDir, seedSecret, sim, log, actionGame }) {
  // One file of entries per day.
  const boards = createRunStore(dataDir && join(dataDir, 'daily'), log);
  const keyFor = playerId => createHash('sha256').update(`daily:${playerId}`).digest('hex');
  // Differs from the guest seed, so the ranked field cannot be practised first.
  const seedFor = date => createHmac('sha256', seedSecret).update(`daily:${date}`).digest('hex').slice(0, 32);

  const publicName = player => {
    const name = String(player.name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24);
    return name || `Archer ${keyFor(player.playerId).slice(0, 4).toUpperCase()}`;
  };

  // Best score first. The earlier finisher leads a tie.
  const ranked = date => Object.entries(boards.get(date).entries ?? {})
    .sort(([, a], [, b]) => b.score - a.score || a.at - b.at);

  function streakOf(playerId) {
    const { streak } = store.get(playerId);
    const today = dayOf(Date.now());
    return streak && (streak.last === today || streak.last === dayBefore(today)) ? streak.count : 0;
  }

  function record(player, run) {
    const entries = boards.get(run.date).entries ?? {};
    const key = keyFor(player.playerId);
    // Only the first finished run of a day counts.
    if (!entries[key]) {
      const { score, wave, won } = run.state;
      boards.update(run.date, { entries: { ...entries, [key]: { name: publicName(player), score, wave, won, at: Date.now() } } });
    }
    const { streak } = store.get(player.playerId);
    if (!streak || run.date > streak.last) {
      const count = streak?.last === dayBefore(run.date) ? streak.count + 1 : 1;
      store.update(player.playerId, { streak: { last: run.date, count } });
    }
  }

  // Saves a daily run, and enters it on the board once it is over.
  function save(player, run) {
    const done = Boolean(run.ended) || run.state.phase === 'over';
    if (done) record(player, run);
    store.update(player.playerId, { dailyRun: { ...run, done } });
  }

  function status(player) {
    const date = dayOf(Date.now());
    const { dailyRun } = store.get(player.playerId);
    const run = dailyRun?.date === date ? dailyRun : undefined;
    const list = ranked(date);
    const mine = list.findIndex(([key]) => key === keyFor(player.playerId));
    const live = actionGame ? globalThis.ActionSim : null;
    const rule = live ? live.dailyRuleFor(date) : sim.mutatorFor(date);
    const rules = live ? live.DAILY : sim.MUTATORS;
    return {
      date,
      mutator: { id: rule, name: rules[rule].name, text: rules[rule].text },
      streak: streakOf(player.playerId),
      players: list.length,
      rank: mine < 0 ? null : mine + 1,
      entry: mine < 0 ? null : list[mine][1],
      board: list.slice(0, boardSize).map(([key, { name, score, wave, won }], index) =>
        ({ rank: index + 1, name, score, wave, won, you: key === keyFor(player.playerId) })),
      done: Boolean(run?.done),
      run: run && !run.done
        ? run.kind === 'action'
          ? { runId: run.id, roomName: 'Daily', kind: 'action', rules: globalThis.ActionSim.RULES, over: false, failed: false, state: run.state }
          : { runId: run.id, roomName: 'Daily', rules: sim.RULES, over: false, failed: false, state: sim.restore(run.state) }
        : null
    };
  }

  // Returns today's run, creating it if needed, or null when it has been played.
  function start(player) {
    const date = dayOf(Date.now());
    const { dailyRun } = store.get(player.playerId);
    if (dailyRun?.date === date) return dailyRun.done ? null : dailyRun;
    // An unfinished run from an earlier day still counts for that day.
    if (dailyRun && !dailyRun.done) save(player, { ...dailyRun, ended: true });
    const run = {
      id: randomUUID(), date, roomName: 'Daily', ended: false, failed: 0, done: false,
      ...(actionGame
        ? { kind: 'action', state: actionGame(seedFor(date), { rule: globalThis.ActionSim.dailyRuleFor(date) }) }
        : { state: sim.createGame(seedFor(date), { waveLimit: sim.MATCH_WAVES, mutator: sim.mutatorFor(date) }) })
    };
    store.update(player.playerId, { dailyRun: run });
    return run;
  }

  return { status, start, save };
}

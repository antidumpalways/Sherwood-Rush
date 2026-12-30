// Menguji server dengan SDK tiruan dan jam yang dimajukan. Jalankan: node --test server.test.mjs
import { funticoSettings } from './funtico-env.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { after, test } from 'node:test';
import { createExplorerServer } from './funtico-explorer-server.mjs';

const sim = globalThis.VolleySim;
let clock = Date.now();
Date.now = () => clock;
const wait = seconds => { clock += seconds * 1000; };
const servers = [];
const folders = [];
after(() => {
  servers.forEach(server => server.close());
  folders.forEach(folder => rmSync(folder, { recursive: true, force: true }));
});

function tempFolder() {
  const folder = mkdtempSync(joinPath(tmpdir(), 'volley-test-'));
  folders.push(folder);
  return folder;
}

// Aksi berikutnya dari pemain tiruan.
function nextAction(state, turn = state.actions.length) {
  return state.phase === 'upgrade' ? ['upgrade', state.offers[0]] : ['fire', 150 + (turn * 370) % 1500];
}

let port = 47831;
async function setup({ method = 'free', fake = {}, ...options } = {}) {
  Object.assign(fake, { joinFails: false, endFails: false, roomsFail: false, joins: 0, ends: 0, scores: [], gate: null, event: null, ...fake });
  const sdk = {
    async GetRooms() {
      if (fake.roomsFail) throw new Error('rooms');
      return [{ Guid: 'r1', Name: 'Room', Tier: 0, IsFree: method === 'free', EntryFee: 5, UserCanJoinWithVoucher: method === 'voucher' }];
    },
    async GetBalance() { return { Diamonds: fake.diamonds ?? 1_000_000 }; },
    async JoinRoom() {
      fake.joins++;
      if (fake.joinFails) throw new Error(typeof fake.joinFails === 'string' ? fake.joinFails : 'join');
      return { EventId: fake.event ?? `e${fake.joins}`, SessionOrMatchId: `s${fake.joins}` };
    },
    async EndRoomSP(_event, _session, score) {
      fake.ends++;
      if (fake.gate) await fake.gate;
      if (fake.endFails) throw new Error('end');
      fake.scores.push(score);
    },
    async GetLeaderboard() { return { UserPlace: 1, IsPending: false }; },
    // Level 1 is open and the rest are locked, as for a new player.
    async GetCampaignLevels() {
      return { IsAvailable: !fake.noCampaign, Levels: live.LEVELS.map((level, index) => ({ Id: index + 101, Name: level.name, Status: index ? 0 : 1, BestStars: 0 })) };
    },
    async StartCampaignLevel(id) { (fake.started ??= []).push(id); },
    async CompleteCampaignLevel(metrics) {
      if (fake.completeFails) throw Object.assign(new Error('complete'), { Code: fake.completeFails });
      (fake.completed ??= []).push(metrics);
      return { IsWin: metrics.won === 1, Stars: metrics.won ? 1 + metrics.goals : 0 };
    }
  };
  const origin = `http://127.0.0.1:${++port}`;
  const server = createExplorerServer(null, null, {
    publicOrigin: origin, allowPlayrEntry: true, seedSecret: 'secret', log: () => {}, realTime: false,
    async authenticate(token) { return { sdk, playerId: token }; },
    ...options
  });
  servers.push(server);
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  async function call(action, data, key) {
    const response = await fetch(`${origin}/api/explorer/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin, Connection: 'close', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: typeof data === 'string' ? data : JSON.stringify(data)
    });
    return { status: response.status, body: await response.json() };
  }
  const launch = async (player = 'p1') => (await call('launch', { token: player })).body.sessionKey;
  const fee = method === 'free' ? 0 : 5;
  const join = (key, extra) => call('join', { roomId: 'r1', method, fee, rules: sim.RULES, ...extra }, key);
  const saved = async key => (await call('run', {}, key)).body.run;
  const turn = (key, runId, index, action, rules = sim.RULES) => call('turn', { runId, index, action, rules }, key);
  // Memainkan langkah lewat server sampai batas atau sampai selesai.
  async function play(key, limit = Infinity) {
    const run = await saved(key);
    const state = run.state;
    for (let count = 0; count < limit && state.phase !== 'over'; count++) {
      const index = state.actions.length;
      const action = nextAction(state);
      assert.ok(sim.apply(state, action));
      const result = await turn(key, run.runId, index, action);
      assert.equal(result.status, 200);
      assert.equal(result.body.score, state.score);
    }
    return { runId: run.runId, state };
  }
  const act = (action, key, runId, extra) => call(action, { runId, ...extra }, key);
  const key = await launch();
  return { fake, origin, server, call, launch, join, saved, turn, play, act, key };
}

test('tembakan tertahan dan belahannya diverifikasi server', async () => {
  const t = await setup();
  const { body } = await t.join(t.key);
  const state = (await t.saved(t.key)).state;
  const send = async action => {
    const index = state.actions.length;
    assert.ok(sim.apply(state, action));
    const result = await t.turn(t.key, body.runId, index, action);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return result.body;
  };
  assert.equal((await send(['shoot', 820])).score, 0);
  // Sebelum mendarat, tembakan lain ditolak.
  assert.equal((await t.turn(t.key, body.runId, state.actions.length, ['fire', 900])).status, 400);
  assert.equal((await send(['land', 12])).score, state.score);
  // Jawaban yang hilang boleh dikirim ulang.
  assert.equal((await t.turn(t.key, body.runId, state.actions.length - 1, ['land', 12])).status, 200);
  await send(['shoot', 900]);
  assert.equal((await send(['land', -1])).score, state.score);
  assert.equal((await t.saved(t.key)).state.score, state.score);
});

test('semua file game disajikan', async () => {
  const t = await setup();
  for (const path of ['/', '/styles.css', '/sim.js', '/art.js', '/audio.js', '/arena.js', '/app.js', '/sherwood.svg', '/vendor/phaser.min.js', '/arena3d.js', '/vendor/three.module.js', '/action.html', '/action.js', '/action-sim.js']) {
    const response = await fetch(`${t.origin}${path}`, { headers: { Connection: 'close' } });
    assert.equal(response.status, 200, path);
    assert.ok((await response.arrayBuffer()).byteLength > 100, path);
  }
});

test('lagu dan efek suara disajikan, juga per bagian', async () => {
  const t = await setup();
  const get = (path, headers = {}) => fetch(`${t.origin}${path}`, { headers: { Connection: 'close', ...headers } });
  for (const [path, type] of [['/assets/music/battle.mp3', 'audio/mpeg'], ['/assets/sfx/hit-1.ogg', 'audio/ogg']]) {
    const whole = await get(path);
    assert.equal(whole.status, 200, path);
    assert.equal(whole.headers.get('content-type'), type);
    const size = (await whole.arrayBuffer()).byteLength;
    assert.ok(size > 1000);
    const part = await get(path, { Range: 'bytes=10-19' });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), `bytes 10-19/${size}`);
    assert.equal((await part.arrayBuffer()).byteLength, 10);
    assert.equal((await (await get(path, { Range: 'bytes=-5' })).arrayBuffer()).byteLength, 5);
    const outside = await get(path, { Range: `bytes=${size}-` });
    assert.equal(outside.status, 416);
    await outside.arrayBuffer();
  }
  const sprite = await get('/assets/fx/smoke.png');
  assert.equal(sprite.headers.get('content-type'), 'image/png');
  await sprite.arrayBuffer();
  const figure = await get('/assets/art/soldier-1.png');
  assert.equal(figure.headers.get('content-type'), 'image/png');
  await figure.arrayBuffer();
  assert.equal((await get('/assets/art/src/enemies.jpg')).status, 404);
  assert.equal((await get('/assets/art/rig/archer-bow.png')).status, 200);
  const lobby = await get('/assets/art/lobby.jpg');
  assert.equal(lobby.headers.get('content-type'), 'image/jpeg');
  await lobby.arrayBuffer();
  assert.equal((await get('/rig.js')).status, 200);
  for (const path of ['/assets/CREDITS.md', '/assets/music/../../funtico-daily.mjs', '/assets/sfx/none.ogg']) {
    const response = await get(path);
    assert.notEqual(response.status, 200, path);
    await response.arrayBuffer();
  }
});

test('room memakai batas gelombang dan bonus sesuai tingkatnya', async () => {
  const t = await setup();
  const { body } = await t.join(t.key);
  const rule = sim.TIERS[body.state.tier];
  assert.ok(rule);
  assert.equal(body.state.waveLimit, rule.waves);
  assert.equal(body.state.bonus, rule.bonus);
  assert.equal(body.rules, sim.RULES);
});

test('server memainkan tiap tembakan dan mengirim skornya sendiri', async () => {
  const t = await setup();
  await t.join(t.key);
  const { runId, state } = await t.play(t.key);
  const result = await t.act('finish', t.key, runId, { score: 999999999 });
  assert.equal(result.status, 200);
  assert.equal(result.body.score, state.score);
  assert.deepEqual(t.fake.scores, [state.score]);
  assert.equal(await t.saved(t.key), null);
  assert.equal((await t.act('finish', t.key, runId)).body.score, state.score);
  assert.equal(t.fake.ends, 1);
});

test('langkah yang tidak sah dan run yang belum selesai ditolak', async () => {
  const t = await setup();
  const { body: { runId } } = await t.join(t.key);
  for (const action of [undefined, 'x', ['fire', 5], ['fire', '900'], ['upgrade', 'quiver'], ['teleport', 1]]) {
    assert.equal((await t.turn(t.key, runId, 0, action)).status, 400);
  }
  assert.equal((await t.turn(t.key, runId, 3, ['fire', 900])).status, 409);
  assert.equal((await t.turn(t.key, 'lain', 0, ['fire', 900])).status, 409);
  assert.equal((await t.act('finish', t.key, runId)).status, 400);
  assert.equal((await t.call('turn', 'bukan json', t.key)).status, 400);
  assert.equal((await t.saved(t.key)).state.actions.length, 0);
  assert.equal(t.fake.ends, 0);
});

test('tembakan tidak bisa diulang dengan sudut lain', async () => {
  const t = await setup();
  const { body: { runId } } = await t.join(t.key);
  assert.equal((await t.turn(t.key, runId, 0, ['fire', 900])).status, 200);
  const before = await t.saved(t.key);
  // Kirim ulang yang sama diterima tanpa memainkan lagi.
  assert.equal((await t.turn(t.key, runId, 0, ['fire', 900])).status, 200);
  const other = await t.turn(t.key, runId, 0, ['fire', 400]);
  assert.equal(other.status, 409);
  assert.equal(other.body.resync, true);
  assert.deepEqual(await t.saved(t.key), before);
});

test('pemain dalam event yang sama mendapat gelombang yang sama', async () => {
  const t = await setup({ fake: { event: 'room-7' } });
  const second = await t.launch('p2');
  const first = (await t.join(t.key)).body.state.seed;
  assert.equal((await t.join(second)).body.state.seed, first);
  assert.match(first, /^[a-f\d]{32}$/);
  t.fake.event = 'room-8';
  assert.notEqual((await t.join(await t.launch('p3'))).body.state.seed, first);
});

test('membuka lagi mengambil alih sesi lama dan melanjutkan run', async () => {
  const t = await setup();
  await t.join(t.key);
  const { runId } = await t.play(t.key, 4);
  const before = await t.saved(t.key);
  const next = await t.launch();
  assert.equal((await t.turn(t.key, runId, 4, ['fire', 900])).status, 401);
  assert.deepEqual(await t.saved(next), before);
  assert.equal((await t.turn(next, runId, 4, nextAction(before.state))).status, 200);
});

test('run bertahan setelah server restart', async () => {
  const dataDir = tempFolder();
  const first = await setup({ dataDir });
  await first.join(first.key);
  await first.play(first.key, 5);
  const before = await first.saved(first.key);
  first.server.close();
  const second = await setup({ dataDir, fake: first.fake });
  assert.deepEqual(await second.saved(second.key), before);
  const { runId, state } = await second.play(second.key);
  assert.equal((await second.act('finish', second.key, runId)).status, 200);
  assert.deepEqual(second.fake.scores, [state.score]);
});

test('file run yang rusak disisihkan, pemain tidak terkunci', async () => {
  const dataDir = tempFolder();
  const first = await setup({ dataDir });
  await first.join(first.key);
  const file = readdirSync(dataDir).find(name => name.endsWith('.json'));
  writeFileSync(joinPath(dataDir, file), '{rusak');
  const second = await setup({ dataDir });
  assert.equal(await second.saved(second.key), null);
  assert.ok(readdirSync(dataDir).some(name => name.endsWith('.damaged')));
});

test('halaman versi lama ditolak sebelum biaya ditagih', async () => {
  const t = await setup({ method: 'token' });
  const refused = await t.join(t.key, { rules: sim.RULES - 1 });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.outdated, true);
  assert.equal(t.fake.joins, 0);
  const { body: { runId } } = await t.join(t.key);
  assert.equal((await t.turn(t.key, runId, 0, ['fire', 900], sim.RULES - 1)).body.outdated, true);
  assert.equal((await t.saved(t.key)).state.actions.length, 0);
});

test('run yang belum selesai menahan join baru; akhiri lalu kirim skor', async () => {
  const t = await setup();
  await t.join(t.key);
  const { runId, state } = await t.play(t.key, 3);
  wait(7 * 24 * 3600);
  const key = await t.launch();
  const blocked = await t.join(key);
  assert.equal(blocked.status, 409);
  assert.equal(blocked.body.resume, true);
  assert.equal(t.fake.joins, 1);
  const ended = await t.act('end', key, runId);
  assert.equal(ended.status, 200);
  assert.equal(ended.body.score, state.score);
  assert.equal((await t.join(key)).status, 200);
});

test('skor gagal terkirim bisa dikirim ulang, juga setelah restart', async () => {
  const dataDir = tempFolder();
  const t = await setup({ method: 'token', dataDir });
  await t.join(t.key);
  const { runId, state } = await t.play(t.key);
  assert.equal((await t.act('discard', t.key, runId)).status, 409);
  t.fake.endFails = true;
  const failed = await t.act('finish', t.key, runId);
  assert.equal(failed.status, 502);
  assert.equal(failed.body.canRetry, true);
  assert.equal((await t.saved(t.key)).failed, true);
  t.server.close();
  const again = await setup({ method: 'token', dataDir, fake: t.fake });
  again.fake.endFails = false;
  assert.equal((await again.act('finish', again.key, runId)).status, 200);
  assert.deepEqual(again.fake.scores, [state.score]);
});

test('skor yang ditolak Funtico bisa dibuang', async () => {
  const t = await setup();
  const { body: { runId } } = await t.join(t.key);
  t.fake.endFails = true;
  assert.equal((await t.act('end', t.key, runId)).status, 502);
  assert.equal((await t.turn(t.key, runId, 0, ['fire', 900])).status, 409);
  assert.equal((await t.act('discard', t.key, runId)).status, 200);
  assert.equal(await t.saved(t.key), null);
  assert.equal((await t.join(t.key)).status, 200);
});

test('skor tidak dikirim dua kali sekaligus', async () => {
  const t = await setup();
  const { body: { runId } } = await t.join(t.key);
  let release;
  t.fake.gate = new Promise(done => { release = done; });
  const pending = t.act('end', t.key, runId);
  while (!t.fake.ends) await new Promise(done => setTimeout(done, 5));
  assert.equal((await t.act('finish', t.key, runId)).status, 409);
  assert.equal((await t.act('discard', t.key, runId)).status, 409);
  assert.equal((await t.join(t.key)).status, 409);
  release();
  assert.equal((await pending).status, 200);
  assert.equal(t.fake.ends, 1);
});

test('join gratis tak terkonfirmasi: ditahan 1 menit', async () => {
  const t = await setup();
  t.fake.joinFails = true;
  assert.equal((await t.join(t.key)).status, 502);
  t.fake.joinFails = false;
  wait(59);
  assert.match((await t.join(t.key)).body.error, /about 1 minute\.$/);
  wait(2);
  assert.equal((await t.join(t.key)).status, 200);
  assert.equal(t.fake.joins, 2);
});

test('join berbayar tak terkonfirmasi: ditahan 2 jam, juga setelah restart', async () => {
  for (const method of ['token', 'voucher']) {
    const dataDir = tempFolder();
    const t = await setup({ method, dataDir });
    t.fake.joinFails = true;
    assert.equal((await t.join(t.key)).status, 502);
    t.fake.joinFails = false;
    t.server.close();
    const again = await setup({ method, dataDir, fake: t.fake });
    again.fake.joinFails = false;
    wait(3600);
    assert.match((await again.join(again.key)).body.error, /room history on Funtico/);
    assert.equal(again.fake.joins, 1);
    wait(3601);
    assert.equal((await again.join(await again.launch())).status, 200);
  }
});

test('gagal membaca daftar room tidak menahan pemain', async () => {
  const t = await setup({ method: 'token' });
  t.fake.roomsFail = true;
  const failed = await t.join(t.key);
  assert.equal(failed.status, 502);
  assert.equal(failed.body.error, 'The room list could not be loaded.');
  t.fake.roomsFail = false;
  assert.equal((await t.join(t.key)).status, 200);
});

test('sesi penuh: yang paling lama tidak dipakai dilepas, bukan menolak pemain baru', async () => {
  const t = await setup({ maxSessions: 2 });
  const second = await t.launch('p2');
  await t.saved(t.key);
  const third = await t.launch('p3');
  assert.equal((await t.call('run', {}, second)).status, 401);
  assert.equal((await t.call('run', {}, t.key)).status, 200);
  assert.equal((await t.call('run', {}, third)).status, 200);
});

test('lebih dari 32 pemain bisa masuk', async () => {
  const t = await setup();
  const keys = [];
  for (let index = 0; index < 60; index++) keys.push(await t.launch(`player-${index}`));
  assert.equal((await t.call('run', {}, keys[0])).status, 200);
});

test('sesi diperpanjang selama dipakai dan berakhir bila diam', async () => {
  const t = await setup();
  for (let hour = 0; hour < 5; hour++) {
    wait(3600);
    assert.equal((await t.call('run', {}, t.key)).status, 200);
  }
  wait(2 * 3600 + 1);
  assert.equal((await t.call('run', {}, t.key)).status, 401);
});

// Memainkan run Daily sampai selesai lewat server.
async function playDaily(t, key) {
  const started = await t.call('daily-start', { rules: sim.RULES }, key);
  assert.equal(started.status, 200);
  const { runId, state } = started.body;
  while (state.phase !== 'over') {
    const index = state.actions.length;
    const action = nextAction(state);
    assert.ok(sim.apply(state, action));
    assert.equal((await t.turn(key, runId, index, action)).status, 200);
  }
  return { runId, state };
}
const dailyOf = async (t, key) => (await t.call('daily', {}, key)).body;
const toMidday = () => { clock = Math.ceil(clock / 86400000) * 86400000 + 12 * 3600000; };

test('daily: satu run per hari, sama untuk semua, masuk papan peringkat', async () => {
  toMidday();
  const t = await setup();
  const key = await t.launch('d1');
  const other = await t.launch('d2');
  const first = await t.call('daily-start', { rules: sim.RULES }, key);
  assert.equal((await t.call('daily-start', { rules: sim.RULES }, other)).body.state.seed, first.body.state.seed);
  assert.notEqual(first.body.state.seed, `daily-${new Date(clock).toISOString().slice(0, 10)}`);
  assert.equal(first.body.state.waveLimit, 30);
  // Todays rules come from the date, so every player gets the same ones.
  const rule = sim.mutatorFor(new Date(clock).toISOString().slice(0, 10));
  assert.equal(first.body.state.mutator, rule);
  assert.equal((await dailyOf(t, other)).mutator.name, sim.MUTATORS[rule].name);
  assert.equal((await t.call('daily-start', { rules: sim.RULES }, key)).body.runId, first.body.runId);
  const { state, runId } = await playDaily(t, key);
  const status = await dailyOf(t, key);
  assert.equal(status.done, true);
  assert.equal(status.run, null);
  assert.equal(status.rank, 1);
  assert.equal(status.entry.score, state.score);
  assert.equal(status.streak, 1);
  assert.equal(status.board[0].you, true);
  assert.match(status.board[0].name, /^Archer [A-F\d]{4}$/);
  assert.equal((await t.call('daily-start', { rules: sim.RULES }, key)).status, 409);
  // Tembakan terakhir yang dikirim ulang tetap diterima.
  const last = state.actions.length - 1;
  assert.equal((await t.turn(key, runId, last, state.actions[last])).status, 200);
  assert.equal((await t.turn(key, runId, last + 1, ['fire', 900])).status, 409);
  assert.equal(t.fake.ends, 0);
});

test('daily: nama publik dipakai, peringkat mengikuti skor', async () => {
  toMidday();
  wait(86400);
  const t = await setup({ authenticate: undefined });
  const names = { a: 'Robin', b: '  ' };
  const named = await setup({ async authenticate(token) { return { sdk: {}, playerId: token, name: names[token] }; } });
  assert.ok(t);
  const a = await named.launch('a');
  const b = await named.launch('b');
  await playDaily(named, a);
  const started = await named.call('daily-start', { rules: sim.RULES }, b);
  assert.equal((await named.call('end', { runId: started.body.runId }, b)).status, 200);
  const status = await dailyOf(named, a);
  assert.deepEqual(status.board.map(entry => entry.rank), [1, 2]);
  assert.equal(status.board[0].name, 'Robin');
  assert.match(status.board[1].name, /^Archer /);
  assert.ok(status.board[0].score >= status.board[1].score);
});

test('daily: streak naik tiap hari berturut-turut dan putus bila terlewat', async () => {
  toMidday();
  wait(2 * 86400);
  const dataDir = tempFolder();
  const t = await setup({ dataDir });
  await playDaily(t, await t.launch('s'));
  wait(86400);
  await playDaily(t, await t.launch('s'));
  assert.equal((await dailyOf(t, await t.launch('s'))).streak, 2);
  t.server.close();
  const again = await setup({ dataDir, fake: t.fake });
  const key = await again.launch('s');
  assert.equal((await dailyOf(again, key)).streak, 2);
  assert.equal((await dailyOf(again, key)).players, 1);
  wait(2 * 86400);
  const later = await again.launch('s');
  assert.equal((await dailyOf(again, later)).streak, 0);
  assert.equal((await dailyOf(again, later)).players, 0);
  await playDaily(again, later);
  assert.equal((await dailyOf(again, later)).streak, 1);
});

test('daily: run kemarin yang belum selesai tetap dihitung, versi lama ditolak', async () => {
  toMidday();
  wait(7 * 86400);
  const t = await setup();
  const key = await t.launch('late');
  assert.equal((await t.call('daily-start', { rules: sim.RULES - 1 }, key)).body.outdated, true);
  const first = await t.call('daily-start', { rules: sim.RULES }, key);
  await t.turn(key, first.body.runId, 0, ['fire', 900]);
  wait(86400);
  const next = await t.launch('late');
  const second = await t.call('daily-start', { rules: sim.RULES }, next);
  assert.equal(second.status, 200);
  assert.notEqual(second.body.runId, first.body.runId);
  assert.notEqual(second.body.state.seed, first.body.state.seed);
  assert.equal((await t.turn(next, first.body.runId, 1, ['fire', 900])).status, 409);
  assert.equal((await dailyOf(t, next)).streak, 1);
});

// ---------- Real-time ----------
const live = globalThis.ActionSim;
// A simple player: walks left and right, aims automatically, takes the first perk.
function playTicks(state, ticks) {
  const end = state.tick + ticks;
  while (state.phase !== 'over' && state.tick < end) {
    if (state.phase === 'level') { live.choose(state, state.offers[0]); continue; }
    const side = Math.floor(state.tick / 120) % 2 ? 10 : -10;
    live.step(state, [state.tick % 240 < 60 ? side : 0, 0, state.tick % 600 < 300 ? -1 : 900]);
  }
}
async function sendTicks(t, key, runId, state, sync, extra = {}) {
  const result = await t.call('ticks', {
    runId, rules: live.RULES, from: sync.tick, upto: state.tick, inputs: state.inputs.slice(sync.sent), ...extra
  }, key);
  if (result.status === 200) Object.assign(sync, { tick: state.tick, sent: state.inputs.length });
  return result;
}

test('real-time: server memutar ulang input dan mengirim skornya sendiri', async () => {
  const t = await setup({ realTime: true });
  const { body } = await t.join(t.key);
  assert.equal(body.kind, 'action');
  assert.equal(body.rules, live.RULES);
  const state = structuredClone(body.state);
  const sync = { tick: 0, sent: 0 };
  let last;
  while (state.phase !== 'over') {
    playTicks(state, 90);
    last = await sendTicks(t, t.key, body.runId, state, sync);
    assert.equal(last.status, 200, JSON.stringify(last.body));
    assert.equal(last.body.tick, state.tick);
    assert.equal(last.body.score, state.score);
  }
  assert.equal(last.body.over, true);
  // A lost answer may be sent again.
  assert.equal((await t.call('ticks', { runId: body.runId, rules: live.RULES, from: 0, upto: 90, inputs: [] }, t.key)).status, 200);
  const finished = await t.act('finish', t.key, body.runId);
  assert.equal(finished.status, 200);
  assert.deepEqual(t.fake.scores, [state.score]);
});

test('real-time: input palsu, posisi salah, dan versi lama ditolak', async () => {
  const t = await setup({ realTime: true });
  const { body } = await t.join(t.key);
  const state = structuredClone(body.state);
  const sync = { tick: 0, sent: 0 };
  playTicks(state, 200);
  // A perk that was never offered.
  const forged = await sendTicks(t, t.key, body.runId, state, { ...sync }, { inputs: [[0, 'perk', 'power']] });
  assert.equal(forged.status, 400);
  assert.equal((await sendTicks(t, t.key, body.runId, state, { ...sync }, { from: 5 })).status, 409);
  assert.equal((await sendTicks(t, t.key, body.runId, state, { ...sync }, { rules: live.RULES + 1 })).body.outdated, true);
  assert.equal((await sendTicks(t, t.key, body.runId, state, { ...sync }, { upto: 60 * 200 })).status, 400);
  // Nothing was saved by the refused requests; the honest one still fits.
  assert.equal((await sendTicks(t, t.key, body.runId, state, sync)).status, 200);
  // Turn-based moves do not apply to a real-time run.
  assert.equal((await t.turn(t.key, body.runId, 0, ['fire', 900])).status, 409);
  // Resuming gives the saved position.
  const resumed = await t.saved(t.key);
  assert.equal(resumed.kind, 'action');
  assert.equal(resumed.state.tick, state.tick);
  assert.equal(resumed.state.score, state.score);
});

test('real-time: daily dimainkan sampai selesai dan masuk papan', async () => {
  const t = await setup({ realTime: true });
  const started = await t.call('daily-start', { rules: sim.RULES }, t.key);
  assert.equal(started.body.kind, 'action');
  const state = structuredClone(started.body.state);
  const sync = { tick: 0, sent: 0 };
  while (state.phase !== 'over') {
    playTicks(state, 600);
    assert.equal((await sendTicks(t, t.key, started.body.runId, state, sync)).status, 200);
  }
  const status = (await t.call('daily', {}, t.key)).body;
  assert.equal(status.done, true);
  assert.equal(status.board[0].score, state.score);
});

test('campaign: server memutar ulang level dan menghitung metriknya sendiri', async () => {
  const t = await setup({ realTime: true });
  const start = extra => t.call('campaign-start', { rules: live.RULES, level: 1, ...extra }, t.key);
  assert.equal((await start({ level: 0 })).status, 400);
  assert.equal((await start({ level: live.LEVELS.length + 1 })).status, 400);
  assert.equal((await start({ rules: live.RULES - 1 })).body.outdated, true);
  assert.equal((await start({ level: 2 })).body.locked, true);
  const listed = (await t.call('campaign', {}, t.key)).body;
  assert.deepEqual([listed.available, listed.levels.length, listed.levels[1].locked], [true, live.LEVELS.length, true]);
  // Talents above the highest level are cut back.
  const cheat = await start({ talents: { hide: 99, stone: 99 } });
  const most = live.createGame('x', { stage: 1, talents: { hide: 99, stone: 99 } });
  assert.equal(cheat.body.state.hero.maxHp, most.hero.maxHp);
  const { body } = await start();
  assert.equal(body.state.stage, 1);
  // A room is still open to a player in the middle of a level.
  assert.equal((await t.join(t.key)).status, 200);
  // Starting again drops the older attempt.
  assert.equal((await t.call('ticks', { runId: cheat.body.runId, rules: live.RULES, from: 0, upto: 10, inputs: [] }, t.key)).status, 409);
  const state = structuredClone(body.state);
  const sync = { tick: 0, sent: 0 };
  let last;
  while (state.phase !== 'over') {
    playTicks(state, 600);
    last = await sendTicks(t, t.key, body.runId, state, sync);
    assert.equal(last.status, 200, JSON.stringify(last.body));
    assert.equal(last.body.campaign === undefined, state.phase !== 'over');
  }
  const result = last.body.campaign;
  assert.equal(result.level, 1);
  assert.equal(result.won, state.won ? 1 : 0);
  assert.equal(result.won ? 1 + result.goals : 0, live.stars(state), 'the metrics give the same stars as the game');
  assert.equal(t.fake.started.at(-1), 101);
  // Funtico is told once; a network failure can be sent again.
  const finish = () => t.call('campaign-finish', { runId: body.runId }, t.key);
  t.fake.completeFails = 'Unknown';
  assert.equal((await finish()).body.canRetry, true);
  t.fake.completeFails = null;
  assert.deepEqual((await finish()).body, { won: state.won, stars: live.stars(state) });
  assert.deepEqual((await finish()).body, { won: state.won, stars: live.stars(state) });
  assert.deepEqual(t.fake.completed, [result]);
});

test('FUNTICO_ENV picks staging unless it says production, and refuses a typo', () => {
  assert.deepEqual(funticoSettings({}), { name: 'staging', production: false, siteLinks: null });
  const prod = funticoSettings({ FUNTICO_ENV: 'production', FUNTICO_GAME_SLUG: 'sherwood-volley' });
  assert.equal(prod.production, true);
  assert.equal(prod.siteLinks.back, 'https://funtico.com/games/sherwood-volley/');
  assert.throws(() => funticoSettings({ FUNTICO_ENV: 'prod' }), /FUNTICO_ENV/);
  assert.throws(() => funticoSettings({ FUNTICO_GAME_SLUG: '../x' }), /FUNTICO_GAME_SLUG/);
});

test('a sold look is bought once, at the confirmed price', async () => {
  const { buyLook, readShop } = await import('./funtico-shop.mjs');
  const owned = [];
  let charges = 0;
  const sdk = {
    async GetInventory() { return { Items: owned.map(id => ({ GameItemId: id, Count: 1 })) }; },
    async GetPurchaseProducts() { return { Products: [{ Key: 'cloak_santa', Price: '500', Currency: 'PLAYR', Available: true }] }; },
    async Purchase(key, id) { charges += 1; owned.push(key); return { PurchaseId: id, Status: 'Delivered' }; }
  };
  const order = { key: 'cloak_santa', purchaseId: '11111111-2222-4333-8444-555555555555', price: '500' };
  const quiet = () => {};
  assert.equal((await buyLook(sdk, { ...order, price: '100' }, quiet)).status, 409);
  assert.equal((await buyLook(sdk, { ...order, key: 'trail_snow' }, quiet)).status, 400);
  assert.equal(charges, 0);
  assert.equal((await buyLook(sdk, order, quiet)).body.result, 'Delivered');
  assert.equal((await buyLook(sdk, order, quiet)).body.result, 'Delivered');
  assert.equal(charges, 1);
  assert.deepEqual((await readShop(sdk, quiet)).owned, ['cloak_santa']);
});

test('a room entry refused for lack of funds is not held against the player', async () => {
  const fake = {};
  const { join, launch } = await setup({ method: 'token', fake });
  const key = await launch('poor');
  fake.joinFails = 'Failed to join room: {"message":"INSUFFICIENT_FUNDS"}';
  const refused = await join(key);
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /not have enough PLAYR/);
  fake.joinFails = false;
  assert.equal((await join(key)).status, 200);
});

test('the balance Funtico sends counts 10,000 units to one PLAYR', async () => {
  const fake = { diamonds: 49_999 };
  const { join, launch, call } = await setup({ method: 'token', fake });
  const key = await launch('units');
  assert.equal((await call('rooms', {}, key)).body.playr, 4.99);
  assert.equal((await join(key)).status, 409);
  assert.equal(fake.joins, 0);
  fake.diamonds = 50_000;
  assert.equal((await join(key)).status, 200);
});

test('tournament: join, enter, main, lalu skor dikirim dengan id skornya', async () => {
  const calls = [];
  const sdk = {
    async GetTournaments() {
      return [
        { Id: 't1', Name: 'Weekly', EntryFeeType: 2, EntryFee: 100, StartDate: new Date(clock - 1000).toISOString(), EndDate: new Date(clock + 3_600_000).toISOString() },
        { Id: 't2', Name: 'Old', EntryFeeType: 5, EndDate: new Date(clock - 1000).toISOString() },
        { Id: 't3', Name: 'Locked', EntryFeeType: 5, HavePassword: true }
      ];
    },
    async GetBalance() { return { Diamonds: 1_000_000 }; },
    async JoinTournament(id) { calls.push(['join', id]); return true; },
    async EnterTournament(id) { calls.push(['enter', id]); return { TournamentScoreUuid: 'score-1' }; },
    async ResultTournament_Client(id, uuid, score, ok) { calls.push(['result', id, uuid, score, ok]); return true; },
    async GetTournamentLeaderboard() { return { CurrentPlayer: { Place: 3 } }; }
  };
  const { call, launch } = await setup({ realTime: true, async authenticate() { return { sdk, playerId: 'p' }; } });
  const key = await launch('p');
  const list = (await call('tournaments', {}, key)).body.entries;
  assert.deepEqual(list.map(item => [item.id, item.method]), [['t1', 'token'], ['t3', null]]);
  assert.ok(list[0].twist);
  const wrong = await call('tournament-join', { tournamentId: 't1', method: 'token', fee: 1, rules: sim.RULES }, key);
  assert.equal(wrong.status, 409);
  assert.equal(calls.length, 0);
  const joined = await call('tournament-join', { tournamentId: 't1', method: 'token', fee: 100, rules: sim.RULES }, key);
  assert.equal(joined.status, 200);
  assert.equal(joined.body.tournament, true);
  assert.equal(joined.body.state.rule, list[0].twist);
  // Selama run belum selesai, join lagi ditolak agar usaha yang terbuka tidak hangus.
  assert.equal((await call('tournament-join', { tournamentId: 't1', method: 'token', fee: 100, rules: sim.RULES }, key)).status, 409);
  const ended = await call('end', { runId: joined.body.runId }, key);
  assert.equal(ended.status, 200);
  assert.equal(ended.body.rank, 3);
  assert.deepEqual(calls, [['join', 't1'], ['enter', 't1'], ['result', 't1', 'score-1', joined.body.state.score, true]]);
});

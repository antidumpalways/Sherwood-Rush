import { createHmac, randomUUID } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createDailyBoard } from './funtico-daily.mjs';
import { createRunStore } from './funtico-run-store.mjs';
import { readShop, buyLook } from './funtico-shop.mjs';
import './volley/sim.js';
import './volley/action-sim.js';
import { listTournaments, tournamentRank } from './funtico-tournaments.mjs';

// The browser and the server run the same rules. The server plays every shot itself,
// so a score is never taken from the browser.
const sim = globalThis.VolleySim;
// The real-time game. The browser sends its inputs and the server plays them again.
const live = globalThis.ActionSim;
// How many ticks one request may move a run forward (two minutes).
const maxTicksPerRequest = 60 * 120;

// A new real-time run. The server keeps no input log; it has already played them.
// Rooms pass their tier and the daily run its rule. Talents are never used here, so server runs stay fair.
export function actionGame(seed, { tier = null, rule = null } = {}) {
  return { ...live.createGame(seed, { tier, rule, opening: true }), inputs: [] };
}

// What a finished campaign run reports. Stars are not sent: a win is one star and each goal one more,
// so the rules on Funtico can grade the metrics themselves.
export function campaignResult(state) {
  const gate = Math.round(state.gate * 100 / state.gateMax);
  const hearts = Math.round(state.hero.hp * 100 / state.hero.maxHp);
  return { level: state.stage, won: state.won ? 1 : 0, gate_percent: gate, hearts_percent: hearts, goals: Number(gate >= 50) + Number(hearts >= 50) };
}

// Looks a tournament can wear. The arenas that are sold are not among them.
const ARENAS = ['wall', 'forest', 'river', 'castle'];

const host = '127.0.0.1';
const port = 4174;
const origin = `http://${host}:${port}`;
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/arena.js': ['arena.js', 'text/javascript; charset=utf-8'],
  '/sim.js': ['sim.js', 'text/javascript; charset=utf-8'],
  '/art.js': ['art.js', 'text/javascript; charset=utf-8'],
  '/rig.js': ['rig.js', 'text/javascript; charset=utf-8'],
  '/audio.js': ['audio.js', 'text/javascript; charset=utf-8'],
  '/vendor/phaser.min.js': ['vendor/phaser.min.js', 'text/javascript; charset=utf-8'],
  '/arena3d.js': ['arena3d.js', 'text/javascript; charset=utf-8'],
  '/vendor/three.module.js': ['vendor/three.module.js', 'text/javascript; charset=utf-8'],
  // The real-time game, opened from the lobby.
  '/action.html': ['action.html', 'text/html; charset=utf-8'],
  '/action.js': ['action.js', 'text/javascript; charset=utf-8'],
  '/action-sim.js': ['action-sim.js', 'text/javascript; charset=utf-8'],
  '/icons.js': ['icons.js', 'text/javascript; charset=utf-8'],
  '/demos.js': ['demos.js', 'text/javascript; charset=utf-8'],
  '/cosmetics.js': ['cosmetics.js', 'text/javascript; charset=utf-8'],
  '/festive.js': ['festive.js', 'text/javascript; charset=utf-8'],
  '/fit.js': ['fit.js', 'text/javascript; charset=utf-8'],
  '/story.js': ['story.js', 'text/javascript; charset=utf-8'],
  '/march3d.js': ['march3d.js', 'text/javascript; charset=utf-8'],
  '/sherwood.svg': ['sherwood.svg', 'image/svg+xml'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8']
};
// Sounds and songs are listed once at start, so only files that exist then are served.
const mediaTypes = { '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.png': 'image/png', '.jpg': 'image/jpeg' };
for (const folder of ['music', 'sfx', 'fx', 'art', 'art/rig', 'art/items']) {
  for (const name of readdirSync(new URL(`./volley/assets/${folder}/`, import.meta.url))) {
    const type = mediaTypes[name.slice(name.lastIndexOf('.'))];
    if (type) assets[`/assets/${folder}/${name}`] = [`assets/${folder}/${name}`, type, 'public, max-age=86400'];
  }
}
// How long a new entry is held back after Funtico fails to confirm one.
const freeHoldMs = 60 * 1000;
// Longer for paid entries, so a player does not pay twice without checking.
const paidHoldMs = 2 * 60 * 60 * 1000;
// Renewed by every request. A run outlives its session.
const sessionLifetime = 2 * 60 * 60 * 1000;
const maxLaunchesInFlight = 100;
const actions = ['profile', 'shop', 'shop-buy', 'run', 'rooms', 'tournaments', 'tournament-join', 'hall', 'join', 'turn', 'ticks', 'finish', 'end', 'discard', 'rank', 'daily', 'daily-start', 'campaign', 'campaign-start', 'campaign-finish'];
const updatedMessage = 'The game was updated. Reopen Sherwood Ambush from Funtico; your run is saved.';
const goneMessage = 'This run is no longer active.';

function holdMessage(hold) {
  const minutes = Math.max(1, Math.ceil((hold.until - Date.now()) / 60_000));
  const wait = `about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  return hold.paid
    ? `Funtico did not confirm your last paid entry. Check your room history on Funtico. You can try again in ${wait}.`
    : `Funtico did not confirm your last entry. Try again in ${wait}.`;
}

function isOver(run) {
  return run.ended || run.state.phase === 'over';
}

// What the browser needs to continue a run.
function runView(run) {
  if (run?.kind === 'action') {
    return { runId: run.id, roomName: run.roomName, kind: 'action', tournament: Boolean(run.session?.tournamentId), rules: live.RULES, over: isOver(run), failed: run.failed > 0, state: run.state };
  }
  return run ? {
    runId: run.id, roomName: run.roomName, rules: sim.RULES,
    over: isOver(run), failed: run.failed > 0, state: sim.restore(run.state)
  } : null;
}

function logFailure(what, error) {
  // Long strings are masked so that no token ends up in the log.
  const detail = String(error?.message ?? error).replace(/[\w.-]{40,}/g, '[hidden]').slice(0, 300);
  console.error(`${new Date().toISOString()} ${what} failed: ${detail}`);
}

// Some browsers ask for audio in parts, so byte ranges are answered.
function sendFile(request, response, content, type, cache) {
  const headers = { 'Content-Type': type, 'Cache-Control': cache, 'Accept-Ranges': 'bytes' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
  if (!range || (!range[1] && !range[2])) {
    response.writeHead(200, headers);
    return response.end(content);
  }
  const size = content.length;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    response.writeHead(416, { 'Content-Range': `bytes */${size}` });
    return response.end();
  }
  response.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
  response.end(content.subarray(start, end + 1));
}

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function readJson(request, maxLength = 1024) {
  let body = '';
  try {
    request.setEncoding('utf8');
    for await (const chunk of request) {
      body += chunk;
      if (body.length > maxLength) return null;
    }
    return JSON.parse(body);
  } catch {
    return null;
  }
}

// The levels on Funtico, matched to the game's own by name.
async function campaignLevels(sdk) {
  const campaign = await sdk.GetCampaignLevels(false);
  const levels = (campaign.Levels ?? []).map(item => ({
    id: item.Id,
    level: live.LEVELS.findIndex(own => own.name === item.Name) + 1,
    // Status: 0 locked, 1 open, 2 completed.
    locked: item.Status === 0,
    stars: item.BestStars ?? 0
  })).filter(item => item.level > 0);
  return { available: campaign.IsAvailable === true, levels };
}

export async function readRank(sdk, session) {
  if (session.tournamentId) return tournamentRank(sdk, session);
  try {
    const board = await sdk.GetLeaderboard(session.EventId, session.SessionOrMatchId);
    if (board.ClosedUnsuccessfully) return { rank: null, ranking: 'closed' };
    const place = typeof board.UserPlace === 'string' && /^\d+$/.test(board.UserPlace)
      ? Number(board.UserPlace)
      : board.UserPlace;
    const rank = Number.isSafeInteger(place) && place > 0 ? place : null;
    return { rank, ranking: board.IsPending ? 'pending' : 'ready' };
  } catch {
    return { rank: null, ranking: 'unavailable' };
  }
}

// Funtico sends the balance in its smallest unit: 10,000 of them are 1 PLAYR.
function playrBalance(balance) {
  // Rounded down to two decimals, so the screen never shows more than the player has.
  return Number.isFinite(balance?.Diamonds) ? Math.floor(balance.Diamonds / 100) / 100 : null;
}

async function listRooms(sdk) {
  const rooms = await sdk.GetRooms(0, 100);
  return rooms.filter(room => typeof room.Guid === 'string' && room.Guid && typeof room.Name === 'string')
    .map(room => ({
      id: room.Guid,
      name: room.Name,
      tier: room.IsFree === true && room.Name === 'Explorer' ? 3 : room.Tier,
      capacity: Number.isSafeInteger(room.RoomSize) && room.RoomSize > 0 ? room.RoomSize : null,
      fee: room.IsFree === true ? 0 : Number.isFinite(room.EntryFee) && room.EntryFee > 0 ? room.EntryFee : null,
      method: room.HasPassword === true ? null : room.IsFree === true ? 'free' : room.IsPrePaid === true
        ? 'prepaid' : room.UserCanJoinWithVoucher === true ? 'voucher' : 'token'
    }))
    .filter(room => [0, 1, 2, 3].includes(room.tier));
}

export function createExplorerServer(sdk, playerId, {
  publicOrigin = origin, authenticate, allowPlayrEntry = process.env.FUNTICO_ALLOW_PLAYR_ENTRY === 'true',
  seedSecret = randomUUID(), dataDir, maxSessions = 5000, log = logFailure, realTime = true,
  siteLinks = null
} = {}) {
  // Players who share a room event get the same waves.
  const roomSeed = eventId => createHmac('sha256', seedSecret).update(String(eventId)).digest('hex').slice(0, 32);
  const publicHost = new URL(publicOrigin).host;
  const localPlayer = { sdk, playerId };
  // Oldest first: a session moves to the end whenever it is used.
  const sessions = new Map();
  const store = createRunStore(dataDir, log);
  const daily = createDailyBoard({ store, dataDir, seedSecret, sim, log, actionGame: realTime ? actionGame : null });
  const joining = new Set();
  const submitting = new Set();
  let launchesInFlight = 0;

  async function submit(response, { sdk, playerId }) {
    const key = String(playerId);
    if (submitting.has(key)) return sendJson(response, 409, { error: 'The score is already being sent.' });
    submitting.add(key);
    try {
      const run = store.get(playerId).activeRun;
      const { EventId, SessionOrMatchId, tournamentId, scoreUuid } = run.session;
      try {
        if (tournamentId) await sdk.ResultTournament_Client(tournamentId, scoreUuid, run.state.score, true);
        else await sdk.EndRoomSP(EventId, SessionOrMatchId, run.state.score, playerId);
      } catch (error) {
        log('send score', error);
        store.update(playerId, { activeRun: { ...run, failed: run.failed + 1 } });
        return sendJson(response, 502, { error: 'Funtico did not confirm the score. It is saved, so you can send it again.', canRetry: true });
      }
      const result = { submitted: true, score: run.state.score, ...await readRank(sdk, run.session) };
      store.update(playerId, { activeRun: undefined, latestResult: { id: run.id, session: run.session, result } });
      sendJson(response, 200, result);
    } finally {
      submitting.delete(key);
    }
  }

  async function join(request, response, { sdk, playerId }) {
    const entry = await readJson(request);
    if (typeof entry?.roomId !== 'string' || !entry.roomId) {
      return sendJson(response, 400, { error: 'Choose a room first.' });
    }
    // Checked before anything is charged.
    if (entry.rules !== sim.RULES) {
      return sendJson(response, 409, { error: 'The game was updated. Reopen Sherwood Ambush from Funtico.', outdated: true });
    }
    const key = String(playerId);
    if (joining.has(key) || submitting.has(key)) return sendJson(response, 409, { error: 'Another room request is still in progress.' });
    const { activeRun, hold } = store.get(playerId);
    if (activeRun) return sendJson(response, 409, { error: 'You have an unfinished room run. Resume it from the lobby first.', resume: true });
    if (hold && Date.now() < hold.until) return sendJson(response, 409, { error: holdMessage(hold) });
    joining.add(key);
    let entryRequested = false;
    try {
      const rooms = await listRooms(sdk);
      const room = rooms.find(room => room.id === entry.roomId);
      if (!room || !room.method || room.fee === null) {
        return sendJson(response, 404, { error: 'This room is not available for entry.' });
      }
      if (room.method !== entry.method || room.fee !== entry.fee) {
        return sendJson(response, 409, { error: 'The entry conditions changed. Go back to the lobby and review the room again.' });
      }
      if (room.method === 'prepaid') {
        return sendJson(response, 403, { error: 'Prepaid entry is not enabled.' });
      }
      if (room.method === 'token') {
        if (!allowPlayrEntry) return sendJson(response, 403, { error: 'PLAYR entry is not enabled.' });
        const playr = playrBalance(await sdk.GetBalance(false));
        if (playr === null || playr < room.fee) {
          return sendJson(response, 409, { error: 'You do not have enough PLAYR to enter this room.' });
        }
      }
      const paid = room.method !== 'free';
      // Saved before Funtico is asked, so the hold also survives a crash.
      store.update(playerId, { hold: { paid, until: Date.now() + (paid ? paidHoldMs : freeHoldMs) } });
      entryRequested = true;
      const session = await sdk.JoinRoom(room.id, room.method === 'voucher');
      if (!session?.EventId || !session?.SessionOrMatchId) throw new Error('Incomplete session');
      const run = {
        id: randomUUID(), roomName: room.name, ended: false, failed: 0,
        session: { EventId: session.EventId, SessionOrMatchId: session.SessionOrMatchId },
        ...(realTime
          ? { kind: 'action', state: actionGame(roomSeed(session.EventId), { tier: room.tier }) }
          : { state: sim.createGame(roomSeed(session.EventId), { waveLimit: sim.MATCH_WAVES, tier: room.tier }) })
      };
      store.update(playerId, { activeRun: run, hold: undefined });
      sendJson(response, 200, runView(run));
    } catch (error) {
      log(entryRequested ? 'join room' : 'load rooms', error);
      // A definite refusal: nothing was charged, so the player is not made to wait.
      if (entryRequested && String(error?.message).includes('INSUFFICIENT_FUNDS')) {
        store.update(playerId, { hold: undefined });
        return sendJson(response, 409, { error: 'You do not have enough PLAYR to enter this room.' });
      }
      sendJson(response, 502, { error: entryRequested ? 'Funtico did not confirm the room entry. Check your room session before trying again.' : 'The room list could not be loaded.' });
    } finally {
      joining.delete(key);
    }
  }

  // The day's waves, rules and arena: the same for everyone who plays this tournament today.
  function tournamentGame(id) {
    const day = new Date(Date.now()).toISOString().slice(0, 10);
    const seed = roomSeed(`tournament:${id}:${day}`);
    return { ...actionGame(seed, { rule: live.tournamentRule(id, day) }), scenery: ARENAS[parseInt(seed.slice(0, 8), 16) % ARENAS.length] };
  }

  // Each day's entry is made here.
  async function joinTournament(request, response, { sdk, playerId }) {
    const wanted = await readJson(request);
    if (typeof wanted?.tournamentId !== 'string' || !wanted.tournamentId || !realTime) {
      return sendJson(response, 400, { error: 'Choose a tournament first.' });
    }
    // Checked before anything is charged.
    if (wanted.rules !== sim.RULES) return sendJson(response, 409, { error: updatedMessage, outdated: true });
    const key = String(playerId);
    if (joining.has(key) || submitting.has(key)) return sendJson(response, 409, { error: 'Another entry is still in progress.' });
    const { activeRun, hold } = store.get(playerId);
    // Joining ends an unsent attempt on Funtico, so an unfinished run always goes first.
    if (activeRun) return sendJson(response, 409, { error: 'You have an unfinished run. Resume it from the lobby first.', resume: true });
    if (hold && Date.now() < hold.until) return sendJson(response, 409, { error: holdMessage(hold) });
    joining.add(key);
    let entryRequested = false;
    try {
      const found = (await listTournaments(sdk)).find(item => item.id === wanted.tournamentId);
      if (!found || !found.open || !found.method) return sendJson(response, 404, { error: 'This tournament is not open for entry.' });
      if (found.method !== wanted.method || found.fee !== wanted.fee) {
        return sendJson(response, 409, { error: 'The entry conditions changed. Open Tournaments again and review them.' });
      }
      if (found.method === 'token') {
        if (!allowPlayrEntry) return sendJson(response, 403, { error: 'PLAYR entry is not enabled.' });
        const playr = playrBalance(await sdk.GetBalance(false));
        if (playr === null || playr < found.fee) return sendJson(response, 409, { error: 'You do not have enough PLAYR to enter this tournament.' });
      }
      const paid = found.method !== 'free';
      // Saved before Funtico is asked, so the hold also survives a crash.
      store.update(playerId, { hold: { paid, until: Date.now() + (paid ? paidHoldMs : freeHoldMs) } });
      entryRequested = true;
      await sdk.JoinTournament(found.id);
      const entered = await sdk.EnterTournament(found.id);
      const scoreUuid = entered?.TournamentScoreUuid;
      if (!scoreUuid) throw new Error('Incomplete tournament entry');
      const run = {
        id: randomUUID(), roomName: found.name, ended: false, failed: 0, kind: 'action',
        session: { tournamentId: found.id, scoreUuid },
        state: tournamentGame(found.id)
      };
      store.update(playerId, { activeRun: run, hold: undefined });
      sendJson(response, 200, runView(run));
    } catch (error) {
      log(entryRequested ? 'join tournament' : 'load tournaments', error);
      // Funtico answered and refused the join, so nothing was charged and the player is not made to wait.
      const refused = String(error?.message).includes('Failed to join special tournament');
      if (entryRequested && refused) store.update(playerId, { hold: undefined });
      sendJson(response, 502, {
        error: !entryRequested ? 'Funtico tournaments could not be loaded.'
          : refused ? 'Funtico did not let you join this tournament. Check your balance or tickets.'
            : 'Funtico did not confirm the tournament entry. Check your history on Funtico before trying again.'
      });
    } finally {
      joining.delete(key);
    }
  }

  async function handle(request, response) {
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (request.headers.host !== publicHost) return sendJson(response, 403, { error: 'Use the configured game URL.' });
    const path = request.url?.split('?')[0];
    if (request.method === 'GET' && path === '/api/explorer/status') {
      return sendJson(response, 200, { ranking: true, provisionalRank: true, needsLaunch: Boolean(authenticate), siteLinks });
    }
    const asset = Object.hasOwn(assets, path) ? assets[path] : undefined;
    if (request.method === 'GET' && asset) {
      try {
        const [filename, type, cache = 'no-store'] = asset;
        const content = await readFile(new URL(`./volley/${filename}`, import.meta.url));
        sendFile(request, response, content, type, cache);
      } catch (error) {
        log(`read ${path}`, error);
        sendJson(response, 404, { error: 'Game files could not be loaded.' });
      }
      return;
    }

    const action = path?.startsWith('/api/explorer/') ? path.slice('/api/explorer/'.length) : '';
    const isLaunch = action === 'launch' && Boolean(authenticate);
    if (request.method !== 'POST' || (!actions.includes(action) && !isLaunch)) {
      return sendJson(response, 404, { error: 'This game feature is unavailable.' });
    }
    if (request.headers.origin !== publicOrigin || request.headers['content-type'] !== 'application/json') {
      return sendJson(response, 403, { error: 'Open the game page to use Explorer.' });
    }
    for (const [key, session] of sessions) {
      if (session.expiresAt > Date.now()) break;
      sessions.delete(key);
    }
    if (isLaunch) {
      if (launchesInFlight >= maxLaunchesInFlight) {
        return sendJson(response, 503, { error: 'The game is busy. Try again shortly.' });
      }
      launchesInFlight++;
      try {
        const body = await readJson(request, 16_384);
        if (typeof body?.token !== 'string' || !body.token) {
          return sendJson(response, 400, { error: 'Open Sherwood Ambush from Funtico to start a player session.' });
        }
        const player = await authenticate(body.token);
        // The newest launch takes over. An older tab can no longer act for this player.
        for (const [key, previous] of sessions) {
          if (previous.playerId === player.playerId) sessions.delete(key);
        }
        while (sessions.size >= maxSessions) sessions.delete(sessions.keys().next().value);
        const sessionKey = randomUUID();
        sessions.set(sessionKey, { ...player, expiresAt: Date.now() + sessionLifetime });
        return sendJson(response, 200, { sessionKey });
      } catch (error) {
        log('sign in', error);
        return sendJson(response, 401, { error: 'Funtico sign-in failed. Reopen Sherwood Ambush from Funtico.' });
      } finally {
        launchesInFlight--;
      }
    }

    const sessionKey = request.headers.authorization?.match(/^Bearer ([a-f\d-]{36})$/i)?.[1];
    const player = authenticate ? sessions.get(sessionKey) : localPlayer;
    if (!player) {
      return sendJson(response, 401, { error: 'Your session ended, or the game was opened somewhere else. Reopen Sherwood Ambush from Funtico; your run is saved.' });
    }
    if (authenticate) {
      sessions.delete(sessionKey);
      sessions.set(sessionKey, player);
      player.expiresAt = Date.now() + sessionLifetime;
    }
    const { sdk, playerId } = player;

    if (action === 'tournament-join') return joinTournament(request, response, player);
    if (action === 'tournaments' || action === 'hall') {
      const isTournaments = action === 'tournaments';
      try {
        const entries = isTournaments
          ? (await listTournaments(sdk)).map(item => ({
            ...item, twist: live.tournamentRule(item.id, new Date(Date.now()).toISOString().slice(0, 10)),
            method: item.method === 'token' && !allowPlayrEntry ? null : item.method
          }))
          : (await sdk.GetHallOfFame(0, 1, 10)).leaderboard.map(item => ({ name: item.displayName, rank: item.rank, score: item.totalPoints }));
        return sendJson(response, 200, { entries });
      } catch (error) {
        log(`load ${action}`, error);
        return sendJson(response, 502, { error: isTournaments ? 'Funtico tournaments could not be loaded.' : 'Funtico rankings could not be loaded.' });
      }
    }

    // Who is playing: the player's own name, avatar and PLAYR balance for the lobby.
    if (action === 'profile') {
      const user = typeof sdk.GetUserData === 'function' ? await sdk.GetUserData().catch(() => null) : null;
      // The public name and avatar come from the platform; without them the game's own user data is used.
      const known = user?.PlatformId != null && typeof sdk.getUsersInfo === 'function'
        ? (await sdk.getUsersInfo([user.PlatformId]).catch(() => null))?.get(user.PlatformId) : null;
      const balance = typeof sdk.GetBalance === 'function' ? await sdk.GetBalance(false).catch(() => null) : null;
      const name = [known?.name, player.name, user?.Name].find(value => typeof value === 'string' && value.trim());
      const avatar = known?.avatar?.url;
      return sendJson(response, 200, {
        name: name ?? null,
        avatar: typeof avatar === 'string' && avatar.startsWith('https://') ? avatar : null,
        playr: playrBalance(balance)
      });
    }

    // Bought and granted looks. Shop calls use the newer SDK when the server has one.
    if (action === 'shop' || action === 'shop-buy') {
      let shop = sdk;
      try {
        if (player.shop) shop = await player.shop();
      } catch (error) {
        log('open shop', error);
        return sendJson(response, 502, { error: 'The Funtico shop could not be opened.' });
      }
      if (action === 'shop') return sendJson(response, 200, await readShop(shop, log));
      const body = await readJson(request);
      const key = `shop:${playerId}`;
      if (submitting.has(key)) return sendJson(response, 409, { error: 'A purchase is already being made.', unsure: true });
      submitting.add(key);
      try {
        const answer = await buyLook(shop, body ?? {}, log);
        return sendJson(response, answer.status, answer.body);
      } finally {
        submitting.delete(key);
      }
    }

    if (action === 'rooms') {
      try {
        const rooms = await listRooms(sdk);
        const balance = typeof sdk.GetBalance === 'function' ? await sdk.GetBalance(false).catch(() => null) : null;
        return sendJson(response, 200, {
          rooms, allowPlayrEntry,
          playr: playrBalance(balance)
        });
      } catch (error) {
        log('load rooms', error);
        return sendJson(response, 502, { error: 'The room list could not be loaded.' });
      }
    }

    if (action === 'run') return sendJson(response, 200, { run: runView(store.get(playerId).activeRun) });
    if (action === 'join') return join(request, response, player);
    if (action === 'daily') return sendJson(response, 200, daily.status(player));
    if (action === 'daily-start') {
      const body = await readJson(request);
      if (body?.rules !== sim.RULES) return sendJson(response, 409, { error: updatedMessage, outdated: true });
      const run = daily.start(player);
      if (!run) return sendJson(response, 409, { error: 'You have already played today. Come back tomorrow.' });
      return sendJson(response, 200, runView(run));
    }

    // Campaign: Funtico keeps the locks and the stars, and grades each run from what this server played.
    if (action === 'campaign') {
      try {
        return sendJson(response, 200, await campaignLevels(sdk));
      } catch (error) {
        log('load campaign', error);
        return sendJson(response, 502, { error: 'Funtico campaign progress could not be loaded.' });
      }
    }

    // The seed is the server's; the talents are the browser's own claim, held to the highest levels there are.
    if (action === 'campaign-start') {
      const body = await readJson(request);
      if (body?.rules !== live.RULES) return sendJson(response, 409, { error: updatedMessage, outdated: true });
      if (!Number.isInteger(body.level) || !live.LEVELS[body.level - 1]) return sendJson(response, 400, { error: 'Choose a level first.' });
      try {
        const { available, levels } = await campaignLevels(sdk);
        const level = levels.find(item => item.level === body.level);
        if (!available || !level) return sendJson(response, 409, { error: 'This level is not on Funtico.', unavailable: true });
        if (level.locked) return sendJson(response, 409, { error: 'Win the level before this one first.', locked: true });
        await sdk.StartCampaignLevel(level.id);
      } catch (error) {
        log('start campaign level', error);
        return sendJson(response, 502, { error: 'Funtico could not start this level.' });
      }
      const run = {
        id: randomUUID(), kind: 'action', ended: false, failed: 0,
        state: { ...live.createGame(randomUUID(), { stage: body.level, talents: body.talents, opening: true }), inputs: [] }
      };
      // Kept apart from the room run, so a campaign level never blocks a room.
      store.update(playerId, { campaignRun: run });
      return sendJson(response, 200, runView(run));
    }

    if (action === 'campaign-finish') {
      const body = await readJson(request);
      const run = store.get(playerId).campaignRun;
      if (!run || run.id !== body?.runId) return sendJson(response, 409, { error: goneMessage });
      // Sent once; asking again gets the same answer.
      if (run.result) return sendJson(response, 200, run.result);
      if (run.state.phase !== 'over') return sendJson(response, 400, { error: 'The run is not finished yet.' });
      const key = String(playerId);
      if (submitting.has(key)) return sendJson(response, 409, { error: 'The score is already being sent.' });
      submitting.add(key);
      try {
        const graded = await sdk.CompleteCampaignLevel(campaignResult(run.state));
        const result = { won: graded.IsWin === true, stars: graded.Stars };
        store.update(playerId, { campaignRun: { ...run, result } });
        return sendJson(response, 200, result);
      } catch (error) {
        log('send campaign result', error);
        // A result that is too soon, or whose attempt Funtico no longer has, can never be accepted.
        const gone = ['CompletionTooFast', 'AttemptNotFound', 'NoActiveAttempt'].includes(error?.Code);
        return sendJson(response, 502, {
          error: gone ? 'Funtico did not accept this run. Play the level again to record it.' : 'Funtico did not confirm the level.',
          canRetry: !gone
        });
      } finally {
        submitting.delete(key);
      }
    }

    const body = await readJson(request, action === 'ticks' ? 65_536 : 1024);
    if (typeof body?.runId !== 'string') {
      return sendJson(response, 400, { error: 'The run ID is invalid.' });
    }
    const { activeRun, latestResult, dailyRun, campaignRun } = store.get(playerId);
    const current = activeRun?.id === body.runId ? activeRun : undefined;
    // The daily run is ranked by this server, not by Funtico.
    const today = dailyRun?.id === body.runId ? dailyRun : undefined;

    if (action === 'rank') {
      if (latestResult?.id !== body.runId) {
        return sendJson(response, 409, { error: 'This run is no longer available here. Check your Funtico room history.' });
      }
      if (!['pending', 'unavailable'].includes(latestResult.result.ranking)) return sendJson(response, 200, latestResult.result);
      const ranking = await readRank(sdk, latestResult.session);
      // Another request may have settled the rank while this one was waiting.
      const latest = store.get(playerId).latestResult;
      if (latest.id !== body.runId || !['pending', 'unavailable'].includes(latest.result.ranking)) {
        return sendJson(response, 200, latest.id === body.runId ? latest.result : { ...latestResult.result, ...ranking });
      }
      const result = { ...latest.result, ...ranking };
      store.update(playerId, { latestResult: { ...latest, result } });
      return sendJson(response, 200, result);
    }

    if (action === 'ticks') {
      if (body.rules !== live.RULES) return sendJson(response, 409, { error: updatedMessage, outdated: true });
      const campaign = campaignRun?.id === body.runId ? campaignRun : undefined;
      const run = current ?? today ?? campaign;
      if (run?.kind !== 'action') return sendJson(response, 409, { error: goneMessage, resync: true });
      const saved = state => ({
        accepted: true, tick: state.tick, over: state.phase === 'over', won: state.won, score: state.score,
        ...(state.stage && state.phase === 'over' ? { campaign: campaignResult(state) } : {})
      });
      const { from, upto, inputs } = body;
      if (!Number.isSafeInteger(from) || !Number.isSafeInteger(upto) || upto < from || upto - from > maxTicksPerRequest || !Array.isArray(inputs)) {
        return sendJson(response, 400, { error: 'The run data is invalid.' });
      }
      // Already played: the first answer was lost, or the run has ended.
      if (isOver(run) || run.done || (from < run.state.tick && upto <= run.state.tick)) return sendJson(response, 200, saved(run.state));
      if (from !== run.state.tick) return sendJson(response, 409, { error: 'This run moved on. The saved position was loaded.', resync: true });
      const state = structuredClone(run.state);
      if (!live.replay(state, inputs, upto)) return sendJson(response, 400, { error: 'This move is not allowed.', resync: true });
      state.inputs = [];
      if (current) store.update(playerId, { activeRun: { ...run, state } });
      else if (campaign) store.update(playerId, { campaignRun: { ...run, state } });
      else daily.save(player, { ...run, state });
      return sendJson(response, 200, saved(state));
    }

    if (action === 'turn') {
      if (body.rules !== sim.RULES) return sendJson(response, 409, { error: updatedMessage, outdated: true });
      const run = current ?? (today?.done ? undefined : today);
      if (run?.kind === 'action') return sendJson(response, 409, { error: goneMessage, resync: true });
      // The last shot of a finished daily run may be sent again.
      const finished = today?.done && body.index === today.state.actions.length - 1
        && JSON.stringify(body.action) === JSON.stringify(today.state.actions[body.index]);
      if (finished) {
        return sendJson(response, 200, { accepted: true, turns: today.state.actions.length, over: true, score: today.state.score });
      }
      if (!run) return sendJson(response, 409, { error: goneMessage, resync: true });
      const played = run.state.actions;
      const accepted = state => ({ accepted: true, turns: state.actions.length, over: state.phase === 'over', score: state.score });
      // The same shot sent again, because the first answer was lost.
      if (played.length && body.index === played.length - 1 && JSON.stringify(body.action) === JSON.stringify(played[body.index])) {
        return sendJson(response, 200, accepted(run.state));
      }
      if (isOver(run) || body.index !== played.length) {
        return sendJson(response, 409, { error: 'This run moved on. The saved position was loaded.', resync: true });
      }
      const state = sim.restore(structuredClone(run.state));
      if (!sim.apply(state, body.action)) return sendJson(response, 400, { error: 'This move is not allowed.', resync: true });
      // A shot counts only once it is saved, so it cannot be taken back.
      if (current) store.update(playerId, { activeRun: { ...run, state } });
      else daily.save(player, { ...run, state });
      return sendJson(response, 200, accepted(state));
    }

    if (action === 'end' && today) {
      if (!today.done) daily.save(player, { ...today, ended: true });
      return sendJson(response, 200, daily.status(player));
    }

    // finish, end, discard
    if (latestResult?.id === body.runId) return sendJson(response, 200, latestResult.result);
    if (!current) return sendJson(response, 409, { error: goneMessage });
    if (submitting.has(String(playerId))) return sendJson(response, 409, { error: 'The score is already being sent.' });
    if (action === 'discard') {
      // Only a score that Funtico has already refused can be thrown away.
      if (!current.failed) return sendJson(response, 409, { error: 'Send the score first.' });
      store.update(playerId, { activeRun: undefined });
      return sendJson(response, 200, { discarded: true });
    }
    if (action === 'finish' && !isOver(current)) return sendJson(response, 400, { error: 'The run is not finished yet.' });
    if (action === 'end' && !isOver(current)) store.update(playerId, { activeRun: { ...current, ended: true } });
    return submit(response, player);
  }

  return createServer((request, response) => {
    handle(request, response).catch(error => {
      log(`handle ${request.url?.split('?')[0]}`, error);
      if (!response.headersSent) sendJson(response, 500, { error: 'Something went wrong. Please try again.' });
    });
  });
}

export async function serveExplorer(sdk, playerId) {
  if (playerId == null) throw new Error('Funtico user ID missing');
  const server = createExplorerServer(sdk, playerId);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
  console.log(`Explorer siap (peringkat sementara aktif). Buka ${origin}/ dan biarkan PowerShell tetap terbuka.`);
}

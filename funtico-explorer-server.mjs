import { createHmac, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRunStore } from './funtico-run-store.mjs';
import './volley/sim.js';

// The browser and the server run the same rules. The server plays every shot itself,
// so a score is never taken from the browser.
const sim = globalThis.VolleySim;

const host = '127.0.0.1';
const port = 4174;
const origin = `http://${host}:${port}`;
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/arena.js': ['arena.js', 'text/javascript; charset=utf-8'],
  '/sim.js': ['sim.js', 'text/javascript; charset=utf-8'],
  '/art.js': ['art.js', 'text/javascript; charset=utf-8'],
  '/audio.js': ['audio.js', 'text/javascript; charset=utf-8'],
  '/vendor/phaser.min.js': ['vendor/phaser.min.js', 'text/javascript; charset=utf-8'],
  '/sherwood.svg': ['sherwood.svg', 'image/svg+xml'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8']
};
// How long a new entry is held back after Funtico fails to confirm one.
const freeHoldMs = 60 * 1000;
// Longer for paid entries, so a player does not pay twice without checking.
const paidHoldMs = 2 * 60 * 60 * 1000;
// Renewed by every request. A run outlives its session.
const sessionLifetime = 2 * 60 * 60 * 1000;
const maxLaunchesInFlight = 100;
const actions = ['run', 'rooms', 'tournaments', 'hall', 'join', 'turn', 'finish', 'end', 'discard', 'rank'];
const updatedMessage = 'The game was updated. Reopen Sherwood Volley from Funtico; your run is saved.';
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

export async function readRank(sdk, session) {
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
  seedSecret = randomUUID(), dataDir, maxSessions = 5000, log = logFailure
} = {}) {
  // Players who share a room event get the same waves.
  const roomSeed = eventId => createHmac('sha256', seedSecret).update(String(eventId)).digest('hex').slice(0, 32);
  const publicHost = new URL(publicOrigin).host;
  const localPlayer = { sdk, playerId };
  // Oldest first: a session moves to the end whenever it is used.
  const sessions = new Map();
  const store = createRunStore(dataDir, log);
  const joining = new Set();
  const submitting = new Set();
  let launchesInFlight = 0;

  async function submit(response, { sdk, playerId }) {
    const key = String(playerId);
    if (submitting.has(key)) return sendJson(response, 409, { error: 'The score is already being sent.' });
    submitting.add(key);
    try {
      const run = store.get(playerId).activeRun;
      const { EventId, SessionOrMatchId } = run.session;
      try {
        await sdk.EndRoomSP(EventId, SessionOrMatchId, run.state.score, playerId);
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
      return sendJson(response, 409, { error: 'The game was updated. Reopen Sherwood Volley from Funtico.', outdated: true });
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
        const balance = await sdk.GetBalance(false);
        if (!Number.isFinite(balance?.Diamonds) || balance.Diamonds < room.fee) {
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
        state: sim.createGame(roomSeed(session.EventId), { waveLimit: sim.MATCH_WAVES })
      };
      store.update(playerId, { activeRun: run, hold: undefined });
      sendJson(response, 200, runView(run));
    } catch (error) {
      log(entryRequested ? 'join room' : 'load rooms', error);
      sendJson(response, 502, { error: entryRequested ? 'Funtico did not confirm the room entry. Check your room session before trying again.' : 'The room list could not be loaded.' });
    } finally {
      joining.delete(key);
    }
  }

  async function handle(request, response) {
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (request.headers.host !== publicHost) return sendJson(response, 403, { error: 'Use the configured game URL.' });
    const path = request.url?.split('?')[0];
    if (request.method === 'GET' && path === '/api/explorer/status') {
      return sendJson(response, 200, { ranking: true, provisionalRank: true, needsLaunch: Boolean(authenticate) });
    }
    const asset = Object.hasOwn(assets, path) ? assets[path] : undefined;
    if (request.method === 'GET' && asset) {
      try {
        const [filename, type] = asset;
        const content = await readFile(new URL(`./volley/${filename}`, import.meta.url));
        response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
        response.end(content);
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
          return sendJson(response, 400, { error: 'Open Sherwood Volley from Funtico to start a player session.' });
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
        return sendJson(response, 401, { error: 'Funtico sign-in failed. Reopen Sherwood Volley from Funtico.' });
      } finally {
        launchesInFlight--;
      }
    }

    const sessionKey = request.headers.authorization?.match(/^Bearer ([a-f\d-]{36})$/i)?.[1];
    const player = authenticate ? sessions.get(sessionKey) : localPlayer;
    if (!player) {
      return sendJson(response, 401, { error: 'Your session ended, or the game was opened somewhere else. Reopen Sherwood Volley from Funtico; your run is saved.' });
    }
    if (authenticate) {
      sessions.delete(sessionKey);
      sessions.set(sessionKey, player);
      player.expiresAt = Date.now() + sessionLifetime;
    }
    const { sdk, playerId } = player;

    if (action === 'tournaments' || action === 'hall') {
      const isTournaments = action === 'tournaments';
      try {
        const entries = isTournaments
          ? (await sdk.GetTournaments(1, 20)).map(item => ({ name: item.Name, start: item.StartDate, prize: item.PrizePoolLabel }))
          : (await sdk.GetHallOfFame(0, 1, 10)).leaderboard.map(item => ({ name: item.displayName, rank: item.rank, score: item.totalPoints }));
        return sendJson(response, 200, { entries });
      } catch (error) {
        log(`load ${action}`, error);
        return sendJson(response, 502, { error: isTournaments ? 'Funtico tournaments could not be loaded.' : 'Funtico rankings could not be loaded.' });
      }
    }

    if (action === 'rooms') {
      try {
        const rooms = await listRooms(sdk);
        const balance = typeof sdk.GetBalance === 'function' ? await sdk.GetBalance(false).catch(() => null) : null;
        return sendJson(response, 200, {
          rooms, allowPlayrEntry,
          playr: Number.isFinite(balance?.Diamonds) ? balance.Diamonds : null
        });
      } catch (error) {
        log('load rooms', error);
        return sendJson(response, 502, { error: 'The room list could not be loaded.' });
      }
    }

    if (action === 'run') return sendJson(response, 200, { run: runView(store.get(playerId).activeRun) });
    if (action === 'join') return join(request, response, player);

    const body = await readJson(request);
    if (typeof body?.runId !== 'string') {
      return sendJson(response, 400, { error: 'The run ID is invalid.' });
    }
    const { activeRun, latestResult } = store.get(playerId);
    const current = activeRun?.id === body.runId ? activeRun : undefined;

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

    if (action === 'turn') {
      if (body.rules !== sim.RULES) return sendJson(response, 409, { error: updatedMessage, outdated: true });
      if (!current) return sendJson(response, 409, { error: goneMessage, resync: true });
      const played = current.state.actions;
      const accepted = state => ({ accepted: true, turns: state.actions.length, over: state.phase === 'over', score: state.score });
      // The same shot sent again, because the first answer was lost.
      if (played.length && body.index === played.length - 1 && JSON.stringify(body.action) === JSON.stringify(played[body.index])) {
        return sendJson(response, 200, accepted(current.state));
      }
      if (isOver(current) || body.index !== played.length) {
        return sendJson(response, 409, { error: 'This run moved on. The saved position was loaded.', resync: true });
      }
      const state = sim.restore(structuredClone(current.state));
      if (!sim.apply(state, body.action)) return sendJson(response, 400, { error: 'This move is not allowed.', resync: true });
      // A shot counts only once it is saved, so it cannot be taken back.
      store.update(playerId, { activeRun: { ...current, state } });
      return sendJson(response, 200, accepted(state));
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

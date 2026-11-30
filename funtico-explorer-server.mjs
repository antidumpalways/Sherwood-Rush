import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const host = '127.0.0.1';
const port = 4174;
const origin = `http://${host}:${port}`;
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/game.js': ['game.js', 'text/javascript; charset=utf-8'],
  '/sherwood.svg': ['sherwood.svg', 'image/svg+xml'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8']
};
// A round lasts 60 seconds. The rest of the window covers slow connections.
const runLockMs = 2 * 60 * 1000;
// Applies after Funtico fails to confirm a free entry or a score.
const retryLockMs = 60 * 1000;

function isBusy(player) {
  return Boolean(player.joining) || Date.now() < (player.activeRun?.lockedUntil ?? 0);
}

function activeRunMessage(player) {
  const waitMs = (player.activeRun?.lockedUntil ?? 0) - Date.now();
  const minutes = Math.max(1, Math.ceil(waitMs / 60_000));
  const nextStep = waitMs === Infinity
    ? 'check your room history on Funtico'
    : `reopen Sherwood Rush from Funtico in about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  return `You already have an active run. Finish it in the original tab, or ${nextStep}.`;
}

function sendJson(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

async function readJson(request, maxLength = 1024) {
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    body += chunk;
    if (body.length > maxLength) return null;
  }
  try {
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
  publicOrigin = origin, authenticate, allowPlayrEntry = process.env.FUNTICO_ALLOW_PLAYR_ENTRY === 'true'
} = {}) {
  const publicHost = new URL(publicOrigin).host;
  const localPlayer = { sdk, playerId };
  const sessions = new Map();
  let launchesInFlight = 0;
  const sessionLifetime = 2 * 60 * 60 * 1000;
  const maxSessions = 32;

  return createServer(async (request, response) => {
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
        const content = await readFile(new URL(`./zero60/${filename}`, import.meta.url));
        response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
        response.end(content);
      } catch {
        sendJson(response, 404, { error: 'Game files could not be loaded.' });
      }
      return;
    }

    const isJoin = path === '/api/explorer/join';
    const isRooms = path === '/api/explorer/rooms';
    const isTournaments = path === '/api/explorer/tournaments';
    const isHall = path === '/api/explorer/hall';
    const isFinish = path === '/api/explorer/finish';
    const isRank = path === '/api/explorer/rank';
    const isLaunch = path === '/api/explorer/launch' && Boolean(authenticate);
    if (request.method !== 'POST' || (!isJoin && !isRooms && !isTournaments && !isHall && !isFinish && !isRank && !isLaunch)) return sendJson(response, 404, { error: 'This game feature is unavailable.' });
    if (request.headers.origin !== publicOrigin || request.headers['content-type'] !== 'application/json') {
      return sendJson(response, 403, { error: 'Open the game page to use Explorer.' });
    }
    if (authenticate) {
      const now = Date.now();
      for (const [key, session] of sessions) {
        if (session.expiresAt <= now) sessions.delete(key);
      }
    }
    if (isLaunch) {
      if (sessions.size + launchesInFlight >= maxSessions) {
        return sendJson(response, 503, { error: 'Explorer is at capacity. Try again shortly.' });
      }
      launchesInFlight++;
      try {
        const body = await readJson(request, 16_384);
        if (typeof body?.token !== 'string' || !body.token) {
          return sendJson(response, 400, { error: 'Open Sherwood Rush from Funtico to start a player session.' });
        }
        const player = await authenticate(body.token);
        for (const [key, previous] of sessions) {
          if (previous.playerId !== player.playerId) continue;
          if (isBusy(previous)) {
            return sendJson(response, 409, { error: activeRunMessage(previous) });
          }
          sessions.delete(key);
        }
        const sessionKey = randomUUID();
        sessions.set(sessionKey, { ...player, expiresAt: Date.now() + sessionLifetime });
        return sendJson(response, 200, { sessionKey });
      } catch {
        return sendJson(response, 401, { error: 'Funtico sign-in failed. Reopen Sherwood Rush from Funtico.' });
      } finally {
        launchesInFlight--;
      }
    }

    const sessionKey = request.headers.authorization?.match(/^Bearer ([a-f\d-]{36})$/i)?.[1];
    const player = authenticate ? sessions.get(sessionKey) : localPlayer;
    if (!player) {
      return sendJson(response, 401, { error: 'Your Explorer session has ended. Reopen Sherwood Rush from Funtico.' });
    }
    const { sdk, playerId } = player;

    if (isTournaments || isHall) {
      try {
        const entries = isTournaments
          ? (await sdk.GetTournaments(1, 20)).map(item => ({ name: item.Name, start: item.StartDate, prize: item.PrizePoolLabel }))
          : (await sdk.GetHallOfFame(0, 1, 10)).leaderboard.map(item => ({ name: item.displayName, rank: item.rank, score: item.totalPoints }));
        return sendJson(response, 200, { entries });
      } catch {
        return sendJson(response, 502, { error: isTournaments ? 'Funtico tournaments could not be loaded.' : 'Funtico rankings could not be loaded.' });
      }
    }

    if (isRooms) {
      try {
        const rooms = await listRooms(sdk);
        const balance = typeof sdk.GetBalance === 'function' ? await sdk.GetBalance(false).catch(() => null) : null;
        return sendJson(response, 200, {
          rooms, allowPlayrEntry,
          playr: Number.isFinite(balance?.Diamonds) ? balance.Diamonds : null
        });
      } catch {
        return sendJson(response, 502, { error: 'The room list could not be loaded.' });
      }
    }

    if (isJoin) {
      const entry = await readJson(request).catch(() => null);
      if (typeof entry?.roomId !== 'string' || !entry.roomId) {
        return sendJson(response, 400, { error: 'Choose an Explorer room first.' });
      }
      if (isBusy(player)) return sendJson(response, 409, { error: 'An Explorer run is already active or awaiting confirmation.' });
      player.joining = true;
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
        const activeRun = { id: randomUUID(), status: 'joining', lockedUntil: Infinity };
        player.activeRun = activeRun;
        entryRequested = true;
        let session;
        try {
          session = await sdk.JoinRoom(room.id, room.method === 'voucher');
          if (!session?.EventId || !session?.SessionOrMatchId) throw new Error('Incomplete session');
        } catch (error) {
          // An unconfirmed paid entry stays locked so it cannot be charged twice.
          if (room.method === 'free') activeRun.lockedUntil = Date.now() + retryLockMs;
          throw error;
        }
        Object.assign(activeRun, { session, status: 'playing', lockedUntil: Date.now() + runLockMs });
        sendJson(response, 200, { runId: activeRun.id });
      } catch {
        sendJson(response, 502, { error: entryRequested ? 'Funtico did not confirm the room entry. Check your room session before trying again.' : 'The room list could not be loaded.' });
      } finally {
        player.joining = false;
      }
      return;
    }

    let body;
    try {
      body = await readJson(request);
    } catch {
      return sendJson(response, 400, { error: 'The run result could not be read.' });
    }
    if (typeof body?.runId !== 'string') {
      return sendJson(response, 400, { error: 'The run ID is invalid.' });
    }
    const { activeRun, latestResult } = player;
    if (isRank) {
      const completedRun = latestResult;
      if (completedRun?.id !== body.runId) {
        return sendJson(response, 409, { error: 'This run is no longer available here. Check your Funtico room history.' });
      }
      if (['pending', 'unavailable'].includes(completedRun.result.ranking)) {
        const ranking = await readRank(sdk, completedRun.session);
        if (['pending', 'unavailable'].includes(completedRun.result.ranking)) {
          Object.assign(completedRun.result, ranking);
        }
      }
      return sendJson(response, 200, completedRun.result);
    }
    if (!Number.isSafeInteger(body.score) || body.score < 0) {
      return sendJson(response, 400, { error: 'The run result is invalid.' });
    }
    if (latestResult?.id === body.runId) return sendJson(response, 200, latestResult.result);
    if (activeRun?.id !== body.runId || activeRun.status !== 'playing') {
      return sendJson(response, 409, { error: 'The run is unavailable or its score is already being processed.' });
    }

    Object.assign(activeRun, { status: 'submitting', lockedUntil: Infinity });
    const { EventId, SessionOrMatchId } = activeRun.session;
    try {
      await sdk.EndRoomSP(EventId, SessionOrMatchId, body.score, playerId);
    } catch {
      activeRun.lockedUntil = Date.now() + retryLockMs;
      return sendJson(response, 502, { error: 'Funtico did not confirm the score. Check your room history before trying again.' });
    }
    const result = { submitted: true, ...await readRank(sdk, activeRun.session) };
    player.latestResult = { id: activeRun.id, session: activeRun.session, result };
    // A newer run may have replaced this one while its score was being sent.
    if (player.activeRun === activeRun) player.activeRun = undefined;
    sendJson(response, 200, result);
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

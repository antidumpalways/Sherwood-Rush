import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const host = '127.0.0.1';
const port = 4174;
const origin = `http://${host}:${port}`;
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/game.js': ['game.js', 'text/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8']
};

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

export function createExplorerServer(sdk, playerId, { publicOrigin = origin, authenticate } = {}) {
  const publicHost = new URL(publicOrigin).host;
  const localPlayer = { sdk, playerId };
  const sessions = new Map();
  let launchesInFlight = 0;
  const sessionLifetime = 2 * 60 * 60 * 1000;
  const maxSessions = 32;

  return createServer(async (request, response) => {
    response.setHeader('Referrer-Policy', 'no-referrer');
    if (request.headers.host !== publicHost) return sendJson(response, 403, { error: 'Gunakan alamat server game yang dikonfigurasi.' });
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
        sendJson(response, 404, { error: 'File game lokal tidak ditemukan.' });
      }
      return;
    }

    const isJoin = path === '/api/explorer/join';
    const isFinish = path === '/api/explorer/finish';
    const isRank = path === '/api/explorer/rank';
    const isLaunch = path === '/api/explorer/launch' && Boolean(authenticate);
    if (request.method !== 'POST' || (!isJoin && !isFinish && !isRank && !isLaunch)) return sendJson(response, 404, { error: 'Halaman tidak ditemukan.' });
    if (request.headers.origin !== publicOrigin || request.headers['content-type'] !== 'application/json') {
      return sendJson(response, 403, { error: 'Permintaan harus berasal dari halaman game.' });
    }
    if (authenticate) {
      const now = Date.now();
      for (const [key, session] of sessions) {
        if (session.expiresAt <= now) sessions.delete(key);
      }
    }
    if (isLaunch) {
      if (sessions.size + launchesInFlight >= maxSessions) {
        return sendJson(response, 503, { error: 'Server uji sedang penuh. Coba lagi nanti.' });
      }
      launchesInFlight++;
      try {
        const body = await readJson(request, 16_384);
        if (typeof body?.token !== 'string' || !body.token) {
          return sendJson(response, 400, { error: 'Sesi Funtico tidak tersedia. Buka game dari Funtico staging.' });
        }
        const player = await authenticate(body.token);
        for (const [key, previous] of sessions) {
          if (previous.playerId !== player.playerId) continue;
          if (previous.joining || previous.activeRun) {
            return sendJson(response, 409, { error: 'Akun ini masih punya ronde aktif. Selesaikan dari tab sebelumnya.' });
          }
          sessions.delete(key);
        }
        const sessionKey = randomUUID();
        sessions.set(sessionKey, { ...player, expiresAt: Date.now() + sessionLifetime });
        return sendJson(response, 200, { sessionKey });
      } catch {
        return sendJson(response, 401, { error: 'Login staging gagal. Buka kembali game dari Funtico.' });
      } finally {
        launchesInFlight--;
      }
    }

    const sessionKey = request.headers.authorization?.match(/^Bearer ([a-f\d-]{36})$/i)?.[1];
    const player = authenticate ? sessions.get(sessionKey) : localPlayer;
    if (!player) {
      return sendJson(response, 401, { error: 'Sesi uji berakhir. Buka kembali game dari Funtico staging.' });
    }
    const { sdk, playerId } = player;

    if (isJoin) {
      if (player.joining || player.activeRun) return sendJson(response, 409, { error: 'Satu sesi Explorer masih aktif atau belum terkonfirmasi.' });
      player.joining = true;
      try {
        const rooms = await sdk.GetRooms();
        const room = rooms.find(room => room.Name === 'Explorer' && room.IsFree === true && room.Guid);
        if (!room) return sendJson(response, 404, { error: 'Room Explorer gratis tidak ditemukan.' });
        const activeRun = { id: randomUUID(), status: 'joining' };
        player.activeRun = activeRun;
        const session = await sdk.JoinRoom(room.Guid, false);
        if (!session?.EventId || !session?.SessionOrMatchId) throw new Error('Incomplete session');
        Object.assign(activeRun, { session, status: 'playing' });
        sendJson(response, 200, { runId: activeRun.id });
      } catch {
        sendJson(response, 502, { error: player.activeRun ? 'Join Explorer belum terkonfirmasi. Cek sesi di staging sebelum mencoba lagi.' : 'Daftar room staging gagal dimuat.' });
      } finally {
        player.joining = false;
      }
      return;
    }

    let body;
    try {
      body = await readJson(request);
    } catch {
      return sendJson(response, 400, { error: 'Hasil ronde tidak terbaca.' });
    }
    if (typeof body?.runId !== 'string') {
      return sendJson(response, 400, { error: 'ID ronde tidak valid.' });
    }
    const { activeRun, latestResult } = player;
    if (isRank) {
      const completedRun = latestResult;
      if (completedRun?.id !== body.runId) {
        return sendJson(response, 409, { error: 'Hasil ronde ini tidak tersedia di server lokal.' });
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
      return sendJson(response, 400, { error: 'Hasil ronde tidak valid.' });
    }
    if (latestResult?.id === body.runId) return sendJson(response, 200, latestResult.result);
    if (activeRun?.id !== body.runId || activeRun.status !== 'playing') {
      return sendJson(response, 409, { error: 'Sesi tidak tersedia atau skor sudah diproses.' });
    }

    activeRun.status = 'submitting';
    const { EventId, SessionOrMatchId } = activeRun.session;
    try {
      await sdk.EndRoomSP(EventId, SessionOrMatchId, body.score, playerId);
    } catch {
      return sendJson(response, 502, { error: 'Penerimaan skor belum terkonfirmasi. Cek hasil di staging sebelum mencoba lagi.' });
    }
    const result = { submitted: true, ...await readRank(sdk, activeRun.session) };
    player.latestResult = { id: activeRun.id, session: activeRun.session, result };
    player.activeRun = undefined;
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

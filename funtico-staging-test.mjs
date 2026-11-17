import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

const sdkUrl = 'https://raw.githubusercontent.com/pillarex/FunticoJSSDK/e39fcc6025f9c89c20f4512cb8d02153ed726673/dist/funtico-sdk.mjs';

let phase = 'menyiapkan tes';
let lastHttpStatus;

function checkToken(token) {
  const parts = token.split('.');
  let claims;
  try {
    if (parts.length !== 3 || !parts.every(part => /^[\w-]+$/.test(part))) throw new Error();
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new Error('User token tidak terbaca sebagai JWT. Salin token lengkap dari menu Tim.');
  }
  if (typeof claims?.exp === 'number' && claims.exp * 1000 <= Date.now()) {
    throw new Error('User token sudah kedaluwarsa. Buat token baru dari menu Tim.');
  }
}

try {
  if (Number(process.versions.node.split('.')[0]) < 20) {
    throw new Error('Gunakan Node.js 20 atau lebih baru.');
  }

  const sdkOnly = process.argv.includes('--check-sdk');
  const listRooms = process.argv.includes('--list-rooms');
  const roomHistory = process.argv.includes('--room-history');
  const rankArg = process.argv.indexOf('--room-rank');
  const rankScore = rankArg === -1 ? null : process.argv[rankArg + 1];
  if (rankArg !== -1 && (!/^\d+$/.test(rankScore ?? '') || !Number.isSafeInteger(Number(rankScore)))) {
    throw new Error('Masukkan skor tanpa titik, misalnya --room-rank 1206.');
  }
  const playExplorer = process.argv.includes('--play-explorer');
  if (!sdkOnly && (!process.stdin.isTTY || !process.stdout.isTTY)) {
    throw new Error('Buka tes dari terminal interaktif.');
  }

  phase = 'memuat Raw JS SDK';
  const response = await fetch(sdkUrl, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`GitHub HTTP ${response.status}`);
  const source = Buffer.from(await response.arrayBuffer()).toString('base64');
  const { FunticoClient, FunticoEnvironment } = await import(`data:text/javascript;base64,${source}`);
  if (typeof FunticoClient !== 'function' || FunticoEnvironment?.STAGING === undefined) {
    throw new Error('Build SDK tidak memiliki FunticoClient atau environment STAGING.');
  }
  console.log('OK: Raw JS SDK berhasil dimuat.');

  if (!sdkOnly) {
    phase = 'membaca kredensial';
    const output = new Writable({
      write(_chunk, _encoding, callback) { callback(); }
    });
    const terminal = createInterface({ input: process.stdin, output, terminal: true });
    terminal.on('SIGINT', () => {
      console.log('\nTes dibatalkan.');
      process.exit(130);
    });

    async function readCredential(label) {
      process.stdout.write(`${label} (input tersembunyi): `);
      const value = (await terminal.question('')).trim();
      process.stdout.write('\n');
      if (!value) throw new Error('Semua kredensial wajib diisi.');
      return value;
    }

    let credentials;
    try {
      credentials = {
        publicGameKey: await readCredential('Public key'),
        privateGameKey: await readCredential('Private key'),
        userToken: await readCredential('User token staging')
      };
    } finally {
      terminal.close();
    }

    checkToken(credentials.userToken);
    const client = new FunticoClient();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, options) => {
      lastHttpStatus = undefined;
      const result = await originalFetch(input, { ...options, signal: AbortSignal.timeout(15_000) });
      lastHttpStatus = result.status;
      return result;
    };
    const deadline = setTimeout(() => {
      console.error(`Gagal saat ${phase}: melewati batas waktu 45 detik.`);
      process.exit(1);
    }, 45_000);
    try {
      phase = 'menyiapkan key staging';
      await client.init({
        env: FunticoEnvironment.STAGING,
        publicGameKey: credentials.publicGameKey,
        privateGameKey: credentials.privateGameKey
      });
      phase = 'login ke staging';
      await client.login(credentials.userToken);
      if (!client.sdk.getUserToken()) throw new Error('Game JWT kosong');
      console.log('OK: login ke Funtico staging.');

      phase = 'membaca profil';
      const profile = await client.refreshUserData(false);
      if (!profile || typeof profile !== 'object') throw new Error('Profil kosong.');
      console.log('OK: profil terbaca.', profile.PlatformId == null ? '' : `Platform ID: ${profile.PlatformId}`);

      phase = 'membaca saldo';
      const balance = await client.refreshBalance(false);
      if (!balance || typeof balance !== 'object') throw new Error('Saldo kosong.');
      console.log('OK: saldo terbaca.', typeof balance.Coins === 'number' ? `Coins: ${balance.Coins}` : '');

      if (roomHistory || rankScore !== null) {
        phase = 'membaca riwayat room';
        const history = await client.sdk.GetHistory(1, 'singleplayer', 10).catch(error => {
          if (lastHttpStatus !== 400) throw error;
          console.log('Filter singleplayer ditolak. Mencoba riwayat tanpa filter.');
          return client.sdk.GetHistory(1);
        });
        const sessions = history?.data?.game_sessions;
        if (!Array.isArray(sessions)) throw new Error('Format riwayat room tidak sesuai');
        const selected = rankScore === null ? sessions : sessions.filter(session => session.score === Number(rankScore));
        console.log(`OK: ${selected.length} ronde cocok dari ${sessions.length} ronde terbaru di Funtico staging.`);
        for (const session of selected) {
          const score = Number.isFinite(session.score) ? session.score.toLocaleString('id-ID') : '—';
          const timestamp = session.scored_at ?? session.started_at;
          const date = typeof timestamp === 'string' && Number.isFinite(Date.parse(timestamp))
            ? new Date(timestamp).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB'
            : 'waktu tidak tersedia';
          const status = session.distributed_at
            ? 'distribusi tercatat'
            : session.scored_at ? 'skor tercatat, distribusi belum tercatat' : 'waktu pencatatan skor belum tersedia';
          console.log(`- Skor ${score} | ${date} | ${status}`);
          if (rankScore === null) continue;
          if (!session.event_id || !session.id) {
            console.log('  Leaderboard: riwayat tidak memuat ID ronde.');
            continue;
          }
          phase = 'membaca leaderboard dari riwayat';
          const { readRank } = await import('./funtico-explorer-server.mjs');
          const result = await readRank(client.sdk, {
            EventId: session.event_id,
            SessionOrMatchId: session.id
          });
          const label = {
            pending: 'menunggu finalisasi',
            ready: 'final',
            closed: 'room ditutup tanpa hasil',
            unavailable: 'gagal dimuat'
          }[result.ranking];
          const place = result.rank === null ? '' : ` | posisi #${result.rank}`;
          console.log(`  Leaderboard: ${label}${place}.`);
        }
      }

      if (playExplorer) {
        phase = 'membuka game lokal';
        const { serveExplorer } = await import('./funtico-explorer-server.mjs');
        await serveExplorer(client.sdk, profile.UserId);
      }

      if (listRooms) {
        phase = 'membaca daftar room';
        const rooms = await client.sdk.GetRooms();
        if (!Array.isArray(rooms)) throw new Error('Daftar room bukan array');
        console.log(`OK: ${rooms.length} room staging ditemukan.`);
        for (const room of rooms) {
          const name = typeof room.Name === 'string' ? room.Name.replace(/[\x00-\x1f\x7f]/g, ' ') : 'Room';
          const fee = room.IsFree === true
            ? 'gratis'
            : typeof room.EntryFee === 'number' ? `biaya masuk: ${room.EntryFee}` : 'biaya masuk belum diketahui';
          console.log(`- ${name} | ${fee}`);
        }
      }
    } finally {
      if (phase !== 'membuka game lokal') globalThis.fetch = originalFetch;
      clearTimeout(deadline);
    }
  }
} catch (error) {
  const message = String(error?.message ?? '');
  const networkCode = String(error?.cause?.code ?? error?.code ?? '');
  let detail = 'terjadi kesalahan sebelum ada respons HTTP';
  if (phase === 'menyiapkan tes' || phase === 'membaca kredensial') {
    detail = message;
  } else if (phase === 'menyiapkan key staging' && message.startsWith('Invalid FunticoConfig:')) {
    detail = 'format key ditolak SDK. Pastikan public key dan private key terpisah dan tidak tertukar';
  } else if (message === 'Game JWT kosong') {
    detail = `HTTP ${lastHttpStatus}, tetapi server tidak mengembalikan game JWT`;
  } else if (message === 'Daftar room bukan array') {
    detail = 'format daftar room dari Funtico tidak sesuai';
  } else if (message === 'Format riwayat room tidak sesuai') {
    detail = 'format riwayat room dari Funtico tidak sesuai';
  } else if (message === 'Funtico user ID missing') {
    detail = 'profil Funtico tidak berisi ID untuk pengiriman skor';
  } else if (networkCode === 'EADDRINUSE') {
    detail = 'port 4174 sudah dipakai. Tutup server tes sebelumnya';
  } else if (phase === 'login ke staging' && lastHttpStatus === 401 &&
    message.trim() === 'Funtico Authentication failed: Wrong API Key.') {
    detail = 'HTTP 401 (Wrong API Key). Funtico staging menolak public key';
  } else if (lastHttpStatus !== undefined) {
    detail = `server merespons HTTP ${lastHttpStatus}`;
  } else if (/^GitHub HTTP \d{3}$/.test(message)) {
    detail = message;
  } else if (error?.name === 'TimeoutError') {
    detail = 'koneksi melebihi batas waktu';
  } else if (/^(?:E[A-Z0-9_]+|UND_ERR_[A-Z0-9_]+|CERT_[A-Z0-9_]+|UNABLE_TO_[A-Z0-9_]+|DEPTH_ZERO_SELF_SIGNED_CERT|SELF_SIGNED_CERT_IN_CHAIN)$/.test(networkCode)) {
    detail = `koneksi gagal (${networkCode})`;
  }
  console.error(`Gagal saat ${phase}: ${detail}.`);
  process.exitCode = 1;
}

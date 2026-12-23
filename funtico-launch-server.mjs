import { fileURLToPath } from 'node:url';
import { createExplorerServer } from './funtico-explorer-server.mjs';
import { funticoSettings } from './funtico-env.mjs';

const sdkUrl = 'https://raw.githubusercontent.com/pillarex/FunticoJSSDK/e39fcc6025f9c89c20f4512cb8d02153ed726673/dist/funtico-sdk.mjs';
const shopSdkUrl = 'https://raw.githubusercontent.com/pillarex/FunticoJSSDK/ac9af53282e672ece7089d4af73e2533c7972d5c/dist/funtico-sdk.mjs';

let phase = 'validasi konfigurasi';
try {
  const publicGameKey = process.env.FUNTICO_PUBLIC_GAME_KEY?.trim();
  const privateGameKey = process.env.FUNTICO_PRIVATE_GAME_KEY?.trim();
  if (!publicGameKey || !privateGameKey) throw new Error('Isi FUNTICO_PUBLIC_GAME_KEY dan FUNTICO_PRIVATE_GAME_KEY di proses server.');

  const settings = funticoSettings();

  const listenHost = process.env.HOST || '127.0.0.1';
  const listenPort = Number(process.env.PORT || 4174);
  if (!Number.isInteger(listenPort) || listenPort < 1 || listenPort > 65535) throw new Error('PORT harus antara 1 dan 65535.');
  const loopbackOrigin = `http://127.0.0.1:${listenPort}`;
  const publicUrl = new URL(process.env.PUBLIC_ORIGIN || loopbackOrigin);
  if (publicUrl.href !== `${publicUrl.origin}/` ||
    (publicUrl.protocol !== 'https:' && (publicUrl.origin !== loopbackOrigin || listenHost !== '127.0.0.1'))) {
    throw new Error('PUBLIC_ORIGIN harus berupa origin HTTPS. HTTP hanya untuk uji lokal di 127.0.0.1.');
  }

  const maxSessions = Number(process.env.MAX_SESSIONS || 5000);
  if (!Number.isInteger(maxSessions) || maxSessions < 1) throw new Error('MAX_SESSIONS harus bilangan bulat positif.');
  // Unfinished room runs are saved here. It must persist across restarts and deploys.
  const dataDir = process.env.DATA_DIR || fileURLToPath(new URL('./data', import.meta.url));

  phase = 'memuat Raw JS SDK';
  const bundle = await fetch(sdkUrl, { signal: AbortSignal.timeout(20_000) });
  if (!bundle.ok) throw new Error('SDK download failed');
  const source = Buffer.from(await bundle.arrayBuffer()).toString('base64');
  const { FunticoSDK, FunticoEnvironment } = await import(`data:text/javascript;base64,${source}`);
  const config = { env: settings.production ? FunticoEnvironment.PROD : FunticoEnvironment.STAGING, publicGameKey, privateGameKey };
  await new FunticoSDK().Initialize(config);

  // Inventory and purchases need a newer SDK. It is used for those only, so sign-in and scores stay as tested.
  let ShopSDK = null;
  try {
    const shop = await fetch(shopSdkUrl, { signal: AbortSignal.timeout(20_000) });
    if (!shop.ok) throw new Error('download failed');
    const code = Buffer.from(await shop.arrayBuffer()).toString('base64');
    ({ FunticoSDK: ShopSDK } = await import(`data:text/javascript;base64,${code}`));
  } catch {
    console.error('The shop SDK could not be loaded; bought looks are off.');
  }

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, options) => originalFetch(input, {
    ...options, signal: options?.signal ?? AbortSignal.timeout(15_000)
  });

  phase = 'membuka server';
  const server = createExplorerServer(null, null, {
    publicOrigin: publicUrl.origin,
    siteLinks: settings.siteLinks,
    // Keeps room seeds the same across restarts without exposing the key.
    seedSecret: privateGameKey,
    dataDir,
    maxSessions,
    async authenticate(token) {
      const sdk = new FunticoSDK();
      await sdk.Initialize({ ...config, userToken: token });
      if (!sdk.getUserToken()) throw new Error('Missing game session');
      const user = await sdk.GetUserData();
      if (user?.UserId == null) throw new Error('Missing game user');
      // Only fields meant as a public name are shown on the daily board.
      const name = [user.UserName, user.Username, user.DisplayName, user.NickName].find(value => typeof value === 'string' && value.trim());
      let opened;
      const shop = ShopSDK && (() => opened ??= (async () => {
        const client = new ShopSDK();
        await client.Initialize({ ...config, userToken: token });
        return client;
      })().catch(error => { opened = undefined; throw error; }));
      return { sdk, playerId: user.UserId, name, shop };
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, listenHost, resolve);
  });
  console.log(`Sherwood Ambush ${settings.name} siap di ${publicUrl.origin}/`);
} catch (error) {
  const detail = phase === 'validasi konfigurasi'
    ? error instanceof TypeError ? 'PUBLIC_ORIGIN tidak valid.' : error.message
    : error.code === 'EADDRINUSE' ? 'Port sudah dipakai.' : 'Periksa koneksi dan konfigurasi server.';
  console.error(`Gagal saat ${phase}. ${detail}`);
  process.exitCode = 1;
}

// Which Funtico the server talks to. Staging unless FUNTICO_ENV says production.
export function funticoSettings(env = process.env) {
  const name = env.FUNTICO_ENV?.trim() || 'staging';
  // A typo must not fall through: the SDK treats any unknown value as production.
  if (name !== 'staging' && name !== 'production') throw new Error('FUNTICO_ENV harus "staging" atau "production".');
  const slug = env.FUNTICO_GAME_SLUG?.trim() || 'sherwood-ambush';
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error('FUNTICO_GAME_SLUG hanya huruf kecil, angka, dan tanda hubung.');
  const production = name === 'production';
  // On staging the page keeps its own links. On production both lead to the game's Funtico page.
  const page = `https://funtico.com/games/${slug}/`;
  return { name, production, siteLinks: production ? { signIn: page, back: page } : null };
}

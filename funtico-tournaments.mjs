// Funtico's special tournaments: what a player may enter, and the calls that enter one.
// Funtico charges the entry inside JoinTournament; this server never takes money itself.

// EntryFeeType in the SDK.
const TICO = 2;
const FREE = 5;
const ITEM = 6;
const TICKETS = { 3: 'semi-final ticket', 4: 'final ticket', 7: 'private ticket' };

// How this player would pay, or nulls when this game cannot take that kind of entry.
function entry(item) {
  if (item.HavePassword) return { method: null, fee: null };
  const type = item.EntryFeeType;
  const fee = Number(item.EntryFee) || 0;
  if (type === FREE || (fee <= 0 && type !== ITEM)) return { method: 'free', fee: 0 };
  if (type === TICO) return { method: 'token', fee };
  if (TICKETS[type]) return { method: 'ticket', fee, ticket: TICKETS[type], type };
  return { method: null, fee: null };
}

// Running and coming tournaments; finished ones are left out. Only a running one can be entered.
export async function listTournaments(sdk, now = Date.now()) {
  const items = await sdk.GetTournaments(1, 50);
  return items.filter(item => typeof item.Id === 'string' && item.Id && typeof item.Name === 'string')
    .map(item => {
      const start = Date.parse(item.StartDate ?? '');
      const end = Date.parse(item.EndDate ?? '');
      const { type, ...terms } = entry(item);
      return {
        id: item.Id, name: item.Name, start: item.StartDate ?? null, end: item.EndDate ?? null,
        prize: item.PrizePoolLabel ?? '', open: !(start > now) && !(end <= now), finished: end <= now,
        ...terms, ...(type ? { type } : {})
      };
    })
    .filter(item => !item.finished);
}

// The player's own place, asked for after a result.
export async function tournamentRank(sdk, session) {
  try {
    const board = await sdk.GetTournamentLeaderboard(session.tournamentId);
    const place = Number(board.CurrentPlayer?.Place);
    return Number.isSafeInteger(place) && place > 0
      ? { rank: place, ranking: 'ready' }
      : { rank: null, ranking: 'pending' };
  } catch {
    return { rank: null, ranking: 'unavailable' };
  }
}

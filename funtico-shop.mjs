// Looks that are sold or granted by Funtico. The product key and the item id are the look's own id.
// Funtico charges the player inside Purchase; this server never takes money itself.
export const SOLD = ['cloak_santa', 'cloak_reindeer', 'bow_candy', 'cloak_snowman', 'bow_ginger',
  'cloak_raven', 'bow_dragon', 'banner_lion', 'place_frozen', 'place_village'];
export const GRANTED = [...SOLD, 'cloak_ice', 'trail_snow', 'cloak_forest', 'cloak_guard', 'trail_phoenix'];

const settled = new Set(['Delivered', 'Failed', 'Refunded', 'NeedsAttention']);
const guid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

// owned is null when Funtico could not be asked, so the page keeps what it last knew.
export async function readShop(sdk, log) {
  let owned = null;
  const products = {};
  try {
    const inventory = await sdk.GetInventory(false);
    owned = GRANTED.filter(id => (inventory.Items ?? []).some(item => item.GameItemId === id && !item.IsShard && item.Count > 0));
  } catch (error) {
    log('load inventory', error);
  }
  try {
    const shop = await sdk.GetPurchaseProducts();
    for (const product of shop.Products ?? []) {
      if (!SOLD.includes(product.Key)) continue;
      products[product.Key] = { price: product.Price, currency: product.Currency, available: product.Available === true && Boolean(product.Price) };
    }
  } catch (error) {
    log('load shop', error);
    // Told apart from an empty shop, so the page can say so and ask again.
    return { owned, products, failed: true };
  }
  return { owned, products };
}

// The same purchaseId never charges twice, so the page sends it again after a lost answer.
export async function buyLook(sdk, { key, purchaseId, price }, log, wait = ms => new Promise(resolve => setTimeout(resolve, ms))) {
  if (!SOLD.includes(key) || !guid.test(purchaseId ?? '')) return { status: 400, body: { error: 'Choose a look first.' } };
  const { owned, products } = await readShop(sdk, log);
  if (owned?.includes(key)) return { status: 200, body: { result: 'Delivered' } };
  const product = products[key];
  if (!product?.available) return { status: 409, body: { error: 'This look cannot be bought right now.' } };
  // The player confirmed a price; a different one needs a new confirmation.
  if (product.price !== price) return { status: 409, body: { error: 'The price changed. Check it and buy again.' } };
  try {
    let purchase = await sdk.Purchase(key, purchaseId);
    for (let tries = 0; tries < 4 && !settled.has(purchase.Status); tries += 1) {
      await wait(1000);
      purchase = await sdk.GetPurchase(purchase.PurchaseId);
    }
    return { status: 200, body: { result: purchase.Status, reason: purchase.FailureReason ?? null } };
  } catch (error) {
    log('buy look', error);
    // Unknown whether it went through: the page keeps the id and asks again.
    const unsure = !error?.Code || ['PaymentPending', 'Unknown'].includes(error.Code);
    const short = error?.Code === 'InsufficientFunds';
    return { status: 502, body: { error: short ? 'Not enough balance for this look.' : unsure ? 'Funtico has not confirmed the purchase yet. Press buy again; you are not charged twice.' : 'Funtico refused the purchase.', unsure } };
  }
}

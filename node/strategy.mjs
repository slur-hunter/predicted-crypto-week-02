// Funding naked short, gross25. Pure functions, no I/O.
// Signal (lab week02): trailing mean funding, short the 2 highest,
// rebalance daily. Directional short beta with funding selection;
// regime caveat recorded in leader-study.md.
// Perp universe verified on venue 2026-12-29: only these five of the
// lab universe list a HYPERLIQUID perp; ADA/LINK/AVAX are spot-only.
export const UNIVERSE = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE'];
// Venue qty increments (GET /v1/instruments): orders off-step are
// refused 422 qty_increment, so sizes floor to the step.
export const QTY_INCREMENT = {
  'BTC-PERP.HYPERLIQUID': 0.00001,
  'ETH-PERP.HYPERLIQUID': 0.0001,
  'SOL-PERP.HYPERLIQUID': 0.01,
  'XRP-PERP.HYPERLIQUID': 1,
  'DOGE-PERP.HYPERLIQUID': 1,
};
export function floorQty(symbol, qty) {
  const step = QTY_INCREMENT[symbol] || 0.000001;
  const floored = Math.floor(qty / step + 1e-9) * step;
  return Number(floored.toFixed(8));
}
export const GROSS_CAP = 0.25;
export const PER_SYMBOL_CAP = 0.125;
export const DAILY_STOP_PCT = 1.0;

export function perpSymbol(base) {
  return `${base}-PERP.HYPERLIQUID`;
}

// fundingRows: {BTC: rate8h, ...} latest trailing mean per symbol.
export function pickTargets(fundingRows, k = 2, gross = GROSS_CAP) {
  const ranked = UNIVERSE
    .filter((s) => Number.isFinite(fundingRows[s]))
    .sort((a, b) => fundingRows[b] - fundingRows[a])
    .slice(0, k)
    .filter((s) => fundingRows[s] > 0);
  const targets = {};
  for (const s of ranked) targets[perpSymbol(s)] = -gross / ranked.length;
  return targets;
}

// positions: [{symbol, qty, marketValue}] venue truth. prices: {symbol: px}
// Returns orders [{symbol, side, qty}] to move weights toward targets.
// Band: ignore deltas under 2% of equity to limit churn/fills.
export function planOrders({ positions, equity, prices, targets, flatten = false }) {
  const current = {};
  for (const p of positions) current[p.symbol] = (current[p.symbol] || 0) + p.qty;
  const symbols = new Set([...Object.keys(current), ...Object.keys(targets)]);
  const orders = [];
  for (const symbol of symbols) {
    const px = prices[symbol];
    if (!px || px <= 0) continue;
    const targetQty = flatten ? 0 : ((targets[symbol] || 0) * equity) / px;
    const delta = targetQty - (current[symbol] || 0);
    const notional = Math.abs(delta) * px;
    if (!flatten && notional < equity * 0.02) continue;
    if (flatten && Math.abs(current[symbol] || 0) * px < 1) continue;
    // Venue cap: one order opens/adds at most 25% of equity.
    const capped = Math.min(Math.abs(delta), (equity * 0.25) / px);
    if (capped * px < 10) continue;
    orders.push({
      symbol,
      side: delta > 0 ? 'buy' : 'sell',
      qty: floorQty(symbol, capped),
    });
  }
  return orders;
}

export function grossExposure(positions, equity) {
  if (!equity) return 0;
  return positions.reduce((a, p) => a + Math.abs(p.marketValue || 0), 0) / equity;
}

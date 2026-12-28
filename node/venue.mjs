// predicted.gg venue contract (crypto perps).
// Order schema facts: asset_class enum includes "crypto" for both spot
// coins and <BASE>-PERP.HYPERLIQUID; Decimal fields are strings;
// additionalProperties=false. Receipt id/status may be null even when
// the order filled — fills are proven from position movement only.
export function tagFor(commit8, seq) {
  return `mf1.${commit8}.${seq}`;
}

export function orderBody({ symbol, side, qty, commit8, seq }) {
  return {
    client_order_id: tagFor(commit8, seq),
    symbol,
    asset_class: 'crypto',
    side,
    type: 'market',
    qty: String(qty),
    time_in_force: 'day',
  };
}

export function parseReceipt(json) {
  const o = json?.order ?? json ?? {};
  return {
    id: o.id ?? null,
    clientOrderId: o.client_order_id ?? null,
    status: o.status ?? null,
  };
}

export function parseAccount(json) {
  const a = json?.account ?? json ?? {};
  const equity = Number(a.equity ?? a.total_equity ?? a.balance);
  if (!Number.isFinite(equity)) throw new Error('account shape: equity missing');
  return { equity, cash: Number(a.cash ?? a.available ?? NaN) };
}

export function parsePositions(json) {
  if (!json || !Array.isArray(json.items)) throw new Error('positions shape: items missing');
  return json.items.map((p) => {
    if (!p.symbol || p.qty == null) throw new Error('positions shape: symbol/qty missing');
    return {
      symbol: p.symbol,
      qty: Number(p.qty),
      marketValue: Number(p.market_value ?? p.marketValue ?? 0),
      assetClass: p.asset_class ?? null,
    };
  });
}

// Fill verdict from venue positions before/after one order.
export function reconcile({ symbol, side, qty, qtyBefore, qtyAfter }) {
  const moved = qtyAfter - qtyBefore;
  const expected = side === 'buy' ? qty : -qty;
  if (Math.abs(moved - expected) <= Math.max(1e-6, qty * 0.02)) return 'filled';
  if (Math.abs(moved) <= 1e-9) return 'no-fill';
  return 'partial-or-mismatch';
}

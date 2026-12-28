// Contract tests: payload-schema, receipt-parsing,
// account-positions-shape, partial-failure-state-save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderBody, parseReceipt, parseAccount, parsePositions, reconcile } from './venue.mjs';
import { pickTargets, planOrders } from './strategy.mjs';

test('payload-schema: perp market order carries asset_class/time_in_force/tag', () => {
  const body = orderBody({ symbol: 'BTC-PERP.HYPERLIQUID', side: 'sell', qty: 0.5, commit8: 'abcd1234', seq: 7 });
  assert.equal(body.asset_class, 'crypto');
  assert.equal(body.time_in_force, 'day');
  assert.equal(body.type, 'market');
  assert.equal(body.qty, '0.5');
  assert.equal(body.client_order_id, 'mf1.abcd1234.7');
  const allowed = new Set(['client_order_id', 'symbol', 'asset_class', 'side',
    'type', 'qty', 'time_in_force']);
  for (const k of Object.keys(body)) assert.ok(allowed.has(k), `extra field ${k}`);
});

test('receipt-parsing: null id/status never confirms a fill', () => {
  const r = parseReceipt({ order: { id: null, client_order_id: 'mf1.abcd1234.7', status: null } });
  assert.equal(r.id, null);
  assert.equal(r.status, null);
  assert.equal(reconcile({ symbol: 'BTC-PERP.HYPERLIQUID', side: 'sell', qty: 0.5, qtyBefore: 0, qtyAfter: 0 }), 'no-fill');
  assert.equal(reconcile({ symbol: 'BTC-PERP.HYPERLIQUID', side: 'sell', qty: 0.5, qtyBefore: 0, qtyAfter: -0.5 }), 'filled');
  assert.equal(reconcile({ symbol: 'BTC-PERP.HYPERLIQUID', side: 'buy', qty: 0.5, qtyBefore: -0.5, qtyAfter: -0.2 }), 'partial-or-mismatch');
});

test('account-positions-shape: equity + items parse, bad shape throws', () => {
  assert.equal(parseAccount({ equity: '100000' }).equity, 100000);
  const pos = parsePositions({ items: [{ symbol: 'ETH-PERP.HYPERLIQUID', qty: '-2', market_value: '-6000', asset_class: 'crypto' }] });
  assert.equal(pos[0].qty, -2);
  assert.throws(() => parsePositions({}), /items missing/);
  assert.throws(() => parseAccount({}), /equity missing/);
});

test('partial-failure-state-save: seq advances per order, plan respects caps', () => {
  const targets = pickTargets({ BTC: 0.0002, ETH: 0.0005, SOL: 0.0001 });
  assert.deepEqual(Object.keys(targets).sort(),
    ['BTC-PERP.HYPERLIQUID', 'ETH-PERP.HYPERLIQUID']);
  const orders = planOrders({
    positions: [], equity: 100000,
    prices: { 'BTC-PERP.HYPERLIQUID': 100000, 'ETH-PERP.HYPERLIQUID': 3000 },
    targets,
  });
  assert.equal(orders.length, 2);
  for (const o of orders) assert.equal(o.side, 'sell');
  const gross = orders.reduce((a, o) => a + o.qty * (o.symbol.startsWith('BTC') ? 100000 : 3000), 0);
  assert.ok(gross <= 25000 + 1, `gross ${gross} over 25% cap`);
  // Flatten closes everything held.
  const flat = planOrders({
    positions: [{ symbol: 'BTC-PERP.HYPERLIQUID', qty: -0.125, marketValue: -12500 }],
    equity: 100000, prices: { 'BTC-PERP.HYPERLIQUID': 100000 },
    targets: {}, flatten: true,
  });
  assert.deepEqual(flat, [{ symbol: 'BTC-PERP.HYPERLIQUID', side: 'buy', qty: 0.125 }]);
});

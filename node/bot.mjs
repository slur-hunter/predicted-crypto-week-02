// Tick-once bot: one invocation = one decision. Scheduled externally,
// never a daemon. Default is dry-run; --live sends orders.
// Env: PREDICTED_API_KEY, COMMIT8 (submitted commit first 8 hex),
// STATE_FILE (default ./bot-state.json), DEADLINE_ISO.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { UNIVERSE, pickTargets, planOrders, grossExposure, DAILY_STOP_PCT } from './strategy.mjs';
import { orderBody, parseReceipt, parseAccount, parsePositions, reconcile } from './venue.mjs';

const LIVE = process.argv.includes('--live');
const API = 'https://api.predicted.gg';
const DEADLINE = Date.parse(process.env.DEADLINE_ISO || '2027-01-04T21:54:00Z');
const STATE_FILE = process.env.STATE_FILE || new URL('./bot-state.json', import.meta.url).pathname;

function loadState() {
  if (existsSync(STATE_FILE)) return JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  return { seq: 0, dayKey: null, dayStartEquity: null, haltedDay: null, fills: 0 };
}
function saveState(s) { writeFileSync(STATE_FILE, JSON.stringify(s, null, 2)); }

async function venueJson(path, apiKey, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    signal: AbortSignal.timeout(20000),
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* keep text */ }
  return { status: res.status, json, text };
}

// Trailing mean funding (last 3 stamps = 24h) + last price, OKX public.
async function fundingAndPrices() {
  const funding = {}; const prices = {};
  for (const base of UNIVERSE) {
    const inst = `${base}-USDT-SWAP`;
    const fr = await fetch(
      `https://www.okx.com/api/v5/public/funding-rate-history?instId=${inst}&limit=3`,
      { signal: AbortSignal.timeout(20000) });
    const fj = await fr.json();
    const rates = (fj.data || []).map((r) => Number(r.fundingRate)).filter(Number.isFinite);
    if (rates.length) funding[base] = rates.reduce((a, b) => a + b, 0) / rates.length;
    const tr = await fetch(
      `https://www.okx.com/api/v5/market/ticker?instId=${inst}`,
      { signal: AbortSignal.timeout(20000) });
    const tj = await tr.json();
    const last = Number(tj.data?.[0]?.last);
    if (last > 0) prices[`${base}-PERP.HYPERLIQUID`] = last;
  }
  return { funding, prices };
}

async function main() {
  const state = loadState();
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10);
  const apiKey = process.env.PREDICTED_API_KEY;
  if (!apiKey) { console.log(JSON.stringify({ phase: 'error', error: 'PREDICTED_API_KEY missing' })); return; }
  const commit8 = process.env.COMMIT8;
  if (!commit8 || !/^[0-9a-f]{8}$/.test(commit8)) {
    console.log(JSON.stringify({ phase: 'error', error: 'COMMIT8 missing/invalid' })); return;
  }

  const acctRes = await venueJson('/v1/account', apiKey);
  if (acctRes.status !== 200) {
    console.log(JSON.stringify({ phase: 'error', error: `account HTTP ${acctRes.status}` })); return;
  }
  const account = parseAccount(acctRes.json);
  const posRes = await venueJson('/v1/positions', apiKey);
  if (posRes.status !== 200) {
    console.log(JSON.stringify({ phase: 'error', error: `positions HTTP ${posRes.status}` })); return;
  }
  let positions = parsePositions(posRes.json);

  if (state.dayKey !== dayKey) {
    state.dayKey = dayKey; state.dayStartEquity = account.equity;
  }
  const dayPnlPct = state.dayStartEquity
    ? (account.equity / state.dayStartEquity - 1) * 100 : 0;
  const nearClose = DEADLINE - now.getTime() <= 60 * 60 * 1000;
  const dailyStop = dayPnlPct <= -DAILY_STOP_PCT;
  if (dailyStop) state.haltedDay = dayKey;
  const flatten = nearClose || dailyStop || state.haltedDay === dayKey;

  let targets = {};
  let prices = {};
  if (!flatten) {
    try {
      const fp = await fundingAndPrices();
      targets = pickTargets(fp.funding);
      prices = fp.prices;
    } catch (e) {
      console.log(JSON.stringify({ phase: 'hold', reason: `funding-fetch: ${e.message}`, equity: account.equity }));
      saveState(state); return;
    }
  } else {
    // Flatten needs prices only for sizing; position market value suffices.
    for (const p of positions) {
      if (p.qty) prices[p.symbol] = Math.abs(p.marketValue / p.qty);
    }
  }

  const orders = planOrders({ positions, equity: account.equity, prices, targets, flatten });
  const placed = [];
  for (const order of orders) {
    state.seq += 1;
    const body = orderBody({ ...order, commit8, seq: state.seq });
    if (!LIVE) { placed.push({ ...order, tag: body.client_order_id, dryRun: true }); continue; }
    const qtyBefore = positions.find((p) => p.symbol === order.symbol)?.qty || 0;
    const res = await venueJson('/v1/orders', apiKey, {
      method: 'POST', body: JSON.stringify(body),
    });
    const receipt = parseReceipt(res.json);
    // State saved after every accepted order, before reconciliation.
    saveState(state);
    const afterRes = await venueJson('/v1/positions', apiKey);
    if (afterRes.status === 200) positions = parsePositions(afterRes.json);
    const qtyAfter = positions.find((p) => p.symbol === order.symbol)?.qty || 0;
    const verdict = reconcile({ ...order, qtyBefore, qtyAfter });
    if (verdict === 'filled') state.fills += 1;
    saveState(state);
    placed.push({
      symbol: order.symbol, side: order.side, qty: order.qty,
      tag: body.client_order_id, http: res.status,
      receiptId: receipt.id, receiptStatus: receipt.status, verdict,
    });
  }
  saveState(state);
  console.log(JSON.stringify({
    phase: flatten ? 'flatten' : 'tick', live: LIVE, equity: account.equity,
    dayPnlPct: Number(dayPnlPct.toFixed(4)),
    gross: Number(grossExposure(positions, account.equity).toFixed(4)),
    targets, orders: placed, fillsSoFar: state.fills, seq: state.seq,
  }));
}

main().catch((e) => {
  console.log(JSON.stringify({ phase: 'error', error: e.message }));
  process.exitCode = 1;
});

#!/usr/bin/env python3
"""Leg-E evidence rerun: funding naked short gross25 (lab week02).
Data pinned in ../data (Binance 4h klines + OKX funding, sha in manifest).
Model: weights at bar i earn i->i+1, turnover cost 5bp/side, perp
funding paid/received at rate8h/2 per 4h bar. Windows: 19x7d, warmup
168 bars; funding data covers last 14 windows.
Prints RESULT=<mean active window pct>."""
import json, math, os, statistics as st

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
KL = json.load(open(os.path.join(BASE, 'binance-klines.json')))
FUND = json.load(open(os.path.join(BASE, 'okx-funding.json')))
SYMS = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'LINK', 'AVAX']
GROSS, K, LB, COST_BP = 0.25, 2, 18, 5.0

px = {s: [r['c'] for r in KL[f'{s}-4h']] for s in SYMS}
ts = [r['t'] for r in KL['BTC-4h']]
n = min(len(v) for v in px.values())
px = {s: v[:n] for s, v in px.items()}; ts = ts[:n]
ret = {s: [0.0] + [px[s][i] / px[s][i-1] - 1 for i in range(1, n)] for s in SYMS}
fund = {}
for s in SYMS:
    rows = FUND[s]; j = 0; arr = []
    for t in ts:
        while j + 1 < len(rows) and rows[j+1]['t'] <= t:
            j += 1
        arr.append(rows[j]['rate'] * 0.5 if rows and rows[0]['t'] <= t else 0.0)
    fund[s] = arr

def targets(i, cache):
    if i % 6 == 0 or not cache:
        avg = {s: st.mean(fund[s][max(0, i-LB):i+1]) for s in SYMS}
        ranked = sorted(avg.items(), key=lambda kv: -kv[1])[:K]
        sel = [(s, v) for s, v in ranked if v > 0]
        cache.clear()
        for s, _ in sel:
            cache[s] = -GROSS / len(sel)
    return cache

rets = []
w = 0
while True:
    start = 168 + w * 42
    if start + 42 >= n:
        break
    eq, prev, cache = 1.0, {s: 0.0 for s in SYMS}, {}
    for i in range(start, start + 42):
        tgt = targets(i, cache)
        turn = sum(abs(tgt.get(s, 0) - prev[s]) for s in SYMS)
        pnl = sum(tgt.get(s, 0) * ret[s][i+1] - tgt.get(s, 0) * fund[s][i]
                  for s in SYMS if tgt.get(s, 0))
        eq *= 1 + pnl - turn * COST_BP / 10000
        prev = {s: tgt.get(s, 0) for s in SYMS}
    eq *= 1 - sum(abs(v) for v in prev.values()) * COST_BP / 10000
    rets.append((eq - 1) * 100)
    w += 1

active = [r for r in rets if r != 0.0]
comp = (math.prod(1 + r/100 for r in active) - 1) * 100
print(f"windows={len(rets)} active={len(active)} pos={sum(1 for r in active if r > 0)}")
print(f"comp={comp:.3f} worst={min(active):.3f} mean={st.mean(active):.3f}")
print(f"RESULT={st.mean(active):.3f}")

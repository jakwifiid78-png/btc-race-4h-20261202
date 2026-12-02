// DipSnap — a deep-dip bounce scalper for cbBTC (CBBTC/USDC, 1-minute bars).
//
// What the data says (measured on this competition's frozen 24 h dev window,
// a grinding -2.06% downtrend in which every kit baseline loses money —
// buy-and-hold -$23.94, RSI-Bollinger -$34.93, EMA-cross -$141.37):
// short, sharp sell-offs snap back fast. After a 5-minute drop of 40 bps or
// more that also leaves the price at least 50 bps under its 30-bar high, the
// median path over the next 3 bars is a bounce of roughly +12 bps — and the
// bounce is front-loaded: it peaks within about 3 bars and decays after
// that. Slow signals (EMA crosses, RSI bands, trend following) all bleed
// fees in this market; the snap-back is the one repeatable edge.
//
// So DipSnap does exactly one thing, patiently:
//   - FLAT: when the last 5 bars fell at least 40 bps and the close sits at
//     least 50 bps below the highest close of the 30 bars before it, buy
//     $300 (30% of the $1,000 start). A shallower dip (36-40 bps) buys $150.
//     The distance-from-high filter keeps it out of slow stair-step declines
//     where each small dip is just the next leg down.
//   - HOLDING: sell everything on the third bar after the fill. No take
//     profit and no stop loss: both tested worse — the bounce is a timed
//     event, not a level, and cutting early or waiting for a level gives
//     back the edge. The position is small (15-30% of equity), so a failed
//     bounce costs little and the drawdown stays tiny.
//   - Every order caps slippage at 300 bps from the latest close, so a
//     fill far from the decision price is refused and retried next bar
//     instead of chased.
//
// A full round trip at $300 pays about 17 bps in fee, slippage and impact,
// so each snap has to catch more than that; the filtered dips do, on
// average, on the dev window. Long only, no leverage, at most one position.
// Deterministic: a pure function of the bars seen; no clock, no randomness.
//
// Verified locally with the kit's own grade-local (exact integer fill
// model: 4 bps fee, 2 bps slippage, constant-product impact against each
// bar's open depth) on the frozen dev window — see README.md.

import { runBars, type BarsState, type Batch, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const DIP_BARS = 5; // the drop is measured over the last 5 bars
const HIGH_BARS = 30; // the reference high: the 30 closes before this one
const DEEP_DIP_BPS = 40; // tier 1: a 5-bar drop of at least 40 bps
const SHALLOW_DIP_BPS = 36; // tier 2: a 5-bar drop of 36-40 bps
const MIN_DIST_FROM_HIGH_BPS = 50; // close must sit this far under the high
const DEEP_SIZE = 300_000_000n; // $300 in quote units (USDC, 6 decimals)
const SHALLOW_SIZE = 150_000_000n; // $150
const HOLD_BARS = 3; // sell on the third bar after the fill bar
const MAX_SLIPPAGE_BPS = 300; // refuse fills more than 3% from the close

/** Every CBBTC close seen so far, oldest first, as plain numbers. */
const closes: number[] = [];
/** Batch seq at which the current position first appeared (its fill bar). */
let fillSeq = -1;

/** The 5-bar return of the latest close, in bps (negative for a drop). */
function dropBps(): number | null {
  const n = closes.length;
  if (n < DIP_BARS + 1) return null;
  return (closes[n - 1] / closes[n - 1 - DIP_BARS] - 1) * 10_000;
}

/** How far the latest close sits below the highest of the prior 30 closes, in bps. */
function distFromHighBps(): number | null {
  const n = closes.length;
  if (n < HIGH_BARS + 1) return null;
  let high = 0;
  for (let i = n - 1 - HIGH_BARS; i < n - 1; i++) if (closes[i] > high) high = closes[i];
  return (high / closes[n - 1] - 1) * 10_000;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    for (const bar of batch.bars) {
      if (bar.symbol === SYMBOL) closes.push(Number(bar.c));
    }
    if (state.warmingUp) return [];
    const held = state.positions.get(SYMBOL);

    if (held !== undefined) {
      // The fill was reported with this batch or an earlier one: the first
      // batch that shows the position is the fill bar. Sell the whole
      // position on the third bar after it; if that sell is refused (a
      // slippage gap), the position is still here next batch and the same
      // condition sends it again.
      if (fillSeq < 0) fillSeq = state.seq;
      if (state.seq - fillSeq >= HOLD_BARS) {
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }
    fillSeq = -1;

    // Flat: look for the snap. Both filters must agree — a fast drop AND
    // real distance from the recent high — before any cash is spent.
    const drop = dropBps();
    const dist = distFromHighBps();
    if (drop === null || dist === null) return [];
    if (dist < MIN_DIST_FROM_HIGH_BPS) return [];
    let size: bigint | null = null;
    if (drop <= -DEEP_DIP_BPS) size = DEEP_SIZE;
    else if (drop <= -SHALLOW_DIP_BPS) size = SHALLOW_SIZE;
    if (size === null) return [];

    const room = state.weightRoom(SYMBOL);
    let notional = state.cash < size ? state.cash : size;
    if (room < notional) notional = room;
    if (notional < BigInt(state.hello.fees.min_notional_quote_units)) return [];
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  },
});

[![make.fun](https://make.fun/badge/btc-race-4h-20261202-1000.svg)](https://make.fun/bounty/btc-race-4h-20261202-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261202-1000/jakwifiid78-png/btc-race-4h-20261202/rank.svg)](https://make.fun/bounty/btc-race-4h-20261202-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261202-1000/jakwifiid78-png/btc-race-4h-20261202/reward.svg)](https://make.fun/bounty/btc-race-4h-20261202-1000)

# DipSnap — a deep-dip bounce scalper for cbBTC

Entry for the [make.fun bounty "BTC scalp race on 1-minute bars: race a trading bot live for 4 hours"](https://make.fun/bounty/btc-race-4h-20261202-1000): a program (`main.ts`, Node 22) that reads one JSON line per minute — a 1-minute bar of Coinbase Wrapped BTC (cbBTC) from its Orca Whirlpool on Solana — and answers with buy/sell orders. It starts with $1,000 of paper money; the replay fills orders at the next minute's open, charging a 4 bps fee, 2 bps slippage, plus price impact.

## Strategy: buy the snap, sell on the clock

The dev window for this race is a grinding −2.06% downtrend in which every kit baseline loses money (buy-and-hold −$23.94, RSI-Bollinger −$34.93, EMA-cross −$141.37, ADX-momentum −$58.14). Slow signals bleed fees there. The one repeatable edge the data shows is the snap-back after a sharp sell-off: after a 5-minute drop of 40 bps or more that leaves the price at least 50 bps under its 30-bar high, the median path bounces about +12 bps within 3 bars — and the bounce is front-loaded, decaying after that.

DipSnap trades exactly that, and nothing else:

- **BUY $300** when the last 5 bars fell ≥ 40 bps and the close sits ≥ 50 bps below the highest close of the 30 bars before it. A shallower dip (36–40 bps) buys $150. The distance-from-high filter keeps it out of slow stair-step declines, where each small dip is just the next leg down.
- **SELL everything on the third bar after the fill.** No take-profit and no stop-loss — both tested worse. The bounce is a timed event, not a price level; the position is small (15–30% of equity), so a failed snap costs little.
- Every order caps slippage at 300 bps from the latest close, so a fill far from the decision price is refused and retried on the next bar instead of chased.

No leverage, no shorts, at most one open position. Fully deterministic: a pure function of the bars seen — no clock, no randomness, no network.

## Verified on the frozen dev window

Graded locally with the kit's own `grade-local` (the exact integer fill model: 4 bps fee, 2 bps slippage, constant-product impact against each bar's open depth), on the published 24-hour dev window (1,440 one-minute bars, BTC −2.06% over the window):

| Metric | DipSnap |
|---|---|
| Net PnL | **+$2.15** |
| Trades (filled orders) | 18 |
| Max drawdown | 0.13% |
| Fees paid | $1.80 |

The dev gate asks for a net PnL above $0 after every fee — DipSnap passes it on a window where holding BTC loses $23.94 and every baseline the kit ships finishes under water. The small position size keeps the drawdown near zero, far inside the race's 25% guardrail.

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript, standard library only)
- `vendor/makefun-bars.ts` — the kit's `agent-fun/bars-replay/v1` shim, copied byte-for-byte
- `LICENSE` — MIT

## Run it

Grade it on the kit's dev window with the kit CLI:

```sh
node <kit>/cli/makefun.mjs grade-local --kit <kit> --bot <this repository> --driver docker
```

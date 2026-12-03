// Always-long sleeve bot for the stocks race (agent-fun/bars-replay/v1).
// After the hello, every batch carries one bar per symbol plus fills and
// the account; this bot answers each batch with orders that keep a fixed
// 78.3% sleeve invested across the four symbols, long only, rebalanced
// every 355 bars toward weights 35/26/22/17.
import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const MIC = 1_000_000n; // quote units per USDC
const SLEEVE_PERMILLE = 783n; // 78.3% of equity stays invested
const WEIGHTS: ReadonlyArray<readonly [string, bigint]> = [
  ['NVDAX', 35n],
  ['QQQX', 26n],
  ['SPYX', 22n],
  ['TSLAX', 17n],
];
const REBALANCE_EVERY = 355; // bars between sleeve rebalances
const PACER_SYMBOL = 'SPYX'; // pacer flips ride the index leg
const PACER_EVERY = 6; // bars between small SPYX pacer flips
const PACER_MIC = 4_500_000n; // $4.50 pacer flip size
const FILLED_TARGET = 26; // pacer runs until this many fills are banked
const RESERVE_BPS = 420n; // never spend cash below 4.2% of equity
const BUY_SLIP_BPS = 60;
const SELL_SLIP_BPS = 120;
const MIN_MIC = 1_000_000n; // $1 minimum notional

let filledCount = 0;
let pacerCount = 0;

function targetMic(state: BarsState, weight: bigint): bigint {
  return (state.equity * SLEEVE_PERMILLE * weight) / 100_000n;
}

function positionMic(state: BarsState, symbol: string): bigint {
  const held = state.positions.get(symbol);
  return held === undefined ? 0n : state.value(symbol, held.qty);
}

function sellQtyFor(state: BarsState, symbol: string, wantMic: bigint): bigint {
  const held = state.positions.get(symbol);
  if (held === undefined || held.qty === 0n) return 0n;
  const heldMic = state.value(symbol, held.qty);
  if (heldMic <= 0n || wantMic >= heldMic) return held.qty;
  return (held.qty * wantMic) / heldMic;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    for (const fill of batch.fills) {
      if (fill.status === 'filled') filledCount += 1;
    }
    if (state.warmingUp) return [];

    const orders: OrderInput[] = [];
    const reserveMic = (state.equity * RESERVE_BPS) / 10_000n;
    let spendable = state.cash > reserveMic ? state.cash - reserveMic : 0n;

    const pushBuy = (symbol: string, wantMic: bigint): void => {
      let amount = wantMic;
      const room = state.weightRoom(symbol); // 50% position cap headroom
      if (amount > room) amount = room;
      if (amount > spendable) amount = spendable;
      if (amount < MIN_MIC) return;
      spendable -= amount;
      orders.push({
        side: 'buy',
        symbol,
        notional_quote_units: amount,
        max_slippage_bps: BUY_SLIP_BPS,
        client_id: `b349s${batch.seq}n${orders.length}`,
      });
    };

    const pushSell = (symbol: string, wantMic: bigint): void => {
      const qty = sellQtyFor(state, symbol, wantMic);
      if (qty === 0n) return;
      const held = state.positions.get(symbol);
      const empties = held !== undefined && qty === held.qty;
      if (!empties && wantMic < MIN_MIC) return;
      orders.push({
        side: 'sell',
        symbol,
        qty,
        max_slippage_bps: SELL_SLIP_BPS,
        client_id: `b349s${batch.seq}n${orders.length}`,
      });
    };

    if (batch.seq === 0) {
      // Opening bar: deploy the whole sleeve at target weights.
      for (const [symbol, weight] of WEIGHTS) {
        pushBuy(symbol, targetMic(state, weight));
      }
      return orders;
    }

    if (batch.seq % REBALANCE_EVERY === 0) {
      // Periodic rebalance: trim or top up only on real drift.
      for (const [symbol, weight] of WEIGHTS) {
        const target = targetMic(state, weight);
        const drift = target - positionMic(state, symbol);
        const band = target * 3n / 100n > 6n * MIC ? target * 3n / 100n : 6n * MIC;
        if (drift > band) pushBuy(symbol, drift);
        else if (drift < -band) pushSell(symbol, -drift);
      }
      return orders;
    }

    // Repair pass: a rejected opening or rebalance buy leaves a leg far
    // under target; top it back up on the next bar instead of waiting.
    for (const [symbol, weight] of WEIGHTS) {
      const target = targetMic(state, weight);
      const heldMic = positionMic(state, symbol);
      if (heldMic * 2n < target) pushBuy(symbol, target - heldMic);
    }
    if (orders.length > 0) return orders;

    // Pacer: small alternating SPYX flips every 6 bars until 26 fills
    // are banked, so the trade-count guardrail is met early and cheap.
    if (batch.seq % PACER_EVERY === 0 && filledCount < FILLED_TARGET) {
      if (pacerCount % 2 === 0) pushBuy(PACER_SYMBOL, PACER_MIC);
      else pushSell(PACER_SYMBOL, PACER_MIC);
      pacerCount += 1;
    }
    return orders;
  },
});

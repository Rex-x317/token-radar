// Token Radar model: turn the sealed DefiLlama snapshot into a ranked board.
//
// The board ranks protocols that record no token yet by an implied launch
// value built only from the snapshot's own figures: how much value the
// protocol holds (TVL), whether that value is growing (7-day change) and
// how long it has run with no token (days since first listed). Nothing here
// names a protocol specially: one function scores every row, and the same
// function is reused by the dashboard so the page can recompute any row.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number | null;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelBreakdown {
  base_multiple: number;
  growth_pct: number;
  growth_factor: number;
  maturity_factor: number;
  age_days: number;
  age_estimated: boolean;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number;
  age_estimated: boolean;
  watchlist: boolean;
  implied_value_usd: number;
  model: ModelBreakdown;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number | null;
  change_7d: number | null;
  mcap_usd: number;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'live';
}

// The model, versioned so the dashboard and the README can name it.
export const MODEL_NAME = 'radar-2';
export const BASE_MULTIPLE = 0.3;
export const GROWTH_WEIGHT = 0.6;
export const MATURITY_CAP_DAYS = 1095;
export const DEFAULT_AGE_DAYS = 365;

// Categories and name shapes the watchlist rule keeps out: a wrapped,
// staked or bridged product of a token that already trades, a versioned
// copy of a protocol, or an exchange's own product. Plain "Restaking" is
// kept out too: a restaking product stakes a token that already trades.
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'Restaking',
  'CEX',
]);

const EXCHANGE_PREFIXES = [
  'Binance',
  'Coinbase',
  'Bybit',
  'Kraken',
  'Bitget',
  'OKX',
  'Bitfinex',
  'Gemini',
];

// A space followed by V2, v2, 2.0, V2.1, V3.1 or the like.
const VERSION_SUFFIX = / (V|v)?\d+(\.\d+)+$| (V\d+|v\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export function clamp(value: number, low: number, high: number): number {
  return value < low ? low : value > high ? high : value;
}

export function ageInDays(listedAt: string | null, asOf: string): number {
  if (!listedAt) return DEFAULT_AGE_DAYS;
  const start = Date.parse(listedAt + 'T00:00:00Z');
  const end = Date.parse(asOf + 'T00:00:00Z');
  if (Number.isNaN(start) || Number.isNaN(end)) return DEFAULT_AGE_DAYS;
  return Math.max(0, Math.round((end - start) / 86400000));
}

export function growthFactor(change7d: number | null): number {
  const pct = change7d === null ? 0 : clamp(change7d, -50, 150);
  return 1 + (pct / 100) * GROWTH_WEIGHT;
}

export function maturityFactor(ageDays: number): number {
  return 0.5 + (Math.min(ageDays, MATURITY_CAP_DAYS) / MATURITY_CAP_DAYS) * 0.5;
}

// The one scoring function. Every row on the board comes through here.
export function impliedValue(
  tvlUsd: number,
  change7d: number | null,
  ageDays: number,
  baseMultiple: number = BASE_MULTIPLE,
  growthWeight: number = GROWTH_WEIGHT,
): { value: number; breakdown: ModelBreakdown } {
  const pct = change7d === null ? 0 : clamp(change7d, -50, 150);
  const growth = 1 + (pct / 100) * growthWeight;
  const maturity = maturityFactor(ageDays);
  const value = Math.round(tvlUsd * baseMultiple * growth * maturity);
  return {
    value,
    breakdown: {
      base_multiple: baseMultiple,
      growth_pct: pct,
      growth_factor: growth,
      maturity_factor: maturity,
      age_days: ageDays,
      age_estimated: false,
    },
  };
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null;
}

// The watchlist rule, applied to any protocol: keep it only when it is not
// a wrapped, staked or bridged product, not a versioned copy and not an
// exchange's own product.
export function passesGate(p: SnapshotProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSION_SUFFIX.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  for (const prefix of EXCHANGE_PREFIXES) {
    if (p.name.startsWith(prefix)) return false;
  }
  return true;
}

// How much capital a farm plan asks for, from the protocol's TVL.
export function farmCapital(tvlUsd: number): number {
  if (tvlUsd >= 1000000000) return 250;
  if (tvlUsd >= 100000000) return 150;
  if (tvlUsd >= 20000000) return 100;
  return 50;
}

// How long a position should be held, from how long the protocol has run.
export function farmHoldDays(ageDays: number): number {
  if (ageDays < 180) return 60;
  if (ageDays < 365) return 45;
  return 30;
}

// Six generic farm steps for one protocol. Generic guidance only: no
// points program, airdrop or token is claimed for any protocol, and the
// steps never name a reward the snapshot does not show.
export function farmPlan(p: SnapshotProtocol, ageDays: number): string[] {
  const capital = farmCapital(p.tvl_usd ?? 0);
  const hold = farmHoldDays(ageDays);
  const chain = p.chains.length > 0 ? p.chains[0] : 'its main chain';
  const kind = (p.category ?? 'protocol').toLowerCase();
  return [
    `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. Cost: under $3 of gas for the first transaction. Time: 5 minutes.`,
    `Deposit $${capital} into ${p.name}'s main ${kind} product on ${chain} and keep the position open. Cost: $${capital} of capital and about $8 of gas. Time: 15 minutes to set up.`,
    `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot. Cost: the $${capital} stays in the position. Time: ${hold} days.`,
    `Before you withdraw, open the protocol's own rewards page and claim only from the link it publishes. Cost: no fee to check, and never pay to claim. Time: 10 minutes.`,
    `Keep a record of every transaction, with its hash and date, so you can prove the activity later. Cost: free. Time: 5 minutes a week.`,
  ];
}

export interface BuiltBoard {
  rows: BoardRow[];
  live: LiveRow[];
  watchlist: string[];
  asOf: string;
  floorUsd: number;
  modelName: string;
}

// Build the board from a parsed snapshot: every watchlist slug, plus every
// rankable pre-token protocol below the floor that passes the gate. Live
// protocols are set aside, never ranked.
export function buildBoard(snapshot: Snapshot): BuiltBoard {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const asOf = snapshot.as_of;
  const picked = new Map<string, SnapshotProtocol>();

  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p && isPreToken(p)) picked.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) continue;
    if (p.tvl_usd === null || p.tvl_usd === undefined) continue;
    if (p.tvl_usd >= snapshot.floor_usd) continue;
    if (!passesGate(p)) continue;
    picked.set(p.slug, p);
  }

  const rows: BoardRow[] = [];
  for (const p of picked.values()) {
    const estimated = !p.listed_at;
    const age = ageInDays(p.listed_at, asOf);
    const { value, breakdown } = impliedValue(p.tvl_usd as number, p.change_7d, age);
    breakdown.age_estimated = estimated;
    rows.push({
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd as number,
      change_7d: p.change_7d,
      mcap_usd: null,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      age_days: age,
      age_estimated: estimated,
      watchlist: snapshot.watchlist.includes(p.slug),
      implied_value_usd: value,
      model: breakdown,
      farm_steps: farmPlan(p, age),
    });
  }
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd);
  rows.forEach((row, i) => {
    row.rank = i + 1;
  });

  const live: LiveRow[] = snapshot.protocols
    .filter((p) => !isPreToken(p))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd as number,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'live' as const,
    }))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0));

  return {
    rows,
    live,
    watchlist: [...snapshot.watchlist],
    asOf: snapshot.as_of,
    floorUsd: snapshot.floor_usd,
    modelName: MODEL_NAME,
  };
}

// Short human-readable dollars: 2753981495 -> $2.75B.
export function compactUsd(value: number): string {
  if (value >= 1000000000) return `$${(value / 1000000000).toFixed(2)}B`;
  if (value >= 1000000) return `$${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `$${(value / 1000).toFixed(1)}K`;
  return `$${value}`;
}

// Whole dollars with thousands separators: 609815361 -> $609,815,361.
export function fullUsd(value: number): string {
  return '$' + Math.round(value).toLocaleString('en-US');
}

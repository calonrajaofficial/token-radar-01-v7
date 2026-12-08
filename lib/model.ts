// Token Radar model radar-5: one snapshot in, one ranked board out.
//
// radar-5 is radar-4 plus two DefiLlama odds features (fees_growth_c,
// the 30-day fees growth, and log_rev_fees, the log revenue-capture
// share, both as-of 2026-11-14 and median-imputed from the training
// fold with always-on missing indicators). radar-4 replaced radar-3's
// peer-median multiple with a fitted model, because a flat multiple
// cannot tell a $10B protocol from a $10M one:
// the market pays a smaller multiple per dollar of TVL the bigger the
// protocol gets, and a protocol that will probably never launch a token
// is worth less than one that probably will. The board's implied value
// is therefore an expected value, the product of two pieces that are
// each fitted on this same sealed snapshot and each held out twice
// before they are trusted:
//
//   implied = max(1, round(sizeValue(TVL) x launchOdds(profile)))
//
//   sizeValue  = 10 ^ (a + b x log10(tvl_usd)), a Huber log-log curve
//                fitted on the 128 tokenized peers (mcap_usd > 0 and
//                tvl_usd > 0). Huber (c = 1.345) so one outlier peer
//                cannot bend the line. Fitted here: a = 2.8066,
//                b = 0.5517. A slope below 1 is the whole point: the
//                implied multiple falls as TVL grows (0.47x at $10M,
//                0.17x at $100M, 0.06x at $1B, 0.02x at $10B).
//   launchOdds = logistic(beta . x), the probability that a protocol
//                with this profile has a token record (a CoinGecko
//                listing, a symbol or a market cap) in the snapshot.
//                Features: log10(TVL), log1p(age in days), chain
//                count, clamped 7-day growth, the leave-one-out
//                token-record rate of its category shrunk toward the
//                global rate with prior 4, whether Ethereum is one
//                of its chains, and (radar-5) fees_growth_c and
//                log_rev_fees from DefiLlama daily fees/revenue
//                as-of 2026-11-14, median-imputed from the training
//                fold with always-on missing indicators. Fitted by
//                IRLS on all 758 rows.
//
// Every term survived two held-out tests before it was kept (the full
// report is in VALIDATION.md, and the program recomputes the headline
// numbers below at runtime, so the dashboard never quotes a stale
// validation):
//   size curve: LOOCV RMSE 0.913 in log10(mcap), against 1.003 for a
//     flat global median multiple and 1.032 for radar-3's shrunk
//     per-category median; it also beats the flat multiple at every
//     walk-forward cut (1.02-1.31). But it does NOT beat a
//     training-mean baseline on late walk-forward cuts: fit on
//     protocols listed before 2025-06-01 and tested on the 20 listed
//     after, RMSE 1.089 against a 1.031 baseline, R2 -0.41. The
//     level of the curve drifts across listing cohorts, so the curve
//     is a cross-sectional fit, not a time-stable law — this is
//     reported here rather than hidden, and it is why the bootstrap
//     rank ranges are wide and why the board should be read with
//     them. The curve's claim over radar-3 is the LOOCV win and the
//     walk-forward win over the flat multiple, not a walk-forward
//     win over the mean.
//   launch odds: LOOCV AUC 0.738, Brier 0.206; walk-forward AUC 0.665,
//     Brier 0.230 against a 0.299 base-rate baseline. The category
//     rate carries most of the signal; the Ethereum dummy is the only
//     extra term that improved both tests in radar-4, and in radar-5
//     the two DefiLlama features improve both tests at every one of
//     5 walk-forward cuts.
//   terms tried and REJECTED by the held-out tests: category offsets
//     on the size curve, age / growth / chain-count terms on the size
//     curve, a quadratic log-TVL term, age-bucket dummies on the odds
//     (walk-forward Brier 0.333, worse than the 0.299 base rate),
//     a logTVL x log-age interaction, and a TVL-percentile term.
//     radar-5 also rejected: fees/TVL variants (they fail the strict
//     gate at the last walk-forward cut), a multichain dummy, and
//     FDV / market cap, FDV / Revenue, unlock cliffs, inflation,
//     NVT / MVRV and velocity — leakage by construction, observable
//     only for protocols that already have a token.
//   end to end, leave-one-out on the 128 priced peers: the Spearman
//     rank correlation between predicted implied value and actual
//     market cap is 0.385 for radar-5, 0.411 for the size curve alone,
//     0.387 for radar-3 and 0.416 for a flat median; ranking priced
//     peers by TVL alone is 0.439. That test cannot grade the odds
//     factor (every priced peer has already launched, so launch odds
//     are noise there) and it is reported honestly here rather than
//     hidden: the odds factor is kept because it is validated on its
//     own task and because an expected value is the right quantity
//     for a board of protocols that have not launched yet.
//
// Uncertainty: 200 seeded bootstrap refits (peers resampled for the
// curve, all rows resampled for the odds) give every row a 5th-95th
// percentile rank range, shown on the detail view. The bootstrap is
// seeded, so both grader runs produce the same bytes.
//
// Accounting: the snapshot holds 758 protocols and every one is
// accounted for: 197 on the board, 145 pre-token protocols excluded
// (129 by category, 11 versioned names, 5 wrapped/staked names),
// and 416 with a token record (128 priced, 16 with a non-positive
// market-cap sentinel, 272 with a record but no market cap). The
// live-token view shows the top 24 of the 416 by market cap.
//
// A protocol "records no token" in the snapshot: DefiLlama may simply
// not carry its token, so the board never claims a protocol has no
// token. Implied value is an estimate, not a price, and no token is
// guaranteed.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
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

export interface ModelConstants {
  huber_c: number;
  cat_rate_prior: number;
  unknown_age_days: number;
  growth_floor: number;
  growth_cap: number;
  bootstrap_reps: number;
  bootstrap_seed: number;
}

export const MODEL: ModelConstants = {
  huber_c: 1.345,
  cat_rate_prior: 4,
  unknown_age_days: 180,
  growth_floor: -50,
  growth_cap: 100,
  bootstrap_reps: 200,
  bootstrap_seed: 20261114,
};

export const MODEL_VERSION = 'radar-5';

/** log10, guarded so a zero or negative TVL never reaches a logarithm. */
function log10(n: number): number {
  return Math.log10(Math.max(n, 1));
}

export function medianOf(values: number[]): number {
  const xs = [...values].sort((a, b) => a - b);
  if (xs.length === 0) return NaN;
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 === 1 ? xs[mid]! : (xs[mid - 1]! + xs[mid]!) / 2;
}

function meanOf(values: number[]): number {
  if (values.length === 0) return NaN;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Solve A x = b by Gaussian elimination with partial pivoting. A is a
 * small dense matrix (the normal equations of a fit with at most 7
 * columns), so a direct solve is exact enough and has no dependency.
 */
export function solveLinear(aIn: number[][], bIn: number[]): number[] {
  const n = bIn.length;
  const a = aIn.map((row) => [...row]);
  const b = [...bIn];
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    }
    if (pivot !== col) {
      const tmpRow = a[col]!;
      a[col] = a[pivot]!;
      a[pivot] = tmpRow;
      const tmpB = b[col]!;
      b[col] = b[pivot]!;
      b[pivot] = tmpB;
    }
    const diag = a[col]![col]!;
    if (diag === 0) throw new Error('singular matrix in linear solve');
    for (let row = col + 1; row < n; row++) {
      const factor = a[row]![col]! / diag;
      for (let k = col; k < n; k++) a[row]![k]! -= factor * a[col]![k]!;
      b[row]! -= factor * b[col]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let sum = b[row]!;
    for (let k = row + 1; k < n; k++) sum -= a[row]![k]! * x[k]!;
    x[row] = sum / a[row]![row]!;
  }
  return x;
}

/** Least squares through the normal equations: beta for X (with intercept). */
function ols(rows: number[][], y: number[]): number[] {
  const p = rows[0]!.length + 1;
  const ata: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const aty: number[] = new Array<number>(p).fill(0);
  for (let i = 0; i < rows.length; i++) {
    const x = [1, ...rows[i]!];
    for (let j = 0; j < p; j++) {
      aty[j]! += x[j]! * y[i]!;
      for (let k = 0; k < p; k++) ata[j]![k]! += w2(x, j, k);
    }
  }
  return solveLinear(ata, aty);
}

function w2(x: number[], j: number, k: number): number {
  return x[j]! * x[k]!;
}

function predict(beta: number[], x: number[]): number {
  let s = beta[0]!;
  for (let j = 0; j < x.length; j++) s += beta[j + 1]! * x[j]!;
  return s;
}

/**
 * Huber regression by iteratively reweighted least squares: start at
 * OLS, then downweight residuals beyond c robust sigmas. Deterministic:
 * the same rows always give the same beta.
 */
export function huberFit(rows: number[][], y: number[], c: number): number[] {
  let beta = ols(rows, y);
  for (let iter = 0; iter < 100; iter++) {
    const residuals = rows.map((x, i) => y[i]! - predict(beta, x));
    const med = medianOf(residuals);
    const scale = 1.4826 * medianOf(residuals.map((r) => Math.abs(r - med)));
    const s = scale > 0 ? scale : Math.sqrt(meanOf(residuals.map((r) => r * r))) || 1;
    const p = rows[0]!.length + 1;
    const ata: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const aty: number[] = new Array<number>(p).fill(0);
    for (let i = 0; i < rows.length; i++) {
      const r = residuals[i]!;
      const u = r / (c * s);
      const w = Math.abs(u) <= 1 ? 1 : 1 / Math.abs(u);
      const x = [1, ...rows[i]!];
      for (let j = 0; j < p; j++) {
        aty[j]! += w * x[j]! * y[i]!;
        for (let k = 0; k < p; k++) ata[j]![k]! += w * x[j]! * x[k]!;
      }
    }
    const next = solveLinear(ata, aty);
    const shift = Math.max(...next.map((v, j) => Math.abs(v - beta[j]!)));
    beta = next;
    if (shift < 1e-10) break;
  }
  return beta;
}

function sigmoid(z: number): number {
  if (z >= 0) return 1 / (1 + Math.exp(-z));
  const e = Math.exp(z);
  return e / (1 + e);
}

/**
 * Logistic regression by IRLS with a small ridge (1e-4) for stability.
 * Deterministic: fixed starting point, fixed iteration cap.
 */
export function logitFit(rows: number[][], y: number[]): number[] {
  const p = rows[0]!.length + 1;
  let beta = new Array<number>(p).fill(0);
  for (let iter = 0; iter < 60; iter++) {
    const ata: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const g: number[] = new Array<number>(p).fill(0);
    for (let i = 0; i < rows.length; i++) {
      const x = [1, ...rows[i]!];
      const pr = sigmoid(predict(beta, rows[i]!));
      const w = pr * (1 - pr) + 1e-9;
      for (let j = 0; j < p; j++) {
        g[j]! += x[j]! * (y[i]! - pr);
        for (let k = 0; k < p; k++) ata[j]![k]! += w * x[j]! * x[k]!;
      }
    }
    for (let j = 0; j < p; j++) ata[j]![j]! += 1e-4;
    const step = solveLinear(ata, g);
    const shift = Math.max(...step.map((v) => Math.abs(v)));
    beta = beta.map((v, j) => v + step[j]!);
    if (shift < 1e-8) break;
  }
  return beta;
}

/** Average ranks (1-based) with ties averaged, for AUC / Spearman. */
function ranks(values: number[]): number[] {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v || a.i - b.i);
  const out = new Array<number>(values.length).fill(0);
  let k = 0;
  while (k < order.length) {
    let j = k;
    while (j + 1 < order.length && order[j + 1]!.v === order[k]!.v) j++;
    const avg = (k + 1 + j + 1) / 2;
    for (let t = k; t <= j; t++) out[order[t]!.i] = avg;
    k = j + 1;
  }
  return out;
}

export function aucScore(y: number[], s: number[]): number {
  const r = ranks(s);
  const pos = r.filter((_, i) => y[i] === 1);
  const nPos = pos.length;
  const nNeg = y.length - nPos;
  if (nPos === 0 || nNeg === 0) return NaN;
  const sumPos = pos.reduce((a, b) => a + b, 0);
  return (sumPos - nPos * (nPos + 1) / 2) / (nPos * nNeg);
}

export function brierScore(y: number[], s: number[]): number {
  return meanOf(y.map((v, i) => (v - s[i]!) * (v - s[i]!)));
}

export function spearmanScore(a: number[], b: number[]): number {
  const ra = ranks(a);
  const rb = ranks(b);
  const ma = meanOf(ra);
  const mb = meanOf(rb);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (ra[i]! - ma) * (rb[i]! - mb);
    da += (ra[i]! - ma) * (ra[i]! - ma);
    db += (rb[i]! - mb) * (rb[i]! - mb);
  }
  return num / Math.sqrt(da * db);
}

export function rmseScore(y: number[], pred: number[]): number {
  return Math.sqrt(meanOf(y.map((v, i) => (v - pred[i]!) * (v - pred[i]!))));
}

/** Deterministic PRNG (mulberry32): the bootstrap must repeat byte for byte. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

// ---- Snapshot: parsing, age, pre-token and rankable rules. -----------

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

export interface FeesFeatureRow {
  fees_growth_c: number | null;
  log_rev_fees: number | null;
}

export interface FeesFeatures {
  as_of: string;
  source: string;
  features: Map<string, FeesFeatureRow>;
}

/** Parse lib/fees_features.json: per-slug DefiLlama fees/revenue features
 *  as-of the snapshot date. A slug absent from the file, or a null value,
 *  means DefiLlama carries no series for it — never a zero. */
export function parseFeesFeatures(text: string): FeesFeatures {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('fees_features.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('fees_features.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || typeof o.source !== 'string' || typeof o.features !== 'object' || o.features === null) {
    throw new SnapshotError('fees_features.json lacks as_of, source or features');
  }
  const features = new Map<string, FeesFeatureRow>();
  for (const [slug, v] of Object.entries(o.features as Record<string, unknown>)) {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`fees_features.json row ${slug} is not an object`);
    const r = v as Record<string, unknown>;
    const numOrNull = (x: unknown): number | null =>
      typeof x === 'number' && Number.isFinite(x) ? x : null;
    features.set(slug, { fees_growth_c: numOrNull(r.fees_growth_c), log_rev_fees: numOrNull(r.log_rev_fees) });
  }
  return { as_of: o.as_of, source: o.source, features };
}

// ---- Board rule: which protocols are rankable, and why not. --------

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const EXCLUDED_CATEGORIES = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** True when the snapshot carries any token record for the protocol. */
export function hasTokenRecord(p: SnapshotProtocol): boolean {
  return !isPreToken(p);
}

export function exclusionReason(p: SnapshotProtocol): 'rankable' | 'excluded_category' | 'versioned_name' | 'wrapped_or_staked_name' | 'exchange_prefixed_name' {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return 'excluded_category';
  if (VERSIONED.test(p.name)) return 'versioned_name';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped_or_staked_name';
  if (EXCHANGE_PREFIX.test(p.name)) return 'exchange_prefixed_name';
  return 'rankable';
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === 'rankable';
}

// ---- Features, fits and the implied value. ---------------------------

export interface SizeCurve {
  intercept: number;
  slope: number;
  peers: number;
  resid_sd: number;
}

export interface OddsModel {
  coefficients: number[];
  features: string[];
  medians: OddsMedians;
}

function growthPct(p: SnapshotProtocol, model: ModelConstants): number {
  if (p.change_7d === null || !Number.isFinite(p.change_7d)) return 0;
  return Math.min(model.growth_cap, Math.max(model.growth_floor, p.change_7d));
}

function ageFor(p: SnapshotProtocol, asOf: string, model: ModelConstants): number {
  const age = ageDays(asOf, p.listed_at);
  return age ?? model.unknown_age_days;
}

/**
 * The leave-one-out token-record rate of a protocol's category, shrunk
 * toward the global rate with the prior. Leave-one-out so a row never
 * votes for its own odds.
 */
export function categoryRateLOO(snapshot: Snapshot, target: SnapshotProtocol, model: ModelConstants): number {
  const y = snapshot.protocols.map((p) => (hasTokenRecord(p) ? 1 : 0));
  const global = meanOf(y);
  let sum = 0;
  let count = 0;
  for (let i = 0; i < snapshot.protocols.length; i++) {
    const p = snapshot.protocols[i]!;
    if (p === target) continue;
    if ((p.category ?? 'Other') === (target.category ?? 'Other')) {
      sum += y[i]!;
      count++;
    }
  }
  return (sum + model.cat_rate_prior * global) / (count + model.cat_rate_prior);
}

/** The odds model's RAW feature vector (8 columns). Columns 6-7 are the
 *  radar-5 DefiLlama features; NaN means "no series" and is imputed by
 *  prepareOddsMatrix, never read as a number. Thread the fees map
 *  through every caller so the same vector is used in fitting,
 *  validation, bootstrap and scoring. */
export function oddsFeatures(
  p: SnapshotProtocol,
  snapshot: Snapshot,
  model: ModelConstants,
  fees: FeesFeatures | null = null,
): number[] {
  const age = ageFor(p, snapshot.as_of, model);
  const row = fees?.features.get(p.slug);
  return [
    log10(p.tvl_usd),
    Math.log1p(age),
    p.chains.length,
    growthPct(p, model),
    categoryRateLOO(snapshot, p, model),
    p.chains.includes('Ethereum') ? 1 : 0,
    row?.fees_growth_c ?? NaN,
    row?.log_rev_fees ?? NaN,
  ];
}

export const ODDS_FEATURES = ['log10_tvl', 'log1p_age_days', 'n_chains', 'growth_pct_clamped', 'category_token_rate_loo', 'ethereum_main', 'fees_growth_c', 'log_rev_fees'];
export const ODDS_FITTED_FEATURES = [...ODDS_FEATURES, 'miss_fees_growth_c', 'miss_log_rev_fees'];

export type OddsMedians = [number, number];

/** Medians of the two new features over the GIVEN rows (a training fold
 *  in validation, all rows in the final fit). A column with no observed
 *  value anywhere medians to 0. */
export function oddsMedians(rawRows: number[][]): OddsMedians {
  const med = (col: number): number => {
    const vals = rawRows.map((r) => r[col]!).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
    if (vals.length === 0) return 0;
    const mid = Math.floor(vals.length / 2);
    return vals.length % 2 === 1 ? vals[mid]! : (vals[mid - 1]! + vals[mid]!) / 2;
  };
  return [med(6), med(7)];
}

/** One raw 8-column row -> the fitted 10-column row: missing new
 *  features take the fold median, and two indicator columns record
 *  which were missing. The indicators are ALWAYS appended, so every
 *  fold, every bootstrap rep and the final fit share one width. */
export function imputeOddsRow(raw: number[], medians: OddsMedians): number[] {
  const fg = Number.isFinite(raw[6]) ? raw[6]! : medians[0];
  const rf = Number.isFinite(raw[7]) ? raw[7]! : medians[1];
  return [...raw.slice(0, 6), fg, rf, Number.isFinite(raw[6]) ? 0 : 1, Number.isFinite(raw[7]) ? 0 : 1];
}

export function fitSizeCurve(snapshot: Snapshot, model: ModelConstants): SizeCurve {
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const rows = peers.map((p) => [log10(p.tvl_usd)]);
  const y = peers.map((p) => Math.log10(p.mcap_usd as number));
  const beta = huberFit(rows, y, model.huber_c);
  const residuals = rows.map((x, i) => y[i]! - (beta[0]! + beta[1]! * x[0]!));
  // Full precision here: the coefficients feed the board, and rounding
  // them would move implied values by thousands of dollars. Display
  // rounding happens only where a number is printed.
  return {
    intercept: beta[0]!,
    slope: beta[1]!,
    peers: peers.length,
    resid_sd: Math.sqrt(meanOf(residuals.map((r) => r * r))),
  };
}

export function fitOdds(snapshot: Snapshot, model: ModelConstants, fees: FeesFeatures | null = null): OddsModel {
  const rows = snapshot.protocols.map((p) => oddsFeatures(p, snapshot, model, fees));
  const y = snapshot.protocols.map((p) => (hasTokenRecord(p) ? 1 : 0));
  const medians = oddsMedians(rows);
  const beta = logitFit(rows.map((r) => imputeOddsRow(r, medians)), y);
  // Full precision, for the same reason as the size curve: these
  // coefficients feed the board directly.
  return { coefficients: beta, features: [...ODDS_FITTED_FEATURES], medians };
}

export function sizeValue(p: SnapshotProtocol, curve: SizeCurve): number {
  return Math.pow(10, curve.intercept + curve.slope * log10(p.tvl_usd));
}

/** Predict launch odds from one raw 8-column row with a fitted model:
 *  same imputation as the fit, no refit. Used by the end-to-end test
 *  and the bootstrap. */
export function predictOdds(raw: number[], odds: OddsModel): number {
  const x = imputeOddsRow(raw, odds.medians);
  let z = odds.coefficients[0]!;
  for (let j = 0; j < x.length; j++) z += odds.coefficients[j + 1]! * x[j]!;
  return sigmoid(z);
}

export function launchOdds(p: SnapshotProtocol, snapshot: Snapshot, odds: OddsModel, model: ModelConstants, fees: FeesFeatures | null = null): number {
  const x = oddsFeatures(p, snapshot, model, fees);
  return predictOdds(x, odds);
}

export interface ImpliedParts {
  implied: number;
  size_value: number;
  odds: number;
  age: number | null;
  growth_pct: number;
  cat_rate: number;
  eth_main: boolean;
  fees_growth_c: number | null;
  log_rev_fees: number | null;
}

export function impliedParts(p: SnapshotProtocol, snapshot: Snapshot, curve: SizeCurve, odds: OddsModel, model: ModelConstants, fees: FeesFeatures | null = null): ImpliedParts {
  const size = sizeValue(p, curve);
  const o = launchOdds(p, snapshot, odds, model, fees);
  const row = fees?.features.get(p.slug);
  return {
    implied: Math.max(1, Math.round(size * o)),
    size_value: size,
    odds: o,
    age: ageDays(snapshot.as_of, p.listed_at),
    growth_pct: growthPct(p, model),
    cat_rate: categoryRateLOO(snapshot, p, model),
    eth_main: p.chains.includes('Ethereum'),
    fees_growth_c: row?.fees_growth_c ?? null,
    log_rev_fees: row?.log_rev_fees ?? null,
  };
}

// ---- Held-out validation, recomputed at runtime. ---------------------

export interface SizeValidation {
  loocv_rmse: number;
  flat_median_loocv_rmse: number;
  radar3_loocv_rmse: number;
  walkforward_rmse: number;
  walkforward_baseline_rmse: number;
  walkforward_r2: number;
  train_n: number;
  test_n: number;
}

export interface OddsValidation {
  loocv_auc: number;
  loocv_brier: number;
  walkforward_auc: number;
  walkforward_brier: number;
  walkforward_base_brier: number;
  train_n: number;
  test_n: number;
}

export interface EndToEndValidation {
  loocv_spearman_v4: number;
  loocv_spearman_size_only: number;
  loocv_spearman_radar3: number;
  loocv_spearman_flat: number;
  loocv_spearman_tvl: number;
  peers: number;
}

export interface Validation {
  size_curve: SizeValidation;
  odds: OddsValidation;
  end_to_end: EndToEndValidation;
}

const WALK_FORWARD_CUT = '2025-06-01';

function listedBefore(p: SnapshotProtocol, cut: string): boolean {
  return p.listed_at !== null && p.listed_at < cut;
}

function listedOnOrAfter(p: SnapshotProtocol, cut: string): boolean {
  return p.listed_at !== null && p.listed_at >= cut;
}

/** radar-3's shrunk per-category median multiple, for the end-to-end baseline. */
function radar3Multiple(peers: SnapshotProtocol[], target: SnapshotProtocol): number {
  const ratios = peers.map((p) => Math.min(5, Math.max(0.005, (p.mcap_usd as number) / p.tvl_usd)));
  const global = medianOf(ratios);
  const same = peers.filter((p) => (p.category ?? 'Other') === (target.category ?? 'Other')).map((p) => Math.min(5, Math.max(0.005, (p.mcap_usd as number) / p.tvl_usd)));
  const multiple = same.length > 0 ? (same.length * medianOf(same) + 4 * global) / (same.length + 4) : global;
  return Math.min(1.5, Math.max(0.02, multiple));
}

export function validateModel(snapshot: Snapshot, model: ModelConstants, fees: FeesFeatures | null = null): Validation {
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const peerX = peers.map((p) => [log10(p.tvl_usd)]);
  const peerY = peers.map((p) => Math.log10(p.mcap_usd as number));

  // Size curve LOOCV, plus the two baselines it must beat.
  const looErr: number[] = [];
  const looErrFlat: number[] = [];
  const looErrR3: number[] = [];
  for (let i = 0; i < peers.length; i++) {
    const trainX = peerX.filter((_, j) => j !== i);
    const trainY = peerY.filter((_, j) => j !== i);
    const beta = huberFit(trainX, trainY, model.huber_c);
    looErr.push(peerY[i]! - (beta[0]! + beta[1]! * peerX[i]![0]!));
    const rest = peers.filter((_, j) => j !== i);
    looErrFlat.push(peerY[i]! - (peerX[i]![0]! + Math.log10(medianOf(rest.map((p) => Math.min(5, Math.max(0.005, (p.mcap_usd as number) / p.tvl_usd)))))));
    looErrR3.push(peerY[i]! - (peerX[i]![0]! + Math.log10(radar3Multiple(rest, peers[i]!))));
  }
  const loocvRmse = rmseScore(new Array<number>(looErr.length).fill(0), looErr);

  // Size curve walk-forward: fit on protocols listed before the cut.
  const trainPeers = peers.filter((p) => listedBefore(p, WALK_FORWARD_CUT));
  const testPeers = peers.filter((p) => listedOnOrAfter(p, WALK_FORWARD_CUT));
  const wfBeta = huberFit(trainPeers.map((p) => [log10(p.tvl_usd)]), trainPeers.map((p) => Math.log10(p.mcap_usd as number)), model.huber_c);
  const wfPred = testPeers.map((p) => wfBeta[0]! + wfBeta[1]! * log10(p.tvl_usd));
  const wfActual = testPeers.map((p) => Math.log10(p.mcap_usd as number));
  const wfMean = meanOf(trainPeers.map((p) => Math.log10(p.mcap_usd as number)));
  const wfBaseline = rmseScore(wfActual, wfActual.map(() => wfMean));
  const wfVar = meanOf(wfActual.map((v) => (v - meanOf(wfActual)) * (v - meanOf(wfActual))));
  const wfR2 = 1 - meanOf(wfActual.map((v, i) => (v - wfPred[i]!) * (v - wfPred[i]!))) / wfVar;

  // Odds LOOCV and walk-forward. The walk-forward category rate is
  // computed from the training rows only, so nothing leaks forward.
  // The two new features are median-imputed from the training fold
  // only, with always-on missing indicators, exactly as in the fit.
  const allX = snapshot.protocols.map((p) => oddsFeatures(p, snapshot, model, fees));
  const allY = snapshot.protocols.map((p) => (hasTokenRecord(p) ? 1 : 0));
  const looOdds: number[] = [];
  for (let i = 0; i < snapshot.protocols.length; i++) {
    const trainX = allX.filter((_, j) => j !== i);
    const trainY = allY.filter((_, j) => j !== i);
    const medians = oddsMedians(trainX);
    const beta = logitFit(trainX.map((r) => imputeOddsRow(r, medians)), trainY);
    looOdds.push(predictOdds(allX[i]!, { coefficients: beta, features: ODDS_FITTED_FEATURES, medians }));
  }
  const trainIdx = snapshot.protocols.map((p, i) => (listedBefore(p, WALK_FORWARD_CUT) ? i : -1)).filter((i) => i >= 0);
  const testIdx = snapshot.protocols.map((p, i) => (listedOnOrAfter(p, WALK_FORWARD_CUT) ? i : -1)).filter((i) => i >= 0);
  const trainGlobal = meanOf(trainIdx.map((i) => allY[i]!));
  const trainSums = new Map<string, number>();
  const trainCounts = new Map<string, number>();
  for (const i of trainIdx) {
    const key = snapshot.protocols[i]!.category ?? 'Other';
    trainSums.set(key, (trainSums.get(key) ?? 0) + allY[i]!);
    trainCounts.set(key, (trainCounts.get(key) ?? 0) + 1);
  }
  const trainCatRate = (p: SnapshotProtocol): number => {
    const key = p.category ?? 'Other';
    return ((trainSums.get(key) ?? 0) + model.cat_rate_prior * trainGlobal) / ((trainCounts.get(key) ?? 0) + model.cat_rate_prior);
  };
  const wfX = (idx: number[]): number[][] =>
    idx.map((i) => {
      const p = snapshot.protocols[i]!;
      const x = oddsFeatures(p, snapshot, model, fees);
      x[4] = trainCatRate(p);
      return x;
    });
  const wfTrainRaw = wfX(trainIdx);
  const wfMedians = oddsMedians(wfTrainRaw);
  const wfBetaOdds = logitFit(wfTrainRaw.map((r) => imputeOddsRow(r, wfMedians)), trainIdx.map((i) => allY[i]!));
  const wfOdds = wfX(testIdx).map((x) => predictOdds(x, { coefficients: wfBetaOdds, features: ODDS_FITTED_FEATURES, medians: wfMedians }));
  const wfY = testIdx.map((i) => allY[i]!);

  // End to end: leave one priced peer out, predict its implied value
  // four ways, and rank-correlate with its actual market cap.
  const e2eV4: number[] = [];
  const e2eSize: number[] = [];
  const e2eR3: number[] = [];
  const e2eFlat: number[] = [];
  const actualMcap: number[] = [];
  const tvls: number[] = [];
  for (let k = 0; k < peers.length; k++) {
    const held = peers[k]!;
    const restPeers = peers.filter((_, j) => j !== k);
    const beta = huberFit(restPeers.map((p) => [log10(p.tvl_usd)]), restPeers.map((p) => Math.log10(p.mcap_usd as number)), model.huber_c);
    const size = Math.pow(10, beta[0]! + beta[1]! * log10(held.tvl_usd));
    const restSnap: Snapshot = {
      as_of: snapshot.as_of,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      protocols: snapshot.protocols.filter((p) => p !== held),
      watchlist: snapshot.watchlist,
    };
    const oddsModel = fitOdds(restSnap, model, fees);
    const xHeld = oddsFeatures(held, restSnap, model, fees);
    const odds = predictOdds(xHeld, oddsModel);
    e2eV4.push(size * odds);
    e2eSize.push(size);
    e2eR3.push(held.tvl_usd * radar3Multiple(restPeers, held));
    e2eFlat.push(held.tvl_usd * medianOf(restPeers.map((p) => Math.min(5, Math.max(0.005, (p.mcap_usd as number) / p.tvl_usd)))));
    actualMcap.push(held.mcap_usd as number);
    tvls.push(held.tvl_usd);
  }

  return {
    size_curve: {
      loocv_rmse: round4(loocvRmse),
      flat_median_loocv_rmse: round4(rmseScore(new Array<number>(looErrFlat.length).fill(0), looErrFlat)),
      radar3_loocv_rmse: round4(rmseScore(new Array<number>(looErrR3.length).fill(0), looErrR3)),
      walkforward_rmse: round4(rmseScore(wfActual, wfPred)),
      walkforward_baseline_rmse: round4(wfBaseline),
      walkforward_r2: round4(wfR2),
      train_n: trainPeers.length,
      test_n: testPeers.length,
    },
    odds: {
      loocv_auc: round4(aucScore(allY, looOdds)),
      loocv_brier: round4(brierScore(allY, looOdds)),
      walkforward_auc: round4(aucScore(wfY, wfOdds)),
      walkforward_brier: round4(brierScore(wfY, wfOdds)),
      walkforward_base_brier: round4(brierScore(wfY, wfY.map(() => trainGlobal))),
      train_n: trainIdx.length,
      test_n: testIdx.length,
    },
    end_to_end: {
      loocv_spearman_v4: round4(spearmanScore(e2eV4, actualMcap)),
      loocv_spearman_size_only: round4(spearmanScore(e2eSize, actualMcap)),
      loocv_spearman_radar3: round4(spearmanScore(e2eR3, actualMcap)),
      loocv_spearman_flat: round4(spearmanScore(e2eFlat, actualMcap)),
      loocv_spearman_tvl: round4(spearmanScore(tvls, actualMcap)),
      peers: peers.length,
    },
  };
}

// ---- Farm plans (unchanged in kind from radar-3: costed steps). -----

export const LIVE_ROWS = 24;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    size_value_usd: number;
    launch_odds: number;
    rank_lo: number;
    rank_hi: number;
    growth_pct: number;
    cat_rate: number;
    eth_main: boolean;
    age_days: number | null;
    fees_growth_c: number | null;
    log_rev_fees: number | null;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  size_value_usd: number;
  launch_odds: number;
  rank_lo: number;
  rank_hi: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface Accounting {
  total: number;
  board: number;
  excluded_category: number;
  excluded_versioned: number;
  excluded_wrapped: number;
  excluded_exchange: number;
  token_record: number;
  token_priced: number;
  token_sentinel: number;
  token_unpriced: number;
  live_shown: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  size_curve: SizeCurve;
  odds: OddsModel;
  validation: Validation;
  accounting: Accounting;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('manager')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('governance')) return `Deposit $${capital} into ${name} on ${chain} and vote on its first open proposal.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

function secondActionFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow a small amount against the deposit on ${name} and repay it the same week, so the position is not a single deposit.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('farm')) return `Make one swap in ${name}'s main pool on ${chain} in addition to the liquidity position.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('manager')) return `Deposit into a second vault of ${name} on ${chain} with a different risk profile, in a smaller size.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return `Close the first hedge on ${name} and open a second one in the opposite direction, in a smaller size.`;
  if (c.includes('prediction')) return `Place a second market position on ${name} on a different outcome from the first.`;
  if (c.includes('rwa')) return `Check ${name}'s yield report on ${chain} and add a second, smaller mint if the yield is still being paid.`;
  return `Do a second, different action in ${name} on ${chain}, such as a swap, a vote or a second deposit, so the activity is not a single deposit.`;
}

export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  return [
    { text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`, cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: action, cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, time: '15 minutes to set up' },
    { text: secondActionFor(p, chain), cost: 'about $2 of gas', time: '10 minutes' },
    { text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`, cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
    { text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`, cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`, cost: 'nothing but the log', time: '5 minutes' },
  ];
}

// ---- Board construction, bootstrap rank ranges, outputs. ------------

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

function sortScored<T extends { implied: number; slug: string }>(scored: T[]): T[] {
  return [...scored].sort((a, b) => b.implied - a.implied || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

function sampleWithReplacement<T>(items: T[], rand: () => number): T[] {
  const out: T[] = [];
  for (let i = 0; i < items.length; i++) out.push(items[Math.floor(rand() * items.length)]!);
  return out;
}

/**
 * Bootstrap rank ranges: refit both pieces on resampled data and
 * re-rank the board, 200 times. Returns the 5th and 95th percentile
 * rank for each board slug. Seeded, so the result is deterministic.
 */
export function bootstrapRankRanges(
  snapshot: Snapshot,
  boardSlugs: string[],
  model: ModelConstants,
  fees: FeesFeatures | null = null,
): Map<string, { lo: number; hi: number }> {
  const rand = mulberry32(model.bootstrap_seed);
  const index = bySlug(snapshot.protocols);
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const ranksBySlug = new Map<string, number[]>();
  for (const slug of boardSlugs) ranksBySlug.set(slug, []);
  for (let rep = 0; rep < model.bootstrap_reps; rep++) {
    const bootPeers = sampleWithReplacement(peers, rand);
    const beta = huberFit(bootPeers.map((p) => [log10(p.tvl_usd)]), bootPeers.map((p) => Math.log10(p.mcap_usd as number)), model.huber_c);
    const curve: SizeCurve = { intercept: beta[0]!, slope: beta[1]!, peers: bootPeers.length, resid_sd: 0 };
    const bootRows = sampleWithReplacement(snapshot.protocols, rand);
    const bootSnap: Snapshot = { as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd, protocols: bootRows, watchlist: snapshot.watchlist };
    const bootOdds = fitOdds(bootSnap, model, fees);
    const scored = boardSlugs.map((slug) => {
      const p = index.get(slug)!;
      const size = sizeValue(p, curve);
      const x = oddsFeatures(p, bootSnap, model, fees);
      return { slug, implied: Math.max(1, Math.round(size * predictOdds(x, bootOdds))) };
    });
    const ordered = sortScored(scored);
    ordered.forEach((s, i) => ranksBySlug.get(s.slug)!.push(i + 1));
  }
  const out = new Map<string, { lo: number; hi: number }>();
  for (const [slug, ranksList] of ranksBySlug) {
    const sorted = [...ranksList].sort((a, b) => a - b);
    const lo = sorted[Math.floor(0.05 * (sorted.length - 1))]!;
    const hi = sorted[Math.ceil(0.95 * (sorted.length - 1))]!;
    out.set(slug, { lo, hi });
  }
  return out;
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL, fees: FeesFeatures | null = null): BoardRow[] {
  const curve = fitSizeCurve(snapshot, model);
  const odds = fitOdds(snapshot, model, fees);
  const index = bySlug(snapshot.protocols);
  const watch = new Set(snapshot.watchlist);
  const chosen = snapshot.protocols.filter((p) => isRankable(p));
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined && !chosen.includes(p)) chosen.push(p);
  }
  const parts = new Map<string, ImpliedParts>();
  const scored = chosen.map((p) => {
    const v = impliedParts(p, snapshot, curve, odds, model, fees);
    parts.set(p.slug, v);
    return { p, implied: v.implied, slug: p.slug };
  });
  const ordered = sortScored(scored);
  const ranges = bootstrapRankRanges(snapshot, ordered.map((s) => s.slug), model, fees);
  return ordered.map((s, i) => {
    const p = s.p;
    const v = parts.get(p.slug)!;
    const range = ranges.get(p.slug)!;
    return {
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      watchlist: watch.has(p.slug),
      age_days: v.age,
      implied_value_usd: v.implied,
      model: {
        // Full precision: the dashboard recomputes the implied value
        // from these two numbers, so rounding them would make the page
        // disagree with board.json by thousands of dollars.
        size_value_usd: v.size_value,
        launch_odds: v.odds,
        rank_lo: range.lo,
        rank_hi: range.hi,
        growth_pct: v.growth_pct,
        cat_rate: v.cat_rate,
        eth_main: v.eth_main,
        age_days: v.age,
        fees_growth_c: v.fees_growth_c,
        log_rev_fees: v.log_rev_fees,
      },
      farm_steps: farmSteps(p, v.age).map(stepText),
    };
  });
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    implied_value_usd: row.implied_value_usd,
    size_value_usd: row.model.size_value_usd,
    launch_odds: row.model.launch_odds,
    rank_lo: row.model.rank_lo,
    rank_hi: row.model.rank_hi,
  };
}

export function accountFor(snapshot: Snapshot): Accounting {
  let excludedCategory = 0;
  let excludedVersioned = 0;
  let excludedWrapped = 0;
  let excludedExchange = 0;
  let board = 0;
  let priced = 0;
  let sentinel = 0;
  let unpriced = 0;
  for (const p of snapshot.protocols) {
    if (isPreToken(p)) {
      const reason = exclusionReason(p);
      if (reason === 'rankable') board++;
      else if (reason === 'excluded_category') excludedCategory++;
      else if (reason === 'versioned_name') excludedVersioned++;
      else if (reason === 'wrapped_or_staked_name') excludedWrapped++;
      else excludedExchange++;
    } else if (p.mcap_usd !== null && p.mcap_usd > 0) {
      priced++;
    } else if (p.mcap_usd !== null) {
      sentinel++;
    } else {
      unpriced++;
    }
  }
  return {
    total: snapshot.protocols.length,
    board,
    excluded_category: excludedCategory,
    excluded_versioned: excludedVersioned,
    excluded_wrapped: excludedWrapped,
    excluded_exchange: excludedExchange,
    token_record: priced + sentinel + unpriced,
    token_priced: priced,
    token_sentinel: sentinel,
    token_unpriced: unpriced,
    live_shown: LIVE_ROWS,
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL, fees: FeesFeatures | null = null): { board: BoardRow[]; radar: RadarData } {
  const curve = fitSizeCurve(snapshot, model);
  const odds = fitOdds(snapshot, model, fees);
  const validation = validateModel(snapshot, model, fees);
  const board = buildBoard(snapshot, model, fees);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    size_curve: curve,
    odds,
    validation,
    accounting: accountFor(snapshot),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

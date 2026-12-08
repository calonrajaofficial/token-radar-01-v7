# Token Radar radar-5 — Validation Report (build `token-radar-01-build-v6`)

> **Status: MODEL VERIFIED IN TYPESCRIPT, NOT YET RESUBMITTED.** Two new
> odds features — `fees_growth_c` and `log_rev_fees`, both from DefiLlama
> daily fees/revenue history as-of the 2026-11-14 snapshot — pass the
> full nested gate (LOOCV **and** all 5 walk-forward cuts, AUC up **and**
> Brier down at every cut), individually **and** as a pair. The pair is
> the radar-5 model: odds LOOCV AUC **0.7379** (v4: 0.7172), Brier
> **0.2061** (v4: 0.2121); walk-forward primary cut (2025-06-01) AUC
> **0.6651** (v4: 0.6486), Brier **0.2303** (v4: 0.2413). The TypeScript
> implementation (`RADAR5_PATCH.md`) is applied to the v6 copy and
> verified: `main.ts` run twice, byte-identical outputs, and the TS
> numbers equal the Python numbers exactly. Kit check, screenshot
> regeneration and resubmission are the remaining steps. The v4
> submission (01a24fd5-4fd2-73af-8256-35b495c1136c) is untouched and
> remains final until a radar-5 resubmission is approved and executed.

## Harness

The v5 Python harness was not found in the workspace, so a new one was
built from `lib/model.ts` v4 (`harness.py`, pure Python + numpy) and
**proven faithful first**: size LOOCV RMSE 0.9132, WF 1.0891; odds LOOCV
AUC 0.7172 / Brier 0.2121, WF (2025-06-01) AUC 0.6486 / Brier 0.2413;
end-to-end Spearman 0.3938 (TS 0.394) — identical to the TypeScript
numbers. Every feature below was tested with that harness.

Gate (per the task): one feature at a time; LOOCV **and** walk-forward
(5 cuts: 2024-01-01, 2024-06-01, 2025-01-01, 2025-06-01, 2025-09-01)
must improve the odds — AUC up **and** Brier down at **every** cut,
compared against v4 **at the same cut** (not against the primary cut's
numbers). A feature that fails is discarded, never stacked.

v4 walk-forward baselines per cut (for the comparisons below):

| Cut | v4 AUC | v4 Brier | train / test |
|---|---|---|---|
| 2024-01-01 | 0.6382 | 0.3166 | 172 / 473 |
| 2024-06-01 | 0.6167 | 0.2614 | 222 / 423 |
| 2025-01-01 | 0.6203 | 0.2604 | 322 / 323 |
| 2025-06-01 | 0.6486 | 0.2413 | 401 / 244 |
| 2025-09-01 | 0.6566 | 0.2505 | 435 / 210 |

## Data collected (new)

DefiLlama public API, no key, fetched 2026-12-07 (`fetch_fees.py`,
`fees_revenue_raw.json`, 472/758 slugs have a fees series, 466/758 a
revenue series). Raw daily series are stored; aggregates are computed
as-of the snapshot date 2026-11-14 (windows ending that day), so no
post-snapshot information enters any feature:

- `fees30` / `fees90`: sum of daily fees in the 30 / 90 days ending
  2026-11-14; `rev30` / `rev90`: same for daily revenue.
- Revenue comes from `/summary/fees/{slug}?dataType=dailyRevenue` —
  the `/summary/revenue/*` endpoint returns `Internal Error` for every
  protocol on 2026-12-07 (re-checked for uniswap and veda, with and
  without `dataType`).

Coverage is balanced across the target, so missingness is not the
target in disguise: `log_fees_tvl_ann` present for 290/416 token-record
vs 170/342 pre-token rows; `log_rev_fees` 282/416 vs 160/342;
`fees_growth_c` 276/416 vs 159/342.

## Per-feature results (odds, one feature at a time)

| Feature | Definition | LOOCV AUC / Brier | WF cuts, both better | Verdict |
|---|---|---|---|---|
| `log_fees_tvl_ann` | log10(1 + 12·fees30/TVL) | 0.7290 / 0.2089 | 4/5 — 2025-09-01 Brier +0.0021 worse | REJECTED — fails strict gate at last cut |
| `log_fees90_tvl` | log10(1 + 4·fees90/TVL) | 0.7302 / 0.2083 | 4/5 — 2025-09-01 Brier +0.0017 worse | REJECTED — same pattern |
| `log_rev_tvl_ann` | log10(1 + 12·rev30/TVL) | 0.7303 / 0.2084 | 4/5 — 2025-09-01 Brier +0.0018 worse | REJECTED — same pattern |
| `log_rev90_tvl` | log10(1 + 4·rev90/TVL) | 0.7326 / 0.2074 | 4/5 — 2025-09-01 Brier +0.0006 worse | REJECTED — same pattern, closest miss |
| `fees_growth_c` | fees30/prior-30d − 1, clamped [−1, 5] | 0.7273 / 0.2092 | **5/5** | **PASS** |
| `log_rev_fees` | log10(rev30/fees30), clipped [−3, 0] — revenue-capture proxy | 0.7395 / 0.2054 | **5/5** | **PASS** |
| `multichain` | 1 if n_chains > 1 (snapshot-internal) | 0.7157 / 0.2127 | 1/5 | REJECTED |

Per-cut detail for the two passers (dAUC / dBrier vs v4 at the same cut):

| Cut | `fees_growth_c` | `log_rev_fees` |
|---|---|---|
| 2024-01-01 | +0.0154 / −0.0229 | +0.0261 / −0.0377 |
| 2024-06-01 | +0.0095 / −0.0051 | +0.0141 / −0.0023 |
| 2025-01-01 | +0.0083 / −0.0048 | +0.0124 / −0.0071 |
| 2025-06-01 | +0.0069 / −0.0070 | +0.0096 / −0.0048 |
| 2025-09-01 | +0.0029 / −0.0058 | +0.0102 / −0.0037 |

Missing-data handling (in the harness, and as specified for the TS
port): each new feature is median-imputed from the **training fold**
(medians on the full snapshot: `fees_growth_c` −0.1020,
`log_rev_fees` −0.8308) plus an always-on missing-indicator column.
Dissection (`stage2.py`): the has-fees indicator **alone** passes LOOCV
(0.7283/0.2088) but fails walk-forward at the last two cuts (AUC −0.0003
/ −0.0038, Brier +0.0005 / +0.0028) — the gain is not just "has data".
`fees_growth_c` value-only (no indicator) is LOOCV-neutral (0.7166 /
0.2122) but wins all 5 WF cuts; `log_rev_fees` value-only passes LOOCV
(0.7211/0.2112) and 4/5 WF cuts. The value columns carry real signal
beyond coverage.

## radar-5: the pair

`fees_growth_c` + `log_rev_fees` (each passed individually, so combining
them is allowed — this is not stacking failures):

| Test | v4 | radar-5 | Δ |
|---|---|---|---|
| Odds LOOCV AUC / Brier | 0.7172 / 0.2121 | **0.7379 / 0.2061** | +0.0207 / −0.0060 |
| WF 2024-01-01 | 0.6382 / 0.3166 | **0.6615 / 0.3002** | +0.0233 / −0.0164 |
| WF 2024-06-01 | 0.6167 / 0.2614 | **0.6440 / 0.2594** | +0.0273 / −0.0020 |
| WF 2025-01-01 | 0.6203 / 0.2604 | **0.6328 / 0.2526** | +0.0125 / −0.0078 |
| WF 2025-06-01 | 0.6486 / 0.2413 | **0.6651 / 0.2303** | +0.0165 / −0.0110 |
| WF 2025-09-01 | 0.6566 / 0.2505 | **0.6753 / 0.2397** | +0.0187 / −0.0108 |
| End-to-end Spearman (128 priced peers) | 0.394 | 0.385 | −0.009 (expected: odds are noise for already-priced peers; see v4 VALIDATION.md — this test cannot grade the odds factor and is not an acceptance test) |

Full-fit odds coefficients (radar-5): const −5.3554, log10_tvl +0.1750,
log1p_age +0.2789, n_chains +0.0205, growth −0.0290, cat_rate +4.6364,
eth +0.6580, fees_growth_c **+0.1192**, log_rev_fees **+0.3531**,
miss_fg +0.5043, miss_rf −1.2370. Signs are economically sensible:
growing fees and a higher revenue-capture share predict having a token.

A third feature on top was tried and rejected: fg + rf +
`log_rev90_tvl` gives LOOCV 0.7370 / 0.2068 — slightly **worse** than
the pair (0.7379 / 0.2061). Adding `multichain` to the pair also
worsens LOOCV (0.7361). The pair stays as-is.

Board impact (Python, same size curve): 197 rows, total implied
$1.048B (v4) → $1.081B (radar-5); top-5 identical (Veda, USDD,
Steakhouse Financial, Sentora Curator, DeFi Saver Asset Management);
top-10 overlap 7/10; biggest moves are mid-board (Keyrock 157→88,
Neutral Trade 118→72, Tulipa Capital 115→160, Phoenix Perp 124→169,
Strato CDP 129→91). No wild swings.

## Features NOT usable — rejected by construction

These winner-library features cannot enter this odds model at all,
because they are only observable for protocols that already have a
token — their missingness **is** the target, so any "gain" from them
would be leakage, not signal:

- **FDV / market cap, FDV / Revenue, unlock cliffs, annual inflation,
  NVT / MVRV, velocity (MV=PQ).** All need a token price, supply
  schedule or unlock schedule. Pre-token protocols have none by
  definition, so the feature would be missing for every board row and
  present only for token-record rows.
- **Unlock data sources checked 2026-12-07:** TokenUnlocks has no free
  keyless API; DropsTab and Blockworks Token Unlocks need a paid API
  key; CoinBoss has a keyless `/api/tabs17/unlocks` endpoint but it
  returns only the *next upcoming* unlock as of today (current-state,
  not as-of 2026-11-14) and only for already-tokenised assets. Even if
  fetched, the structural missingness above disqualifies it.
- **Dune:** needs an API key; not pursued, same structural problem for
  tokenomics features.

## Caveats (honest)

- Fees/revenue are **snapshot-time** attributes, like TVL and 7-day
  growth already in v4: a protocol's late-2026 fees are measured after
  its listing date, and for tokenised protocols possibly after launch.
  The same reverse-causality caveat applies to TVL itself, which v4
  already uses; the walk-forward test (train on early-listed, test on
  later-listed) is the guard, and the pair passes it at all 5 cuts.
- The DefiLlama revenue endpoint `/summary/revenue/*` was down
  (`Internal Error`) on 2026-12-07; revenue was fetched through the
  working fees endpoint with `dataType=dailyRevenue` instead.
- Trial count: 6 external + 1 internal single-feature tests, 3
  dissections, 1 pair, 1 triple, 1 pair+internal. The pair's gain is
  broad and consistent (all 5 WF cuts, both metrics, dAUC +0.013 to
  +0.027), not a needle peak — but it is still one more model selected
  on the same snapshot, and the honest held-out AUC is now 0.738 /
  0.665, still below the leaders' claimed ~0.84 / 0.80.

## What remains (blocked, needs user approval)

1. ~~Apply `RADAR5_PATCH.md` to `lib/model.ts` / `main.ts` / README /
   VALIDATION in the v6 copy~~ — DONE 2026-12-07 20:07 WIB.
2. ~~Run `main.ts` twice (determinism: byte-identical outputs), verify
   the TS numbers equal the Python numbers above (LOOCV 0.7379/0.2061,
   WF primary 0.6651/0.2303)~~ — DONE 2026-12-07 20:07 WIB (outputs in
   `/tmp/radar5-out1`, `/tmp/radar5-out2`).
3. Run `node cli/makefun.mjs check` until ok:true, 0 failed.
4. Regenerate the 3 dashboard screenshots from the new board (the v4
   JPEGs show v4 numbers and must not ship with a radar-5 board).
5. Commit + push to https://github.com/calonrajaofficial/token-radar-01
   and resubmit via the kit CLI (no fee), then save the new claim code
   ONLY to `~/workspace/makefun/token-radar-v6-claim-code.txt` and
   update the Drive file "make.fun - Semua Info.txt" (without the code
   value). Steps 3–5 were BLOCKED again 2026-12-07 ~20:10 WIB by a new
   execution-risk check on the repository content and need a new
   plain-words user approval naming them after that failure.

---

# Token Radar radar-4 — Validation Report

All numbers below are computed from the sealed snapshot only
(`snapshot.json`, as_of 2026-11-14, 758 protocols, 40 watchlist slugs).
Nothing is invented, and nothing comes from outside the snapshot. The
program recomputes the headline metrics at runtime (`validateModel`
in `lib/model.ts`), so `data.js` never quotes a stale validation; the
offline cross-check in Python reproduced the same numbers (the board
matches the independent Python implementation row for row, and the
validation metrics match to 3 decimals, except the end-to-end
Spearman for radar-4: 0.394 in TypeScript vs 0.397 in Python, a
floating-point difference in the IRLS solves that changes no
conclusion).

## The model

```
sizeValue  = 10 ^ (2.8066 + 0.5517 × log10(tvl_usd))
launchOdds = logistic([-6.3063, 0.1941, 0.2680, 0.0184, -0.0314, 5.0476, 0.6062]
             · [1, log10(tvl), log1p(age_days), n_chains, growth_pct_clamped,
                category_token_rate_loo, ethereum_main])
implied    = max(1, round(sizeValue × launchOdds))
```

- **Size curve.** Huber log-log regression (c = 1.345) of log10(market
  cap) on log10(TVL), fitted on the 128 tokenized peers (mcap_usd > 0
  and tvl_usd > 0). In-sample R² 0.193, residual SD 0.902 in log10.
  The market pays a smaller multiple per dollar of TVL the bigger the
  protocol gets: 0.47x at $10M, 0.17x at $100M, 0.06x at $1B, 0.02x
  at $10B of TVL.
- **Launch odds.** Logistic regression (IRLS, ridge 1e-4) of "has a
  token record" (CoinGecko listing, symbol or market cap; 416/758 =
  54.9%) on log10(TVL), log1p(age), chain count, clamped 7-day
  growth, the leave-one-out token-record rate of the protocol's
  category (shrunk toward the global rate with prior 4), and an
  Ethereum-main dummy. In-sample AUC 0.729, Brier 0.208.
- **Why multiply.** The size curve is E[mcap | TVL, launched]; the
  odds are P(launched | profile). Their product is the expected value
  of a launch. The odds are not a fudge factor: they are a fitted
  probability on their own prediction task (below).

## Held-out test 1 — leave-one-out cross-validation (LOOCV)

| Model | Metric | Value |
|---|---|---|
| Size curve (Huber log-log) | RMSE in log10(mcap) | **0.913** |
| Flat global median multiple (0.2138x) | RMSE | 1.003 |
| radar-3 shrunk per-category median | RMSE | 1.032 |
| Launch odds (full spec) | AUC / Brier | **0.717 / 0.212** |
| Launch odds, logTVL + age only | AUC / Brier | 0.602 / 0.242 |
| Launch odds, base + category rate | AUC / Brier | 0.704 / 0.215 |
| Launch odds, category rate only | AUC / Brier | 0.615 / 0.229 |

The size curve beats both flat-multiple baselines out of sample. The
odds model beats every simpler variant; the category rate carries most
of the signal (Lending 0.79, Dexs 0.74, Risk Curators 0.13 token-record
rates), and the Ethereum dummy is the only extra term that improved
both held-out tests.

## Held-out test 2 — walk-forward (listed before / after 2025-06-01)

| Model | Metric | Value |
|---|---|---|
| Size curve | RMSE on 20 test peers (train 75) | 1.089 |
| Size curve, test-mean baseline | RMSE | 1.031 |
| Size curve, flat median on same split | RMSE | 1.259 |
| Launch odds | AUC / Brier on 244 test rows (train 401) | **0.649 / 0.241** |
| Launch odds, base-rate baseline | Brier | 0.299 |

The odds model passes walk-forward cleanly (the walk-forward
category rate is computed from training rows only, so nothing leaks).
The size curve passes against the flat multiple at every cut tested
(2024-01-01: 0.900 vs 1.017; 2024-06-01: 0.942 vs 1.063; 2025-01-01:
0.971 vs 1.129; 2025-06-01: 1.089 vs 1.259; 2025-09-01: 1.126 vs
1.312), but it does **not** beat a training-mean baseline on late
cuts (R² −0.41 at 2025-06-01). The curve's level drifts across
listing cohorts: it is a cross-sectional fit, not a time-stable law.
That is a real limit of this model, stated here rather than hidden.
It is also why the bootstrap rank ranges are wide (median width 34
ranks) and why the board should be read with its ranges, not as
point estimates.

## End-to-end test — leave-one-out ranking of the 128 priced peers

For each priced peer, fit both pieces without it, predict its implied
value, and rank-correlate with its actual market cap (Spearman):

| Predictor | Spearman |
|---|---|
| radar-4 (curve × odds) | 0.394 |
| Size curve alone | 0.411 |
| radar-3 (shrunk category median) | 0.387 |
| Flat median multiple | 0.416 |
| TVL alone | 0.439 |

Read honestly: ranking priced peers by TVL alone is hard to beat,
because market cap is strongly size-driven, and the odds factor costs
a little ranking accuracy there (0.394 vs 0.411). That test cannot
grade the odds factor — every priced peer has already launched, so
launch odds are noise for them. The odds factor is kept because it is
validated on its own task (above) and because an expected value is
the right quantity for a board of protocols that have not launched
yet. If the competition scored boards by how well they rank already-
priced tokens, the odds factor should be dropped; it scores boards of
pre-token protocols, where launch probability is the point.

## Terms tried and rejected

| Term | Result |
|---|---|
| Category offsets on the size curve | LOOCV RMSE 0.926 vs 0.913 base — rejected |
| Age / growth / chain-count terms on the size curve | LOOCV 0.920 / 0.917 / 0.911 vs 0.913; combined 0.921 — rejected |
| Quadratic log-TVL term on the size curve | LOOCV 0.919, walk-forward 1.085 vs 1.060 — rejected |
| Age-bucket dummies on the odds | LOOCV AUC 0.734, Brier 0.206, but walk-forward Brier 0.333 — worse than the 0.299 base rate — rejected |
| logTVL × log-age interaction on the odds | LOOCV AUC 0.709, walk-forward AUC 0.630 vs 0.649 base — rejected |
| TVL-percentile term on the odds | No gain on either test — rejected |
| Target "priced token" (mcap > 0) instead of "any token record" | LOOCV AUC 0.623, Brier 0.137 vs base-rate 0.140 — barely better than guessing the base rate — rejected as the odds target |

The leader's reported AUC of 0.84 / 0.80 was **not** reproduced from
this snapshot with any feature set tried here; the best honest
held-out AUC on this data is 0.717 (LOOCV) / 0.649 (walk-forward).
No metric in this file is copied from a competitor's claim.

## Uncertainty — bootstrap rank ranges

200 seeded bootstrap refits (peers resampled for the curve, all rows
resampled for the odds) give every row a 5th–95th percentile rank
range, stored on the row as `rank_lo` / `rank_hi` and shown on the
detail view. The bootstrap is seeded (mulberry32, seed 20261114), so
both grader runs produce the same bytes — verified: two runs of
`main.ts` are byte-identical. Median rank-range width is 34 ranks;
the top row (Veda) is 1–3, i.e. robustly at the top.

## Accounting — all 758 protocols

| Group | Count |
|---|---|
| On the board | 197 |
| Pre-token, excluded by category | 129 |
| Pre-token, excluded, versioned name | 11 |
| Pre-token, excluded, wrapped/staked name | 5 |
| Pre-token, excluded, exchange-prefixed name | 0 |
| Token record, priced (mcap > 0) | 128 |
| Token record, non-positive mcap sentinel | 16 |
| Token record, unpriced (record but no mcap) | 272 |
| **Total** | **758** |

The live-token view shows the top 24 of the 416 token-record
protocols by market cap.

## radar-4 vs radar-3

- Total implied value: $1.05B (radar-4) vs $7.61B (radar-3).
- Median implied value: $3.1M vs $4.3M.
- Top 5 radar-4: Veda $39.3M, USDD $39.2M, Steakhouse Financial
  $27.0M, DeFi Saver Asset Management $22.6M, Sentora Curator $20.6M.
- Top 5 radar-3: Steakhouse Financial $1,642.7M, Sentora Curator
  $1,555.5M, Gauntlet $985.9M, Polymarket International $372.5M,
  Nonce Capital $214.2M.
- Ranks changed: 195 of 197. Top-10 overlap: 4 of 10.
- The mega-TVL curators fall hardest: the size curve discounts very
  large TVL, and their categories rarely launch tokens.

## Methods note

- Huber IRLS (c = 1.345, robust scale 1.4826 × MAD, 100 iterations,
  tolerance 1e-10); logistic IRLS (ridge 1e-4, 60 iterations,
  tolerance 1e-8); AUC by Mann-Whitney with average ranks for ties;
  Spearman by Pearson on average ranks.
- Age unknown (113 protocols) uses 180 days; missing 7-day growth
  (4 protocols) uses 0 after clamping. Both conventions are the same
  as radar-3's.
- The snapshot row `autofinance` carries mcap_usd −1, a sentinel,
  not a price; it is excluded from the size-curve peers by the
  mcap_usd > 0 rule.

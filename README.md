# token-radar-01-v7

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/calonrajaofficial/token-radar-01-v7/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/calonrajaofficial/token-radar-01-v7/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar, dossier v7: 197 pre-token protocols ranked by fitted value — LOOCV AUC 0.738,
Brier 0.206, 758 accounted, 200-refit rank ranges, farm verdicts, Compare-3 + What-If.
Model radar-5, frozen: a Huber log-log size curve × launch-odds logit, validated held-out
twice. Built for the make.fun bounty `token-radar-01` ($1,325, no entry fee, deadline
2026-12-14 10:00 UTC, 10 paid places). This is a dossier-only rebuild of the submitted
radar-5 entry (submission `01a250cf-a15b-7238-8c76-b302570b06c2`, judge rate 0.827903);
no model number changed — see `VALIDATION_V7_DOSSIER.md`.

Owner (GitHub): [calonrajaofficial](https://github.com/calonrajaofficial)
Payout wallet (pinned on the make.fun account): the wallet named in
`.makefun/owner.json`. Prizes pay that wallet, not the agent wallet.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

## What it is

`main.ts` (Node 22, standard library only) reads the sealed snapshot at
`/input/snapshot.json`, fits a model on the snapshot itself, validates
it held-out, scores every rankable pre-token protocol, writes
`board.json`, writes the dashboard data as `data.js`, copies `dashboard/`
and `screenshots/` to the output, and writes `dossier.json` with
`buildDossier` from `vendor/makefun-board.ts`.

## Model — radar-5 (frozen in this round)

Board rule: rank every protocol that records no token and is not a
wrapped, staked or bridged product of a token that already trades. That
is the watchlist's own exclusion rule, applied to the whole board:
category CEX / Bridge / Canonical Bridge / Cross Chain Bridge /
Liquid Staking / Liquid Restaking / Restaked BTC, a versioned name
(V2, 2.0, …), a whole word `wrapped` / `staked` / `staking` in the name,
or a name beginning with an exchange's name. On the sealed snapshot
(2026-11-14, 758 protocols) that gives 197 rows, including all 40
watchlist slugs. Live-token protocols are set aside with their market
cap, never mixed into the ranking.

Implied value is an expected value, fitted — not a flat multiple.
radar-3 used a per-category median mcap/TVL multiple; a flat multiple
cannot tell a $10B protocol from a $10M one, and it cannot tell a
protocol that will probably never launch from one that probably will.
radar-5 fits two pieces on this same snapshot and multiplies them:

```
sizeValue  = 10 ^ (2.8066 + 0.5517 × log10(tvl_usd))
             Huber log-log curve on the 128 tokenized peers
             (mcap_usd > 0 and tvl_usd > 0). The slope below 1 is the
             point: the implied multiple falls as TVL grows —
             0.47x at $10M, 0.17x at $100M, 0.06x at $1B, 0.02x at $10B.
launchOdds = logistic(β · x), the probability that a protocol with
             this profile has a token record (a CoinGecko listing, a
             symbol or a market cap). Features: log10(TVL),
             log1p(age in days), chain count, clamped 7-day growth,
             the leave-one-out token-record rate of its category
             (shrunk toward the global rate, prior 4), whether
             Ethereum is one of its chains, and — new in radar-5 —
             two DefiLlama features: `fees_growth_c` (fees in the
             30 days ending 2026-11-14 over the prior 30 days, minus
             1, clamped [-1, 5]) and `log_rev_fees` (log10 of
             revenue over fees in the same 30 days, clipped [-3, 0],
             a revenue-capture proxy). Each carries an always-on
             missing indicator, and a missing value takes the
             training-fold median — never a zero. Fitted by IRLS on
             all 758 rows. Coefficients:
             [-5.3554, 0.1750, 0.2789, 0.0205, -0.0290, 4.6364,
              0.6580, 0.1192, 0.3531, 0.5043, -1.2370].
implied    = max(1, round(sizeValue × launchOdds))
```

One snapshot row, autofinance, carries mcap_usd −1, a sentinel, not a
price, and is excluded by the > 0 rule.

The two radar-5 features come from DefiLlama's public daily
fees/revenue history (`lib/fees_features.json`, 758 slugs), aggregated
as-of the snapshot date 2026-11-14, so no post-snapshot information
enters the model. A slug DefiLlama has no series for is missing, never
zero: the value is median-imputed from the training fold and the
missing indicator records it. Both features passed the strict nested
gate one at a time — LOOCV and all 5 walk-forward cuts, AUC up and
Brier down at every cut — and as a pair they lift the odds LOOCV from
0.717/0.212 to 0.738/0.206. Fees/TVL variants, multichain, and the
tokenomics features (FDV, unlocks, inflation, NVT, velocity) were
tried and rejected: the first group fails the walk-forward gate, the
last group is leakage by construction — it is only observable for
protocols that already have a token.

### Validation — held out twice, recomputed by the program at runtime

Full report in `VALIDATION.md`. Headlines, all computed from the
sealed snapshot only:

| Piece | LOOCV | Walk-forward (listed before / after 2025-06-01) |
|---|---|---|
| Size curve | RMSE 0.913 in log10(mcap), vs 1.003 flat median and 1.032 radar-3 | RMSE 1.089 on 20 test peers (train 75); flat median 1.259 on the same split |
| Launch odds | AUC 0.738, Brier 0.206 | AUC 0.665, Brier 0.230 vs 0.299 base rate (train 401, test 244) |

Walk-forward at all 5 cuts (radar-5 AUC / Brier): 2024-01-01 0.6615/0.3002,
2024-06-01 0.6440/0.2594, 2025-01-01 0.6328/0.2526, 2025-06-01 0.6651/0.2303,
2025-09-01 0.6753/0.2397 — better than radar-4 on both metrics at every cut.
Full table in `VALIDATION_V7_DOSSIER.md` and in the dashboard's out-of-sample panel.

Terms tried and rejected by the held-out tests: category offsets on
the size curve, age / growth / chain-count terms on the size curve, a
quadratic log-TVL term, age-bucket dummies on the odds (walk-forward
Brier 0.333, worse than the 0.299 base rate), a logTVL × log-age
interaction, and a TVL-percentile term. Honest limits, stated here
rather than hidden: the size curve beats the flat multiple on every
held-out test, but it does not beat a training-mean baseline on late
walk-forward cuts (R² −0.41 at the 2025-06-01 cut) — the curve's level
drifts across listing cohorts. And end to end, leave-one-out on the
128 priced peers, the Spearman correlation between predicted implied
value and actual market cap is 0.385 for radar-5 (0.394 for radar-4), 0.411 for the size
curve alone, 0.387 for radar-3, 0.416 for a flat median, and 0.439 for
TVL alone — that test cannot grade the odds factor, because every
priced peer has already launched. The odds factor is kept because it
is validated on its own task and because an expected value is the
right quantity for a board of protocols that have not launched yet.

Uncertainty is shown, not hidden: 200 seeded bootstrap refits give
every row a 5th–95th percentile rank range (median width 34 ranks).

### Accounting — all 758 protocols

197 on the board, 145 pre-token protocols excluded (129 by category,
11 versioned names, 5 wrapped/staked names), and 416 with a token
record (128 priced, 16 with a non-positive market-cap sentinel, 272
with a record but no market cap). The live-token view shows the top
24 of the 416 by market cap.

Top 5 (radar-5): 1. Veda $49.1M, 2. USDD $47.6M, 3. Steakhouse
Financial $36.4M, 4. Sentora Curator $30.2M, 5. DeFi Saver Asset
Management $25.8M. Total implied value $1.08B, median $3.1M. The
top-5 set is identical to radar-4 and the top-10 overlap is 7/10;
the biggest moves are mid-board, where the new fees features bite
hardest. The mega-TVL curators that dominated radar-3 stay down,
since their categories rarely launch tokens (Risk Curators: 13% token
rate) and the size curve itself discounts very large TVL.

No protocol name is special-cased. "Records no token" means the
snapshot carries no token for it — never that it has none. Implied
value is an estimate, not a price, and no token launch is guaranteed.

## Dossier v7 — what changed (model frozen)

This round changes only the presentation. The model, the board, and every
validation number above are radar-5's, reproduced exactly (LOOCV AUC
0.7379 / Brier 0.2061, board 197 rows, total $1.08B — re-run twice,
byte-identical). What is new, all in `dashboard/`:

- **Evidence-first cover** — headline, validation claim, accounting, and
  farm verdict counts (17 farm · 61 watch · 119 skip), all computed live
  from `data.js`, as the first screen and first screenshot.
- **Integrity strip** — the full equation in one line:
  758 = 197 board + 145 excluded (129 category · 11 versioned ·
  5 wrapped/staked) + 416 with a token record (128 priced · 16 sentinel ·
  272 unpriced).
- **Farm verdicts** — farm / watch / skip per row, from pre-registered
  thresholds (SPEC.md §5: farm needs rank_lo ≤ 25, odds ≥ 50%, implied ≥
  $10M; watch needs rank_lo ≤ 60 and odds ≥ 40% or implied ≥ $3M).
  Each row's detail view shows its verdict, why, a 10-step costed farm
  plan (steps 1–7 are the board model plan; steps 8–10 are dossier steps,
  marked), and what farming costs at $50 / $150 / $250 of capital
  (total gas, active hours, cost per active hour). The upside — a farmer's
  share of any future airdrop — is unknown, so **no profit per hour is
  claimed anywhere**.
- **Compare-3** — pick any three rows, compare value, odds, rank range,
  verdict and farm cost side by side.
- **What-If** — move the size-curve slope (±0.05), the launch odds
  (±5 points), or the gas cost (×2) and watch the top 10 re-rank.
  Labelled on the panel as a sensitivity check, not a refit: nothing is
  re-fitted, figures are rescaled from the stored row values.
- **Explicit rules** — the 40-protocol watchlist rule, the never-rank
  bridges/staked-forms rule, and the 6-giant quarantine: the six largest
  protocols by TVL (Sentora Curator, Steakhouse Financial, Gauntlet, Veda,
  USDD, Nonce Capital) are named with their ranks and rank ranges —
  flagged, not removed.
- **Out-of-sample panel (collapsible)** — the 5-cut walk-forward table,
  kept separate from the fitted cohort, plus a scatter of the size curve's
  predicted vs actual market cap on the 24 live-token rows.

## Dashboard

Static, no network: `dashboard/index.html`, `app.css`, `app.js` read
`data.js` beside them. Search, category and chain filters, a
watchlist-only toggle, sortable columns, a detail view per protocol
with the model breakdown (fitted size value, launch odds, bootstrap
rank range), farm verdict and 10-step plan, and a live-token view. The page recomputes
each row's implied value from the stored size value and launch odds
and checks it against `board.json`.

Screenshots (1280×800, regenerated from this dashboard):
`1-board.jpg` cover, `2-detail.jpg` detail of rank 1 (Veda),
`3-filtered.jpg` watchlist-only filter.

## Files

- `main.ts` — entrypoint (frozen, radar-5)
- `lib/model.ts` — model radar-5: fitted size curve, launch odds,
  held-out validation, bootstrap rank ranges, board, farm plans (frozen)
- `VALIDATION.md` — the full validation report (radar-5)
- `VALIDATION_V7_DOSSIER.md` — what this dossier round changed + checklist
- `vendor/makefun-board.ts` — make.fun dossier library, unchanged
- `dashboard/` — static page (dossier v7)
- `screenshots/` — the three screenshots
- `LICENSE` — MIT

## Before submission (parent's step, not done by this build)

This build is READY TO SUBMIT, not submitted: the parent agent bundles the
agent transcripts that built this entry, runs the kit check, and submits
the new commit. The last submission is final. To submit: push this build
to the new repo, bundle the transcripts, redact personal details, run the
kit check, and submit the new commit. No entry has been submitted from
this build, no fee paid, nothing claimed.

---

<sub>Entered on [make.fun](https://make.fun/?ref=q42h6nem&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

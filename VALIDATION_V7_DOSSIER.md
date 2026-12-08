# VALIDATION — dossier round v7 (radar-7)

- **Date:** 2026-12-08 (build session, ~12:45–13:30 WIB)
- **Bounty:** token-radar-01 — Build the best token launch radar ($1,325, no fee, 10 paid)
- **What this round is:** DOSSIER-ONLY. The model is radar-5, frozen. No model trial ran
  in this round (model trial N stays ≥35). See `SPEC.md` + `VERSION_LEDGER.md` §4
  (pre-registered before any build line) and the research report
  `~/workspace/makefun/rank-rebuild-research-radar-2026-12-08.md`.
- **Submitted version (do not touch):** radar-5, submission
  `01a250cf-a15b-7238-8c76-b302570b06c2`, judge rate 0.827903, rank 18.522/33.604.

## 1. Model freeze — proof the model did not move

Frozen files, sha256 vs build-v6 (recorded in `FROZEN_HASHES.md`, re-checked after build):

| File | sha256 | vs build-v6 |
|---|---|---|
| main.ts | 440b349bcb79b8c71e6a75c3f12f138f75b882f60f9920ae4161e075b541971d | identical |
| lib/model.ts | 654762e1c8747b85927d32d7c671c265e197914ecf65387f5b4c5caf27d99303 | identical |
| lib/fees_features.json | a18dac7a7d23fc4d2efa03025fbc249e3012b83f397353065faaaef9e4876cb8 | identical |
| vendor/makefun-board.ts | 9ca51b6e5cd84fe46cb0efa61e2ea99365a1fb0e21f2b75e6007f977f0dc326e | identical |

`MODEL_VERSION = 'radar-5'` (lib/model.ts line 141).

Local re-runs (fresh kit snapshot, level 157 kit, sealed snapshot 2026-11-14), run twice:

| Check | Run 1 | Run 2 | Expected (radar-5) |
|---|---|---|---|
| Odds LOOCV AUC / Brier | 0.7379 / 0.2061 | 0.7379 / 0.2061 | 0.7379 / 0.2061 |
| Size LOOCV RMSE | 0.9132 | 0.9132 | 0.9132 |
| Odds WF (2025-06-01) AUC / Brier | 0.6651 / 0.2303 | 0.6651 / 0.2303 | 0.6651 / 0.2303 |
| Board rows | 197 | 197 | 197 |
| Board total implied | $1,080,516,421 | $1,080,516,421 | $1.08B |
| Top-5 | Veda, USDD, Steakhouse, Sentora, DeFi Saver | identical | identical |
| Outputs run 1 vs run 2 | byte-identical (`diff -r` clean) | — | byte-identical |

## 2. What changed (dossier only — `dashboard/` + `README.md`)

| # | Change | File(s) |
|---|---|---|
| 1 | Evidence-first cover (headline + LOOCV/WF + 758 + verdict counts, all computed live from data.js) | dashboard/app.js `cover()`, app.css `.cover` |
| 2 | Integrity strip (full 758 equation in one line) | app.js `integrityStrip()`, app.css `.strip` |
| 3 | Verdict column on the board + rank range shown per row | app.js `boardTable()`, `verdictOf()` |
| 4 | Compare-3 panel (3 pickers + side-by-side table) | app.js `comparePanel()` |
| 5 | What-If sensitivity panel (slope ±0.05, odds ±5 pts, gas ×2; labelled "no refit") | app.js `whatIfPanel()` |
| 6 | Farm verdicts + 10-step costed plan + 3-level cost table in the detail view | app.js `verdictOf()`, `farmSteps()`, `farmEconomics()`, `economicsTable()` |
| 7 | Explicit rules panel + 6-giant quarantine (named, flagged, not removed) | app.js `rulesPanel()` |
| 8 | Collapsible OOS panel: 5-cut WF table + live-scatter (24 live rows) | app.js `oosPanel()` |
| 9 | README rebuilt from readme_template (3 badges, repo token-radar-01-v7) | README.md |
| 10 | Title/meta updated to the evidence-numbered title | dashboard/index.html |

Farm-plan note (honest): `board.json` keeps the 7-step model plan from frozen
`lib/model.ts` (gate allows 3–12 steps). The dashboard detail view shows 10 steps:
the same 7 steps plus 3 dossier steps (pre-exit eligibility check, two-tranche
unwind, post-farm cost review), each marked "(dossier)". No model number changes.

Farm-economics honesty note: the cost table prices the COST side only (gas from the
plan's own per-step figures + active hours from the plan's stated times). The upside —
a farmer's share of any future airdrop — is unknown, so no profit-per-hour is claimed
anywhere in the dashboard, README, or this file. The verdict is a prioritisation signal
from the model's own numbers, not a profit promise.

What-If honesty note: the panel rescales stored size values / launch odds and re-sorts.
It never re-fits the model, and the panel says so. A row that only leads under a moved
assumption is labelled as not a confident pick.

## 3. Walk-forward, all 5 cuts (radar-5 pair — from VALIDATION_V6.md, Python harness)

| Cut | Train / test | radar-4 AUC / Brier | radar-5 AUC / Brier | Δ AUC / Brier |
|---|---|---|---|---|
| 2024-01-01 | 172 / 473 | 0.6382 / 0.3166 | 0.6615 / 0.3002 | +0.0233 / −0.0164 |
| 2024-06-01 | 222 / 423 | 0.6167 / 0.2614 | 0.6440 / 0.2594 | +0.0273 / −0.0020 |
| 2025-01-01 | 322 / 323 | 0.6203 / 0.2604 | 0.6328 / 0.2526 | +0.0125 / −0.0078 |
| 2025-06-01 | 401 / 244 | 0.6486 / 0.2413 | 0.6651 / 0.2303 | +0.0165 / −0.0110 |
| 2025-09-01 | 435 / 210 | 0.6566 / 0.2505 | 0.6753 / 0.2397 | +0.0187 / −0.0108 |

Pair beats radar-4 on both metrics at all 5 cuts. The dashboard OOS panel shows this
same table (hardcoded from this report, with the source named on the panel).

## 4. Farm verdicts (pre-registered thresholds, SPEC.md §5)

- farm: rank_lo ≤ 25 AND launch_odds ≥ 0.50 AND implied ≥ $10M
- watch: rank_lo ≤ 60 AND (launch_odds ≥ 0.40 OR implied ≥ $3M)
- skip: everything else
- Counts on the frozen board (computed live by the dashboard, verified in Python from
  board.json): **farm 17 · watch 61 · skip 119** (total 197). Thresholds were written
  before any verdict was seen and were NOT retuned after seeing the counts.

## 5. Dossier checklist (§9 radar-dossier-mastery)

- [x] Integrity strip visible on the dashboard with the full 758 equation
- [x] Bootstrap rank ranges shown per row, from the same model as the board
      (board sub-line + detail view; 200 seeded refits, median width 34)
- [x] Compare-3 + What-If dossier working offline (data.js only, no network)
- [x] Farm plans costed, with verdicts (farm / watch / skip) — 10-step plan in detail view
- [x] Cover states headline, validation, accounting, verdict count — all derivable from the dossier
- [x] Explicit rules written (watchlist, quarantine, never-rank list)
- [~] Provenance audit: zero `partial_usage_lines`, zero `cost_unpriced` — PARTIAL (see below)
- [x] Total repo size measured and recorded; tie-break risk assessed (see §6)
- [x] README carries the 3 make.fun badges at the top

Provenance note: every cost in the dossier is priced from the snapshot or from the
plan's own stated gas assumptions (labelled as assumptions). `partial_usage_lines` /
`cost_unpriced` are bundle-time flags about the transcript bundle's usage rows — the
builder cannot clear them; the parent attaches the usage rows at bundle time. 9 of the
top 10 entries carry the same flags, so this is hygiene, not a gap-closer. Recorded
honestly, not claimed as fixed.

## 6. Byte budget

Repo total (measured at staging, 2026-12-08 ~13:40 WIB): **663,080 bytes** — under the
~700 KB budget (radar-5 was 554,076 B; dossier added 109,004 B). Largest files:
screenshots 425,044 B total (each ≤ 512 KB gate), lib/fees_features.json 55,025 B,
lib/model.ts 52,072 B, dashboard/app.js 50,671 B. The total stays well under the ~1.3 MB
top-10 median, preserving the byte tie-break advantage (only rank-7's 513,700 B was
smaller than radar-5's 554,076 B in the top 10; this build is larger than radar-5 but
still less than half the top-10 median).

## 7. What this round does NOT claim

- No judge-rate gain is estimated. Honest bounds from the research report: lower bound 0
  (the judge may weigh model numbers only, which did not change), upper bound +0.1365
  (exactly reaching the rank-10 cutoff 0.964424). No point estimate is given.
- No leader number is used anywhere (.84/.80, Brier 0.199, WF ×2.37 are unverified
  title claims from withheld sources and are not in this entry).
- Screenshots: regenerated from the new dashboard (cover first) — see the build report
  for the regeneration evidence. If regeneration was not possible in the build VM, it is
  recorded there as the one open parent step.

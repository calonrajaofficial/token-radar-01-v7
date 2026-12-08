// Token Radar — the runnable entrypoint for bounty token-radar-01,
// model radar-5.
//
// What this file does, in plain order:
//   1. find the sealed DefiLlama snapshot (a JSON file, or a directory
//      holding snapshot.json) and read it as text;
//   2. hand it to the radar-5 model in lib/model.ts, which fits a Huber
//      log-log size curve and a launch-odds logit on the snapshot
//      itself, validates both held-out, bootstraps rank ranges, and
//      returns a ranked board plus the dashboard payload;
//   3. refuse to continue if the board would fail the competition gate
//      (a missing watchlist slug, a broken rank order, a farm plan that
//      is too short or too long, a non-positive implied value);
//   4. write board.json and data.js into the output directory;
//   5. copy the static dashboard and the three screenshots there;
//   6. write dossier.json last, because the dossier is a summary of the
//      finished output directory and the grader rebuilds it from the
//      same files and compares the bytes.
//
// Nothing here fetches anything from the network and nothing here
// invents a protocol, a price or a rank: every number on the board
// comes from the snapshot through lib/model.ts. The only dependencies
// are the Node 22 standard library and the two local modules below.
//
// Running it outside the grader's container:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
// The --output flag wins over MAKEFUN_OUTPUT_DIR, which wins over the
// grader default of /output. Likewise --input defaults to /input, the
// sealed mount inside the grader.

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MODEL,
  boardIssue,
  buildRadar,
  dataScript,
  parseFeesFeatures,
  parseSnapshot,
} from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

// The directory this file lives in, so the dashboard and screenshots
// are found relative to the repository no matter where the caller
// invoked node from.
const repositoryRoot = fileURLToPath(new URL('.', import.meta.url));

// Limits the grader enforces on the finished output. The text cap
// shapes how long the dossier's prose may be; the image caps refuse
// an oversized or over-numerous screenshot set. These numbers come
// from the competition's reference gate, they are not tuned here.
const DOSSIER_TEXT_LIMIT_BYTES = 65_536;
const SCREENSHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const DOSSIER_DASHBOARD_LIMITS = { max_files: 400, max_bytes: 4_194_304 };

// A screenshot filename the gate accepts: it must start with a
// letter, a digit or an underscore, then up to 127 characters of
// letters, digits, dots, underscores or hyphens.
const ACCEPTABLE_IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

// The entry needs exactly three screenshots — the board, one detail
// view and one filtered view — and the gate refuses fewer than that.
const REQUIRED_SCREENSHOT_COUNT = 3;

/**
 * Print a message to stderr and stop the process with the given
 * code. Every fatal problem in this file goes through here, so the
 * exit codes stay deliberate: 2 means the caller gave us no usable
 * snapshot, 1 means the entry itself is not submittable.
 */
function fail(message: string, code: number): never {
  process.stderr.write(message);
  process.exit(code);
}

/**
 * Read one `--name value` or `--name=value` argument from the
 * command line, falling back when the flag is absent. The `=` form
 * is checked second so an explicit `--name value` pair always wins
 * over a `--name=value` spelling of the same flag.
 */
function cliValue(flag: string, fallback: string): string {
  const spaced = process.argv.indexOf(`--${flag}`);
  if (spaced >= 0 && spaced + 1 < process.argv.length) {
    return process.argv[spaced + 1]!;
  }
  const joined = process.argv.find((token) => token.startsWith(`--${flag}=`));
  if (joined === undefined) return fallback;
  return joined.slice(flag.length + 3);
}

/**
 * Turn the --input value into the snapshot file to read. A value
 * that already names a .json file is used as-is; anything else is
 * treated as the directory that holds snapshot.json.
 */
function snapshotPath(rawInput: string): string {
  if (rawInput.endsWith('.json')) return rawInput;
  return join(rawInput, 'snapshot.json');
}

/**
 * Copy every regular file from one directory into another, creating
 * the destination first, and skipping hidden entries (names that
 * start with a dot). Subdirectories are not copied: the dashboard
 * and the screenshots are both flat folders. The returned list is
 * the copied filenames, in directory order, which the caller uses
 * to count screenshots and to name them in the final summary.
 */
function copyFlat(sourceDir: string, targetDir: string): string[] {
  if (!existsSync(sourceDir)) return [];
  mkdirSync(targetDir, { recursive: true });
  const copied: string[] = [];
  for (const entryName of readdirSync(sourceDir)) {
    if (entryName.startsWith('.')) continue;
    const sourcePath = join(sourceDir, entryName);
    if (!statSync(sourcePath).isFile()) continue;
    copyFileSync(sourcePath, join(targetDir, entryName));
    copied.push(entryName);
  }
  return copied;
}

/**
 * Check the copied screenshots the way the gate will: there must be
 * at least three of them, and every filename must match the pattern
 * above. A failure here is fatal, because a board with no proof
 * screenshots is not a submittable entry.
 */
function checkShots(copiedNames: string[]): void {
  if (copiedNames.length < REQUIRED_SCREENSHOT_COUNT) {
    const plural = copiedNames.length === 1 ? '' : 's';
    fail(
      `token radar: screenshots/ holds ${copiedNames.length} image${plural}: hand in 3, the board, a detail view and a filtered view\n`,
      1,
    );
  }
  for (const shotName of copiedNames) {
    if (!ACCEPTABLE_IMAGE_NAME.test(shotName)) {
      fail(
        `token radar: screenshots/${shotName}: a name is letters, digits and . _ -, 1 to 128 characters\n`,
        1,
      );
    }
  }
}

// ---- Step 1: locate and read the snapshot. ----------------------

const inputFile = snapshotPath(cliValue('input', '/input'));
if (!existsSync(inputFile)) {
  fail(
    `token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`,
    2,
  );
}
const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const fees = parseFeesFeatures(readFileSync(join(repositoryRoot, 'lib', 'fees_features.json'), 'utf8'));

// ---- Step 2: fit, validate, score, and gate the board. ----------

const { board, radar } = buildRadar(snapshot, MODEL, fees);
const gateProblem = boardIssue(board, snapshot);
if (gateProblem !== null) {
  fail(`token radar: the model wrote a board the gate refuses: ${gateProblem}\n`, 1);
}

// ---- Step 3: write the board and the dashboard payload. --------

const outputDir = cliValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
mkdirSync(outputDir, { recursive: true });
const boardPath = join(outputDir, 'board.json');
const dataPath = join(outputDir, 'data.js');
writeFileSync(boardPath, `${JSON.stringify({ rows: board })}\n`);
writeFileSync(dataPath, dataScript(radar));

// ---- Step 4: copy the dashboard and the screenshots. -----------

const dashboardTarget = join(outputDir, 'dashboard');
const screenshotsTarget = join(outputDir, 'screenshots');
copyFlat(join(repositoryRoot, 'dashboard'), dashboardTarget);
const shotNames = copyFlat(join(repositoryRoot, 'screenshots'), screenshotsTarget);
checkShots(shotNames);

// ---- Step 5: write the dossier last, then summarise. ----------

const dossierPath = join(outputDir, 'dossier.json');
writeFileSync(
  dossierPath,
  buildDossier(outputDir, {
    text_max_bytes: DOSSIER_TEXT_LIMIT_BYTES,
    screenshots: SCREENSHOT_LIMITS,
    dashboard: DOSSIER_DASHBOARD_LIMITS,
  }),
);

const totalImplied = board.reduce((n, r) => n + r.implied_value_usd, 0);
process.stdout.write(
  `token radar radar-5: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside), total implied $${totalImplied}\n` +
    `token radar radar-5: size curve log10(mcap) = ${radar.size_curve.intercept.toFixed(4)} + ${radar.size_curve.slope.toFixed(4)} x log10(tvl) on ${radar.size_curve.peers} peers, LOOCV RMSE ${radar.validation.size_curve.loocv_rmse}, walk-forward RMSE ${radar.validation.size_curve.walkforward_rmse}\n` +
    `token radar radar-5: launch odds LOOCV AUC ${radar.validation.odds.loocv_auc}, Brier ${radar.validation.odds.loocv_brier}; walk-forward AUC ${radar.validation.odds.walkforward_auc}, Brier ${radar.validation.odds.walkforward_brier}\n` +
    `token radar: wrote ${join(outputDir, 'board.json')}, ${join(outputDir, 'data.js')}, ${join(outputDir, 'dashboard')} (3 files), ${join(outputDir, 'screenshots')} (${shotNames.length} images) and ${join(outputDir, 'dossier.json')}\n`,
);

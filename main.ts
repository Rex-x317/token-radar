// Token Radar entrypoint (model radar-2, Node 22, standard library only).
//
// Reads the sealed snapshot, builds the ranked board, writes the
// dashboard's data beside the page, copies the dashboard and the
// screenshots into the output directory, and writes the dossier.
//
// Usage:
//   node main.ts --input <snapshot.json> [--output <dir>]
//   MAKEFUN_OUTPUT_DIR=<dir> node main.ts --input <snapshot.json>
//
// Defaults: input /input/snapshot.json, output /output (or
// MAKEFUN_OUTPUT_DIR when set). The repository root is the directory this
// file lives in, so dashboard/ and screenshots/ are found wherever the
// repository is checked out.

import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoard } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const TEXT_MAX_BYTES = 65536;

function usageError(message: string): never {
  console.error(`main.ts: ${message}`);
  console.error('usage: node main.ts --input <snapshot.json> [--output <dir>]');
  process.exit(2);
}

function parseArgs(argv: string[]): { input: string | null; output: string | null } {
  let input: string | null = null;
  let output: string | null = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--input' && i + 1 < argv.length) {
      input = argv[++i];
    } else if (arg.startsWith('--input=')) {
      input = arg.slice('--input='.length);
    } else if (arg === '--output' && i + 1 < argv.length) {
      output = argv[++i];
    } else if (arg.startsWith('--output=')) {
      output = arg.slice('--output='.length);
    } else {
      usageError(`unknown argument: ${arg}`);
    }
  }
  return { input, output };
}

function main(): void {
  const repoRoot = dirname(fileURLToPath(import.meta.url));
  const args = parseArgs(process.argv.slice(2));
  const inputPath = args.input ?? '/input/snapshot.json';
  const outputDir = resolve(
    args.output ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output',
  );

  if (!existsSync(inputPath)) usageError(`snapshot not found: ${inputPath}`);
  const raw = readFileSync(inputPath, 'utf8');
  let snapshot: unknown;
  try {
    snapshot = JSON.parse(raw);
  } catch {
    usageError(`snapshot is not valid JSON: ${inputPath}`);
  }
  const snap = snapshot as {
    as_of?: unknown;
    floor_usd?: unknown;
    protocols?: unknown;
    watchlist?: unknown;
  };
  if (
    typeof snap.as_of !== 'string' ||
    typeof snap.floor_usd !== 'number' ||
    !Array.isArray(snap.protocols) ||
    !Array.isArray(snap.watchlist)
  ) {
    usageError('snapshot is missing as_of, floor_usd, protocols or watchlist');
  }

  const board = buildBoard(snapshot as never);

  const missing = board.watchlist.filter(
    (slug) => !board.rows.some((row) => row.slug === slug),
  );
  if (missing.length > 0) {
    console.error(`main.ts: watchlist not fully covered, missing: ${missing.join(', ')}`);
    process.exit(1);
  }

  // The board must actually rank: ranks 1..N, values never rising.
  for (let i = 0; i < board.rows.length; i++) {
    const row = board.rows[i];
    if (row.rank !== i + 1) {
      console.error(`main.ts: bad rank at row ${i}: ${row.rank}`);
      process.exit(1);
    }
    if (i > 0 && row.implied_value_usd > board.rows[i - 1].implied_value_usd) {
      console.error(`main.ts: implied value rises at rank ${row.rank}`);
      process.exit(1);
    }
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      console.error(`main.ts: bad implied value at rank ${row.rank}`);
      process.exit(1);
    }
  }

  mkdirSync(outputDir, { recursive: true });

  // The ranked board.
  const boardJson = JSON.stringify({ rows: board.rows }, null, 2) + '\n';
  writeFileSync(join(outputDir, 'board.json'), boardJson, 'utf8');

  // The dashboard's data, written beside the page as a plain script.
  const data = {
    model: board.modelName,
    as_of: board.asOf,
    floor_usd: board.floorUsd,
    watchlist: board.watchlist,
    rows: board.rows,
    live: board.live,
  };
  const dataJs = `window.RADAR = ${JSON.stringify(data)};\n`;
  writeFileSync(join(outputDir, 'data.js'), dataJs, 'utf8');

  // The page and its screenshots.
  const dashboardSrc = join(repoRoot, 'dashboard');
  const screenshotsSrc = join(repoRoot, 'screenshots');
  if (!existsSync(dashboardSrc)) usageError(`dashboard/ not found in ${repoRoot}`);
  if (!existsSync(screenshotsSrc)) usageError(`screenshots/ not found in ${repoRoot}`);
  cpSync(dashboardSrc, join(outputDir, 'dashboard'), { recursive: true });
  cpSync(screenshotsSrc, join(outputDir, 'screenshots'), { recursive: true });

  // The dossier, built from exactly what was copied above.
  const dossier = buildDossier(outputDir, { text_max_bytes: TEXT_MAX_BYTES });
  writeFileSync(join(outputDir, 'dossier.json'), Buffer.from(dossier));

  const top = board.rows[0];
  console.log(
    `token-radar: ${board.rows.length} rows, ` +
      `watchlist ${board.watchlist.length}/${board.watchlist.length}, ` +
      `live set aside ${board.live.length}, ` +
      `top ${top ? `${top.name} ${top.implied_value_usd}` : 'none'} -> ${outputDir}`,
  );
}

main();

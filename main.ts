// Emberfall Tactics — entry program (Node 22, standard library only).
//
// The game itself is the static site under game/ (open game/index.html in a desktop browser,
// or serve it with `node serve.ts`). This program hands the entry in: it copies game/ and
// screenshots/ beside this file into the output directory and writes dossier.json there with
// buildDossier from the vendored make.fun library, exactly as the kit requires.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The output directory itself may be a mount point in the grader, so it is never removed —
// only its contents are emptied before the fresh copy lands.
mkdirSync(out, { recursive: true });
for (const entry of readdirSync(out)) {
  rmSync(join(out, entry), { recursive: true, force: true });
}

if (!existsSync(join(here, 'game', 'index.html'))) {
  console.error('main.ts: game/index.html is missing beside this file; nothing handed in.');
  process.exit(1);
}
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps for this bounty: dossier text, at most 4 screenshots of 256 KiB each,
// and the game tree limits that share the output directory's own entry/byte budget.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Emberfall Tactics handed in: dossier.json (${dossier.length} bytes) written to ${out}`);
} catch (err) {
  console.error(`main.ts: no dossier.json written: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
}

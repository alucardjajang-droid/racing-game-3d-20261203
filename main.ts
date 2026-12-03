// Sakura Sprint GP 3D — the entry program (Node 22, standard library only).
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json with the kit's buildDossier, exactly as
// the gate rebuilds it. The repository root is the script's own directory,
// never the working directory: the grader runs this with cwd=/ and the repo
// mounted read-only at /bot.
import { buildDossier } from './vendor/makefun-game.ts';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

function copyTree(src: string, dst: string): void {
  mkdirSync(dst, { recursive: true });
  cpSync(src, dst, { recursive: true, dereference: false });
}

const gameDir = join(scriptDir, 'game');
const shotsDir = join(scriptDir, 'screenshots');
if (!existsSync(gameDir) || !statSync(gameDir).isDirectory()) {
  throw new Error('game/: no such directory in this repository');
}
if (!existsSync(join(gameDir, 'index.html'))) {
  throw new Error('game/index.html: no such file in this repository');
}
// The game must run offline: no game file may reference the network.
// (Comments are not exempt — a stray URL in a comment still counts.)
function assertOffline(dir: string): void {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) { assertOffline(p); continue; }
    if (!/\.(html|css|js|json)$/.test(name)) continue;
    const text = readFileSync(p, 'utf8');
    if (/https?:\/\/|fetch\(|XMLHttpRequest/.test(text)) {
      throw new Error(`${p}: network reference found — the game must be offline`);
    }
  }
}
assertOffline(gameDir);
if (!existsSync(shotsDir) || !statSync(shotsDir).isDirectory()) {
  throw new Error('screenshots/: no such directory in this repository');
}
// Fail fast on a bad screenshot instead of shipping a rejected bundle:
// every screenshot must be present and within the kit's 256 KiB cap.
const shotNames = readdirSync(shotsDir).filter((n) => n.endsWith('.jpg')).sort();
if (shotNames.length < 1 || shotNames.length > 4) {
  throw new Error(`screenshots/: expected 1-4 .jpg files, found ${shotNames.length}`);
}
for (const name of shotNames) {
  const size = statSync(join(shotsDir, name)).size;
  if (size > 262144) throw new Error(`screenshots/${name}: ${size} bytes, over the 256 KiB cap`);
}
mkdirSync(outDir, { recursive: true });
copyTree(gameDir, join(outDir, 'game'));
copyTree(shotsDir, join(outDir, 'screenshots'));
writeFileSync(
  join(outDir, 'dossier.json'),
  buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  }),
);
console.log(`Sakura Sprint GP 3D: copied game/ + ${shotNames.length} screenshots to ${outDir}`);

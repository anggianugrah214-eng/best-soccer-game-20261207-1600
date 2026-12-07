// Ember Cup — a hand-in program for the best-soccer-game-20261207-1600 bounty
// (Node 22, standard library only). The game is this directory's game/
// folder, plain static files a desktop browser loads offline (game/index.html
// and its ES modules, no library and no network request). The program first
// validates the entry with entryFaults() — checks written for this game, not
// the kit's — then copies game/ and screenshots/ from beside this file to
// /output and writes /output/dossier.json with the vendored make.fun library.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---- entry validation: checks written for Ember Cup itself -----------------
//
// entryFaults() reads the repository as it stands and names every fault it
// finds, so a broken entry fails loudly here instead of failing the gate.
// It checks the pieces the judge's first criterion needs: real screenshots
// of the game, an index that loads the game's own entry module and nothing
// outside game/, and the world rules (teams, ball, goals, scoreboard, clock,
// full time) actually present in the source the agent wrote.

function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

/** Every fault in this Ember Cup entry, as one line each (empty = valid). */
function entryFaults(): string[] {
  const faults: string[] = [];
  const need = (path: string, label: string): string | null => {
    const text = readText(join(here, path));
    if (text === null) faults.push(`entry: ${path} is missing (${label})`);
    return text;
  };

  // 1. Screenshots: 3-4 non-empty real JPEG/PNG files, by magic bytes.
  const shotsDir = join(here, 'screenshots');
  let shots: string[] = [];
  try {
    shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
  } catch {
    faults.push('entry: screenshots/ is missing or cannot be read');
  }
  if (shots.length < 3 || shots.length > 4) {
    faults.push(`entry: screenshots/ holds ${shots.length} images (need 3 or 4)`);
  }
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const path = join(shotsDir, name);
    let head = Buffer.alloc(8);
    try {
      const fd = openSync(path, 'r');
      try { readSync(fd, head, 0, 8, 0); } finally { closeSync(fd); }
    } catch {
      faults.push(`entry: screenshots/${name} cannot be read`);
      continue;
    }
    const size = lstatSync(path).size;
    if (size === 0) faults.push(`entry: screenshots/${name} is empty`);
    if (size > 262144) faults.push(`entry: screenshots/${name} is ${size} bytes (max 262144)`);
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) faults.push(`entry: screenshots/${name} is neither a PNG nor a JPEG (check the magic bytes)`);
  }

  // 2. The page: loads this game's entry module and references nothing
  //    outside game/ (no http(s) URL, no absolute path, no parent climb).
  const index = need('game/index.html', 'the page the browser opens');
  if (index !== null) {
    if (!index.includes('./src/main.js')) {
      faults.push('entry: game/index.html does not load ./src/main.js');
    }
    const outside = index.match(/(?:src|href)\s*=\s*["'](https?:)?\/\/[^"']+["']/g)
      ?? index.match(/(?:src|href)\s*=\s*["']\.\.\//g);
    if (outside) faults.push(`entry: game/index.html references something outside game/: ${outside.join(', ')}`);
  }

  // 3. The world rules: the named pieces this game actually implements.
  const world = need('game/src/world.js', 'state, physics and rules');
  if (world !== null) {
    for (const piece of ['GOAL_LINE_LEFT', 'GOAL_LINE_RIGHT', 'kickoff', 'onGoal', 'endMatch', 'clockText', 'matchResult', 'shootBall', 'passBall', 'PHASE_FULL_TIME']) {
      if (!world.includes(piece)) faults.push(`entry: game/src/world.js is missing ${piece}`);
    }
    if (!world.includes('MATCH_SECONDS') && !world.includes('QUICK_MATCH_SECONDS')) {
      faults.push('entry: game/src/world.js has no match clock length');
    }
  }
  const config = need('game/src/config.js', 'tuning, palette and layout');
  if (config !== null) {
    for (const piece of ['Cinder Foxes', 'Northgate Rovers', 'PITCH', 'GOAL', 'BALL', 'PLAYER', 'TEAMS', 'FORMATION', 'MATCH_SECONDS']) {
      if (!config.includes(piece)) faults.push(`entry: game/src/config.js is missing ${piece}`);
    }
  }
  const ai = need('game/src/ai.js', 'teammate, opponent and goalkeeper brains');
  if (ai !== null) {
    for (const piece of ['decideMoves', 'goalkeeperMove', 'attackerWithBall', 'defenderMove']) {
      if (!ai.includes(piece)) faults.push(`entry: game/src/ai.js is missing ${piece}`);
    }
  }
  for (const [path, label] of [
    ['game/src/main.js', 'boot and the game loop'],
    ['game/src/render.js', 'pitch, players, ball, crowd and scoreboard'],
    ['game/src/input.js', 'keyboard and mouse'],
    ['game/src/audio.js', 'synthesised sounds'],
    ['game/src/commentary.js', 'match event lines'],
    ['game/src/random.js', 'seeded RNG'],
    ['game/src/shots.js', 'staged screenshot scenes'],
  ] as const) {
    need(path, label);
  }

  // 4. shots.json lists the same 3-4 scenes the screenshots were taken from.
  const shotsJson = need('shots.json', 'the shot list');
  if (shotsJson !== null) {
    let list: { name: string; query: string }[] = [];
    try {
      list = JSON.parse(shotsJson) as { name: string; query: string }[];
    } catch {
      faults.push('entry: shots.json is not valid JSON');
    }
    if (list.length < 3 || list.length > 4) {
      faults.push(`entry: shots.json lists ${list.length} shots (need 3 or 4)`);
    }
    for (const shot of list) {
      if (!shots.includes(shot.name)) faults.push(`entry: shots.json lists ${shot.name} but screenshots/ has no such file`);
      if (!shot.query.includes('?shot=')) faults.push(`entry: shots.json entry ${shot.name} has no ?shot= query`);
    }
    for (const name of shots) {
      if (!list.some((s) => s.name === name)) faults.push(`entry: screenshots/${name} is not listed in shots.json`);
    }
  }

  // 5. The vendored library is the kit's copy, unchanged.
  if (!existsSync(join(here, 'vendor', 'makefun-game.ts'))) {
    faults.push('entry: vendor/makefun-game.ts is missing (the kit library, unchanged)');
  }
  return faults;
}

const faults = entryFaults();
if (faults.length > 0) {
  console.error(`main.ts: entry validation failed (${faults.length === 1 ? '1 fault' : `${faults.length} faults`}):`);
  for (const fault of faults) console.error(`  ${fault}`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
  // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // The tree, walked as buildDossier walks it: every file, directory and link is an entry, and the files' sizes are summed.
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    // The entries in each directory at the tree's root, at any depth: where a count over the cap comes from.
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ... and ${n(longPaths.length - 5)} more paths under ${root}/ over ${n(maxPathBytes)} bytes`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/ (${n(count)})`);
      found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: its plain files whose names do not start with '.', in name order, as buildDossier reads them.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal dossierRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}

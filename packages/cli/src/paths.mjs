// Where things are: Kern itself, the user's cache, and the project a command works on.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Kern itself: the installed package, or a checkout of its repository. */
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const kitDir = path.join(root, 'packages', 'kit');
export const tokensDir = path.join(root, 'tokens');
export const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
/** A checkout has the token seeds and can rebuild them; an install has only the built tokens. */
export const checkout = fs.existsSync(path.join(tokensDir, 'build.mjs'));

/** Files Kern may lose and make again (its own browser, cut fonts): the user's cache folder, never the install. */
export const cacheDir =
  process.env.KERN_CACHE ??
  (process.platform === 'darwin'
    ? path.join(os.homedir(), 'Library', 'Caches', 'kern')
    : process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'kern', 'cache')
      : path.join(process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), '.cache'), 'kern'));
export const browsersDir = process.env.KERN_BROWSERS ?? path.join(cacheDir, 'browsers');

/** The packages Kern was installed with; a project's `node_modules` is a link to this. */
export const modulesDir = (() => {
  for (let dir = root; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'node_modules');
    if (fs.existsSync(path.join(candidate, 'astro'))) return candidate;
    if (dir === path.dirname(dir)) return path.join(root, 'node_modules');
  }
})();

export class KernError extends Error {
  /** @param {string} message @param {string} [fix] what to do about it */
  constructor(message, fix) {
    super(message);
    this.fix = fix;
  }
}

/** The file that marks a folder as a Kern project. */
export const MARK = 'kern.json';

/** The project a folder is in: the folder itself or the nearest one above it with a kern.json. Null when none. */
export function findProject(from = process.cwd()) {
  for (let dir = path.resolve(from); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, MARK))) return dir;
    if (dir === path.dirname(dir)) return null;
  }
}

/** The project to work on: the folder given, or the one the command is run in. A KernError when there is none. */
export function projectDir(given) {
  const from = path.resolve(given ?? '.');
  if (given && !fs.existsSync(from)) throw new KernError(`There is no folder "${given}".`, 'Give the path of a Kern project, or run the command inside one.');
  const dir = findProject(from);
  if (dir) return dir;
  // A page from before projects: it can be turned into one.
  if (fs.existsSync(path.join(from, 'src', 'pages', '[...lang].astro'))) throw new KernError(`${show(from)} is a page from Kern's workshop, not a project yet.`, `Turn it into one with: kern migrate${given ? ` ${given}` : ''}`);
  throw new KernError(`${given ? show(from) : 'This folder'} is not a Kern project (no ${MARK} here or above).`, `Start one with: kern init${given ? ` ${given}` : ''}`);
}

/** The project's settings. */
export const settings = (dir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, MARK), 'utf8'));
  } catch (error) {
    throw new KernError(`${show(path.join(dir, MARK))} cannot be read: ${error.message}`, 'It is JSON, e.g. { "kern": 1, "theme": "relay", "format": "explainer" }.');
  }
};

/** Run a command; resolves with its exit code and combined output. Never rejects on a non-zero exit. */
export function run(cmd, args, { cwd = root, env = {}, inherit = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout?.on('data', (d) => (output += d));
    child.stderr?.on('data', (d) => (output += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code: code ?? 1, output }));
  });
}

/** A path as the person at the terminal would write it: from where they are, or from home with ~. */
export function show(p) {
  const here = path.relative(process.cwd(), p);
  if (!here) return '.';
  if (!here.startsWith('..')) return here;
  const home = os.homedir();
  return p.startsWith(home + path.sep) ? `~${p.slice(home.length)}` : p;
}

/** A path inside a project, from the project. */
export const rel = (p, dir) => (dir ? path.relative(dir, p) : show(p));

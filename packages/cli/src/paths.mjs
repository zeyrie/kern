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

/** The user's own settings for Kern (not a project's): for now, where their pages live. */
export const configFile = () => process.env.KERN_CONFIG ?? path.join(process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config'), 'kern', 'config.json');
export function config() {
  try {
    return JSON.parse(fs.readFileSync(configFile(), 'utf8'));
  } catch {
    return {};
  }
}

/**
 * The pages folder, when the user has set one (`kern pages <dir>`, or KERN_PAGES for one command):
 * new pages are made in it by name, and a page in it can be named from any folder. Null when unset.
 */
export function pagesHome() {
  const dir = process.env.KERN_PAGES || config().pages;
  return dir ? path.resolve(dir) : null;
}

/** The pages folder, or the error an --all command gives when none is set. */
export function pagesHomeOrThrow() {
  const home = pagesHome();
  if (!home) throw new KernError('This command works on every page in your pages folder, and none is set.', 'Set it: kern pages <folder>');
  return home;
}

/** A name, as opposed to a path: "dns-notes", not "./dns-notes", "a/b", "." or "~/x". */
export const isName = (given) => !!given && !/[\\/]/.test(given) && !given.startsWith('.') && !given.startsWith('~');

/** The projects in the pages folder, by name. */
export function pagesIn(home = pagesHome()) {
  if (!home || !fs.existsSync(home)) return [];
  return fs
    .readdirSync(home, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(home, entry.name, MARK)))
    .map((entry) => entry.name)
    .sort();
}

/** The project a folder is in: the folder itself or the nearest one above it with a kern.json. Null when none. */
export function findProject(from = process.cwd()) {
  for (let dir = path.resolve(from); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, MARK))) return dir;
    if (dir === path.dirname(dir)) return null;
  }
}

/** The project to work on: the folder given, or the one the command is run in. A KernError when there is none. */
/** The folder a command was given: a path, or a name that is not a folder here and is a page in the pages folder. */
export function givenDir(given) {
  const from = path.resolve(given ?? '.');
  const home = pagesHome();
  return given && !fs.existsSync(from) && home && isName(given) && fs.existsSync(path.join(home, given)) ? path.join(home, given) : from;
}

export function projectDir(given) {
  const from = givenDir(given);
  const home = pagesHome();
  if (given && !fs.existsSync(from)) {
    const known = pagesIn(home);
    throw new KernError(`There is no folder "${given}"${home && isName(given) ? ` here or in your pages folder (${show(home)})` : ''}.`, known.length ? `Pages in ${show(home)}: ${known.join(', ')}. Or give the path of a Kern project, or run the command inside one.` : 'Give the path of a Kern project, or run the command inside one.');
  }
  const dir = findProject(from);
  if (dir) return dir;
  if (!given && home) {
    const known = pagesIn(home);
    throw new KernError('This folder is not a Kern project.', known.length ? `Name a page in your pages folder (${show(home)}): ${known.join(', ')}. Or start one with: kern init <name>` : `Start a page in your pages folder (${show(home)}) with: kern init <name>`);
  }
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

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
/** The example project that ships in the repository. */
export const example = path.join(root, 'pages', 'cache-explainer');

// The tests run without the user's own settings: no pages folder unless a test sets one.
const none = path.join(os.tmpdir(), 'kern-test-no-config.json');
// Nor with the user's own skill folders: a home of the tests' own, which stays empty unless a test fills one.
const home = path.join(os.tmpdir(), 'kern-test-home');
process.env.KERN_CONFIG = none;
process.env.KERN_PAGES = '';
/** Run the CLI as a user would, in a folder. */
export const kernIn = (cwd, ...args) => kernWith({}, cwd, ...args);
/** The same, with environment variables set (KERN_CONFIG, KERN_PAGES). */
export const kernWith = (env, cwd, ...args) => {
  const r = spawnSync('node', [path.join(root, 'kern'), ...args], { cwd, encoding: 'utf8', env: { ...process.env, KERN_CONFIG: none, KERN_PAGES: '', KERN_HOME: home, ...env } });
  return { code: r.status, out: r.stdout, err: r.stderr, json: () => JSON.parse(r.stdout) };
};
/** Run the CLI in the repository, which is not a project. */
export const kern = (...args) => kernIn(root, ...args);

const made = [];
/** An empty folder outside the repository, as a user's would be. Removed by `cleanup`. */
export const folder = (name = 'page') => {
  const dir = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kern-test-'))), name);
  fs.mkdirSync(dir);
  made.push(path.dirname(dir));
  return dir;
};
/** A new project in a folder of its own. */
export const project = (name, ...args) => {
  const dir = folder(name);
  const r = kernIn(dir, 'init', ...args, '--json');
  if (r.code !== 0) throw new Error(r.err || r.out);
  return dir;
};
export const cleanup = () => made.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true }));

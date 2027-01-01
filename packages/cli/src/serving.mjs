// `kern serve` keeps a page's dist up to date while it runs. The commands that would build the same
// folder (check, shot, build) must not build beside it: they find the running serve through a marker
// in the project's .kern, wait for the build it is doing, and use the page as it built it.
import fs from 'node:fs';
import path from 'node:path';
import { KernError, checkout, kitDir, root, show, version, MARK } from './paths.mjs';

const file = (dir) => path.join(dir, '.kern', 'serve.json');
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

/** What the serve running for this project says of itself; null when there is none (or it is this process). */
export function serving(dir) {
  try {
    const mark = JSON.parse(fs.readFileSync(file(dir), 'utf8'));
    // A marker left by a serve that was killed names a process that is gone.
    return mark.pid !== process.pid && alive(mark.pid) ? mark : null;
  } catch {
    return null;
  }
}

/** For serve: say what it is doing. Written whole, so a reader never sees half of it. */
export function announce(dir, state) {
  fs.mkdirSync(path.dirname(file(dir)), { recursive: true });
  fs.writeFileSync(`${file(dir)}.tmp`, JSON.stringify({ pid: process.pid, kern: version, root, ...state }));
  fs.renameSync(`${file(dir)}.tmp`, file(dir));
}
export function withdraw(dir) {
  try {
    if (JSON.parse(fs.readFileSync(file(dir), 'utf8')).pid === process.pid) fs.rmSync(file(dir));
  } catch {
    // Already gone.
  }
}

/** When the newest source was saved: the page's own files, and the kit when Kern runs from a checkout. */
function newest(dir) {
  let latest = 0;
  const walk = (p) => {
    const stat = fs.statSync(p, { throwIfNoEntry: false });
    if (!stat) return;
    if (!stat.isDirectory()) latest = Math.max(latest, stat.mtimeMs);
    else for (const name of fs.readdirSync(p)) if (!name.startsWith('.') && name !== 'node_modules') walk(path.join(p, name));
  };
  walk(path.join(dir, 'src'));
  walk(path.join(dir, MARK));
  if (checkout) walk(path.join(kitDir, 'src'));
  return latest;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The page as a running `kern serve` built it, once that build is of the sources as they are now.
 * Null when no serve is keeping this project's dist up to date, and the caller builds it itself.
 * @returns {Promise<null | { url: string, started: number }>}
 */
export async function servedBuild(dir) {
  const first = serving(dir);
  if (!first?.watching) return null;
  if (first.root !== root) throw new KernError(`kern serve is running for ${show(dir)} from another Kern (${first.kern}, in ${show(first.root)}), so this one cannot use what it built or build beside it.`, 'Stop that kern serve, or run this command with the same Kern.');
  const began = Date.now();
  for (;;) {
    const now = serving(dir);
    if (!now) return null; // it stopped while we waited
    // A save it has not picked up yet: give the watcher a moment to start the rebuild.
    const behind = !now.building && now.started < newest(dir) && Date.now() - began < 10_000;
    if (!now.building && !behind) {
      if (!now.ok) throw new KernError(now.error ?? 'The page does not build.', now.fix ?? 'Fix the error; kern serve rebuilds on save.');
      return { url: now.url, started: now.started };
    }
    if (Date.now() - began > 180_000) throw new KernError(`kern serve is running for ${show(dir)} and has been rebuilding for three minutes.`, 'Look at its output; stop it if it is stuck.');
    await sleep(150);
  }
}

/** Whether the serve has built the page again since `started` (or is doing so). */
export function rebuiltSince(dir, started) {
  const now = serving(dir);
  return !!now && (now.building || now.started !== started);
}

// The browser Kern looks at pages with. Nothing is downloaded up front: Kern uses its own browser
// if `kern setup` fetched one, else a Chromium-family browser that is already installed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { browsersDir } from './paths.mjs';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= browsersDir;

const installed = () => {
  const home = os.homedir();
  if (process.platform === 'darwin') {
    const apps = [
      ['Google Chrome', 'Google Chrome.app/Contents/MacOS/Google Chrome'],
      ['Chromium', 'Chromium.app/Contents/MacOS/Chromium'],
      ['Microsoft Edge', 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
      ['Brave', 'Brave Browser.app/Contents/MacOS/Brave Browser'],
    ];
    return apps.flatMap(([name, app]) => ['/Applications', path.join(home, 'Applications')].map((base) => [name, path.join(base, app)]));
  }
  if (process.platform === 'win32') {
    const bases = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean);
    return bases.flatMap((base) => [
      ['Google Chrome', path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe')],
      ['Microsoft Edge', path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe')],
      ['Brave', path.join(base, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe')],
    ]);
  }
  const names = [['Google Chrome', 'google-chrome'], ['Google Chrome', 'google-chrome-stable'], ['Chromium', 'chromium'], ['Chromium', 'chromium-browser'], ['Microsoft Edge', 'microsoft-edge'], ['Brave', 'brave-browser']];
  return names.flatMap(([name, bin]) => (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((dir) => [name, path.join(dir, bin)]));
};

const downloaded = () => fs.existsSync(browsersDir) && fs.readdirSync(browsersDir).some((d) => /^chromium(_headless_shell)?-\d+$/.test(d));

/**
 * Kern's own browser: 'none' when `kern setup` has not downloaded one, 'ready' when it starts, and
 * otherwise why it does not (a download for another version of Kern, or system libraries it needs).
 */
let own;
async function ownBrowser(chromium) {
  if (own) return own;
  if (!downloaded()) return (own = 'none');
  try {
    await (await chromium.launch()).close();
    return (own = 'ready');
  } catch (error) {
    const text = String(error.message ?? error);
    return (own = /Executable doesn't exist/.test(text) ? 'it was downloaded for another version of Kern' : (text.match(/error while loading shared libraries: [^\n]+|Host system is missing dependencies[^\n]*/)?.[0] ?? 'it closed as soon as it was started'));
  }
}

/** Why Kern's own browser, though downloaded, cannot be used; null when it can or was never downloaded. */
export async function ownBrowserTrouble() {
  const { chromium } = await import('playwright-core');
  const state = await ownBrowser(chromium);
  return state === 'none' || state === 'ready' ? null : state;
}

/** What unblocks a downloaded browser that does not start. */
export const OWN_FIX =
  process.platform === 'linux'
    ? 'On Linux it needs system libraries. Install them with: sudo npx playwright-core install-deps chromium. Or install Chrome or Chromium, which bring their own. If it was downloaded by an older Kern, run: kern setup'
    : 'Download it again with: kern setup. Or install Google Chrome, Chromium, Edge or Brave.';

/**
 * The browser to use, or null when there is none.
 * @returns {Promise<{ name: string, path: string, own: boolean } | null>} `own`: the one `kern setup` downloaded
 */
export async function findBrowser() {
  const { chromium } = await import('playwright-core');
  // KERN_BROWSER names one outright.
  if (process.env.KERN_BROWSER) return fs.existsSync(process.env.KERN_BROWSER) ? { name: path.basename(process.env.KERN_BROWSER), path: process.env.KERN_BROWSER, own: false } : null;
  if ((await ownBrowser(chromium)) === 'ready') return { name: 'Kern\'s own browser', path: browsersDir, own: true };
  for (const [name, file] of installed()) if (fs.existsSync(file)) return { name, path: file, own: false };
  return null;
}

/**
 * Launch it. Throws when `findBrowser()` would return null.
 *
 * Partial raster is off: when part of a figure changes, Chromium otherwise repaints only that part, and the repaint
 * can round anti-aliased edges next to it differently (by up to 11/255 on a few pixels, measured), so the same moment
 * reached twice would not give the same picture. With it off, it does, byte for byte.
 */
export async function launch() {
  const found = await findBrowser();
  if (!found) throw new Error('No browser to look at pages with.');
  const { chromium } = await import('playwright-core');
  const args = ['--disable-partial-raster'];
  return found.own ? chromium.launch({ args }) : chromium.launch({ executablePath: found.path, args });
}

/** What to tell someone who has no browser. */
export const BROWSER_FIX = 'Install Google Chrome, Chromium, Edge or Brave, or let Kern download its own (about 200 MB) with: kern setup';

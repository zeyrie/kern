// One screenshot of one thing in one state: a figure mid-play, a hovered row, an open menu.
// `kern check` photographs every page at rest and every step of a played figure; this is for what
// needs a pointer or a moment in time. The page runs as a reader gets it: animations play, and
// nothing has started until a step starts it.
import fs from 'node:fs';
import path from 'node:path';
import { KernError, rel } from './paths.mjs';
import { launch } from './chromium.mjs';
import { serveDir } from './serve.mjs';
import { SEEK_INIT, kindOf, resolveMoment, seekTo, waitForClock } from './moments.mjs';

/**
 * @param {{ dist: string, outDir: string, at?: string, steps?: { do: 'click' | 'hover' | 'type' | 'press' | 'wait' | 'play' | 'seek', value?: string }[],
 *   phone?: boolean, dark?: boolean, full?: boolean, still?: boolean, reduced?: boolean, lang?: string, out?: string }} options
 *   `at`: the element to photograph (the window when left out, the whole page with `full`).
 *   `steps`, in order: click and hover take a selector; type takes "selector=text"; press a key name ("Escape", "R");
 *   wait a number of milliseconds; play presses the play button of the figure at `at`; seek moves a played figure's
 *   clock (the one at, around or inside `at`, or the page's only one) to a mark, a time (1200, 1200ms) or a share
 *   (50%), paused. `seek all` (the only seek) writes one picture per mark, in time order, into
 *   `<outDir>/<figure>/<NN>-<mark>.png`, and returns them as `files`.
 *   Selectors are CSS or Playwright's (`text=Expand`, `.row >> nth=2`); the first match is used.
 */
export async function takeShot({ dist, outDir, at, steps = [], phone = false, dark = false, full = false, still = false, reduced = false, lang, out }) {
  const seeks = steps.filter((s) => s.do === 'seek');
  const all = seeks.some((s) => s.value === 'all');
  if (all && seeks.length > 1) throw new KernError('--seek all takes one picture per moment: give it as the only --seek.');
  if (all && out) throw new KernError('--seek all writes one file per moment: leave out --out.');
  const server = await serveDir(dist);
  const browser = await launch();
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 1000 }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const page = await context.newPage();
    // A seek needs the figures' clocks, which only the check's init script puts out; it implies --still.
    if (seeks.length) await page.addInitScript(SEEK_INIT);
    else if (still) await page.addInitScript(() => void (window.kernStill = true));
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
    await page.goto(`http://127.0.0.1:${server.address().port}/${lang ? `${lang}/` : ''}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    const find = async (selector, what) => {
      const found = page.locator(selector).first();
      if (!(await found.count())) throw new KernError(`Nothing on the page matches ${what} "${selector}".`, 'Check the selector against the built page; kit figures use classes that start with "kern-".');
      return found;
    };
    let target = at ? await find(at, '--at') : null;
    // The clock a seek moves, found once: the one at --at, around it or inside it; without --at, the page's only one.
    let clock = null;
    let figure = null;
    const findClock = async () => {
      if (clock) return;
      let index = -1;
      if (target) {
        index = await target.evaluate((el) => {
          const found = el.matches('[data-kern-clock]') ? el : el.closest('[data-kern-clock]') ?? el.querySelector('[data-kern-clock]');
          return found ? [...document.querySelectorAll('[data-kern-clock]')].indexOf(found) : -1;
        });
        if (index < 0) throw new KernError(`"${at}" is not a played figure with a clock, and has none around it or inside it.`, `Clocks on the page: ${await clocks()}.`);
      } else {
        const count = await page.locator('[data-kern-clock]').count();
        if (count !== 1) throw new KernError(count ? `The page has ${count} played figures: say which one to move with --at.` : 'The page has no played figure with a clock to move.', count ? `Clocks on the page: ${await clocks()}.` : 'A figure gets one from usePlayClock in @kern/kit/replay.tsx; the kit\'s Trace, Scene, Sequence, Gates and Cycle have one.');
        index = 0;
      }
      figure = page.locator('[data-kern-clock]').nth(index);
      await figure.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const found = await waitForClock(figure);
      if (!found) throw new KernError('The figure has a play clock but never woke up (hydrated) in the browser.', 'Hydrate it: <Component client:visible … />.');
      clock = { ...found, index };
      // Without --at, the picture is of the figure.
      if (!target) target = figure;
    };
    const clocks = async () =>
      (
        await page.evaluate(`window.__kernKindOf ??= ${kindOf.toString()}`).then(() =>
          page.evaluate(() => [...document.querySelectorAll('[data-kern-clock]')].map((el, i) => `[data-kern-clock] >> nth=${i} (${window.__kernKindOf(el)}${el.getAttribute('data-kern-clock') ? ` "${el.getAttribute('data-kern-clock')}"` : ''})`)),
        )
      ).join(', ') || 'none';
    // Bring it into view first, so figures that load when visible are there, then let it settle.
    if (target) {
      await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(600);
    }
    for (const step of steps) {
      if (step.do === 'seek') {
        await findClock();
        if (step.value === 'all') continue;
        await seekTo(figure, resolveMoment(clock, step.value));
      } else if (step.do === 'wait') await page.waitForTimeout(Number(step.value) || 0);
      else if (step.do === 'press') await page.keyboard.press(step.value);
      else if (step.do === 'play') {
        const button = (target ?? page).locator('[class*="-start"], [data-kern-play]').first();
        if (!(await button.count())) throw new KernError('There is no play button to press.', 'Give --at a played figure (Trace, Scene, Sequence, Gates, Cycle).');
        await button.click();
        // Off the button again, so its tip is not in the picture.
        await page.mouse.move(0, 0);
      } else if (step.do === 'type') {
        const cut = step.value.lastIndexOf('=');
        if (cut < 1) throw new KernError(`--type needs "selector=text", got "${step.value}".`);
        await (await find(step.value.slice(0, cut), '--type')).fill(step.value.slice(cut + 1));
      } else await (await find(step.value, `--${step.do}`))[step.do]();
    }
    // A moment for what the last step set off to show; a longer look is a --wait. A seek is settled already.
    if (steps.length && !['wait', 'seek'].includes(steps.at(-1).do)) await page.waitForTimeout(350);

    fs.mkdirSync(outDir, { recursive: true });
    // The element where it stands, with whatever lies over it (a tooltip, a menu), not the element alone.
    const view = page.viewportSize();
    const clipOf = async () => {
      const box = target && !full ? await target.boundingBox() : null;
      const clip = box && { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, view.width - Math.max(0, box.x)), height: Math.min(box.height, view.height - Math.max(0, box.y)) };
      if (clip && (clip.width < 1 || clip.height < 1)) throw new KernError(`"${at ?? '[data-kern-clock]'}" is not on screen after the steps.`, 'Photograph the window instead (leave out --at), or the whole page with --full.');
      return clip;
    };
    if (all) {
      const folder = path.join(outDir, (clock.name || `figure-${clock.index + 1}`).replace(/[^A-Za-z0-9._-]+/g, '-'));
      fs.rmSync(folder, { recursive: true, force: true });
      fs.mkdirSync(folder, { recursive: true });
      const files = [];
      let clip = null;
      for (const [n, mark] of clock.marks.entries()) {
        await seekTo(figure, mark.at);
        clip = await clipOf();
        const file = path.join(folder, `${String(n + 1).padStart(2, '0')}-${mark.name}.png`);
        await page.screenshot({ path: file, fullPage: full, ...(clip && { clip }) });
        files.push(rel(file));
      }
      if (!files.length) throw new KernError('The figure has no marks to photograph.', 'Give a time instead: --seek 1200, or --seek 50%.');
      return { files, file: files[0], width: Math.round(clip?.width ?? view.width), height: Math.round(clip?.height ?? view.height), errors };
    }
    let file = out && path.resolve(out);
    for (let n = 1; !file; n++) {
      const candidate = path.join(outDir, `shot-${String(n).padStart(2, '0')}.png`);
      if (!fs.existsSync(candidate)) file = candidate;
    }
    const clip = await clipOf();
    await page.screenshot({ path: file, fullPage: full, ...(clip && { clip }) });
    return { file: rel(file), width: Math.round(clip?.width ?? view.width), height: Math.round(clip?.height ?? view.height), errors };
  } finally {
    await browser.close();
    server.close();
  }
}

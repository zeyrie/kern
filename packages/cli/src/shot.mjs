// One screenshot of one thing in one state: a figure mid-play, a hovered row, an open menu.
// `kern check` photographs every page at rest and every step of a played figure; this is for what
// needs a pointer or a moment in time. The page runs as a reader gets it: animations play, and
// nothing has started until a step starts it.
import fs from 'node:fs';
import path from 'node:path';
import { KernError, rel } from './paths.mjs';
import { launch } from './chromium.mjs';
import { serveDir } from './serve.mjs';

/**
 * @param {{ dist: string, outDir: string, at?: string, steps?: { do: 'click' | 'hover' | 'type' | 'press' | 'wait' | 'play', value?: string }[],
 *   phone?: boolean, dark?: boolean, full?: boolean, still?: boolean, reduced?: boolean, lang?: string, out?: string }} options
 *   `at`: the element to photograph (the window when left out, the whole page with `full`).
 *   `steps`, in order: click and hover take a selector; type takes "selector=text"; press a key name ("Escape", "R");
 *   wait a number of milliseconds; play presses the play button of the figure at `at`.
 *   Selectors are CSS or Playwright's (`text=Expand`, `.row >> nth=2`); the first match is used.
 */
export async function takeShot({ dist, outDir, at, steps = [], phone = false, dark = false, full = false, still = false, reduced = false, lang, out }) {
  const server = await serveDir(dist);
  const browser = await launch();
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 1000 }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const page = await context.newPage();
    if (still) await page.addInitScript(() => void (window.kernStill = true));
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
    await page.goto(`http://127.0.0.1:${server.address().port}/${lang ? `${lang}/` : ''}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);

    const find = async (selector, what) => {
      const found = page.locator(selector).first();
      if (!(await found.count())) throw new KernError(`Nothing on the page matches ${what} "${selector}".`, 'Check the selector against the built page; kit figures use classes that start with "kern-".');
      return found;
    };
    const target = at ? await find(at, '--at') : null;
    // Bring it into view first, so figures that load when visible are there, then let it settle.
    if (target) {
      await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(600);
    }
    for (const step of steps) {
      if (step.do === 'wait') await page.waitForTimeout(Number(step.value) || 0);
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
    // A moment for what the last step set off to show; a longer look is a --wait.
    if (steps.length && steps.at(-1).do !== 'wait') await page.waitForTimeout(350);

    fs.mkdirSync(outDir, { recursive: true });
    let file = out && path.resolve(out);
    for (let n = 1; !file; n++) {
      const candidate = path.join(outDir, `shot-${String(n).padStart(2, '0')}.png`);
      if (!fs.existsSync(candidate)) file = candidate;
    }
    // The element where it stands, with whatever lies over it (a tooltip, a menu), not the element alone.
    const box = target && !full ? await target.boundingBox() : null;
    const view = page.viewportSize();
    const clip = box && { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, view.width - Math.max(0, box.x)), height: Math.min(box.height, view.height - Math.max(0, box.y)) };
    if (clip && (clip.width < 1 || clip.height < 1)) throw new KernError(`"${at}" is not on screen after the steps.`, 'Photograph the window instead (leave out --at), or the whole page with --full.');
    await page.screenshot({ path: file, fullPage: full, ...(clip && { clip }) });
    return { file: rel(file), width: Math.round(clip?.width ?? view.width), height: Math.round(clip?.height ?? view.height), errors };
  } finally {
    await browser.close();
    server.close();
  }
}

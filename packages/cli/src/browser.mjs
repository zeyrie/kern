// Browser checks: loads the built page at several sizes and modes, inspects it, runs axe,
// exercises every Scene, and saves screenshots.
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { createRequire } from 'node:module';
import { rel } from './paths.mjs';
import { launch } from './chromium.mjs';
import { serveDir } from './serve.mjs';
import { FIGURES, SEEK_INIT, capturing, contrastAt, figureList, figurePng, probeMarks, purityProbe, rulesAt, sceneFit, seekTo, waitForClock } from './moments.mjs';

const require = createRequire(import.meta.url);

const VARIANTS = [
  { id: 'desktop-light', width: 1440, height: 1200, scheme: 'light', shots: true, scenes: true },
  { id: 'desktop-dark', width: 1440, height: 1200, scheme: 'dark', shots: true },
  { id: 'mobile-light', width: 390, height: 844, scheme: 'light', shots: true, scenes: true },
  { id: 'mobile-dark', width: 390, height: 844, scheme: 'dark', shots: true },
  { id: 'desktop-reduced-motion', width: 1440, height: 900, scheme: 'light', reduced: true },
  // --thorough only: the widths where mid-play faults hide. At rest and the moment rules, nothing else.
  { id: 'narrow-light', width: 1024, height: 1000, scheme: 'light', sweepOnly: true },
  { id: 'wide-light', width: 1800, height: 1100, scheme: 'light', sweepOnly: true },
];
const SCENE_FIX = 'Shorten it. Sequence: on a phone four actors leave each about 8 characters and a message label about 10, so use short names ("R", ".com") and say the rest in the source lines. Scene: panel lines to about 22 characters, statuses to one or two words, packets to about 6 characters. Trace: see the line lengths in ./kern catalog Trace.';
const OVERFLOW_FIX = 'Make the named element narrower: a table needs fewer columns or shorter cells, an image a width, a long unbroken word or address a shorter form. Do not fix it with styles.';
const MOMENT_FIX = {
  'scene/fit': SCENE_FIX,
  'figure/spill': 'Shorten the text or give it room in the figure at that moment; a label that is longest mid-play needs room for its longest state.',
  'figure/wrap': 'Keep figure labels to one line: shorten them, or give the row room for its longest state.',
  'layout/overflow': OVERFLOW_FIX,
};
// The page is served from a sub-folder, so a build that only works at a site root fails here.
const PREFIX = '/hosted/in/a/folder/';
const serve = (dir) => serveDir(dir, { prefix: PREFIX });

/** Wait until running animations and transitions have finished, so stills show end states. */
const settle = (page) =>
  page.evaluate(() =>
    Promise.race([
      Promise.allSettled(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished)),
      new Promise((r) => setTimeout(r, 4000)),
    ]).then(() => new Promise((r) => requestAnimationFrame(() => r()))),
  );

/** A JPEG of one figure, without the page bar, which would sit over the top of a figure taller than the window. */
async function jpeg(page, figure, file) {
  await page.evaluate(() => document.documentElement.setAttribute('data-kern-capture', ''));
  await figure.screenshot({ path: file, type: 'jpeg', quality: 85 });
  await page.evaluate(() => document.documentElement.removeAttribute('data-kern-capture'));
  return rel(file);
}

// Runs in the page. Returns plain data only.
function inspect({ mobile, reduced }) {
  const out = [];
  const name = (el) => {
    const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls}${text ? ` "${text}"` : ''}`;
  };
  const vw = window.innerWidth;

  // Horizontal overflow, with the elements that cause it.
  if (document.documentElement.scrollWidth > vw + 1) {
    const clipped = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true;
      return false;
    };
    const wide = [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && (r.right > vw + 1 || r.left < -1) && !clipped(el);
    });
    const outer = wide.filter((el) => !wide.some((o) => o !== el && o.contains(el)));
    out.push({ rule: 'layout/overflow', severity: 'error', message: `The page scrolls sideways by ${document.documentElement.scrollWidth - vw}px.`, where: outer.slice(0, 4).map(name).join('; '), fix: 'Make the named element narrower: a table needs fewer columns or shorter cells, an image a width, a long unbroken word or address a shorter form. Do not fix it with styles.' });
  }

  // Margin notes must not sit on top of each other or on a wide figure.
  const notes = [...document.querySelectorAll('.kern-sidenote, .kern-code-note')];
  const blocks = [...document.querySelectorAll('.kern-article > *, .kern-section > *')];
  const hit = (a, b) => {
    const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return x > 2 && y > 2;
  };
  const seen = new Set();
  for (const n of notes) {
    const r = n.getBoundingClientRect();
    if (!r.width) continue;
    for (const o of [...notes, ...blocks]) {
      if (o === n || o.contains(n) || n.contains(o) || seen.has(o)) continue;
      if (hit(r, o.getBoundingClientRect())) {
        out.push({ rule: 'layout/overlap', severity: 'error', message: 'A margin note overlaps other content.', where: `${name(n)} over ${name(o)}`, fix: 'Move the note earlier in the text, shorten it, or put a paragraph between it and the next note or wide figure.' });
        break;
      }
    }
    seen.add(n);
  }

  // Line length of body paragraphs.
  // Margin notes sit inside their paragraph in the source; they are not part of its lines.
  const prose = (p) => {
    const copy = p.cloneNode(true);
    copy.querySelectorAll('.kern-sidenote, .kern-noteref').forEach((n) => n.remove());
    return copy.textContent.trim().length;
  };
  // A note that is not floated into the margin adds its own lines to the paragraph's height.
  const noNote = (p) => [...p.querySelectorAll('.kern-sidenote')].every((n) => getComputedStyle(n).float !== 'none');
  const paras = [...document.querySelectorAll('.kern-article > p, .kern-section > p')].filter((p) => prose(p) > 160 && noNote(p));
  if (paras.length) {
    const cpl = paras.map((p) => {
      const lines = Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight));
      return prose(p) / Math.max(1, lines);
    });
    const avg = Math.round(cpl.reduce((a, b) => a + b, 0) / cpl.length);
    if (avg > 85 || avg < (mobile ? 25 : 40)) {
      out.push({ rule: 'type/measure', severity: 'warning', message: `Body text averages ${avg} characters a line (aim for 45 to 80${mobile ? ', 30 to 50 on a phone' : ''}).`, fix: 'Keep prose in the text column; do not widen it or set its font size.' });
    }
  }

  for (const a of document.querySelectorAll('.kern-contents a, .kern-article a[href^="#"]')) {
    const id = decodeURIComponent(a.hash.slice(1));
    if (id && !document.getElementById(id)) out.push({ rule: 'content/anchor', severity: 'error', message: `Link to #${id}, but nothing on the page has that id.`, where: name(a), fix: a.closest('.kern-contents') ? 'This entry is in the front matter `contents` of content.mdx. Give a <Section> that id, or correct or remove the entry.' : 'Give a <Section> that id, or correct the link.' });
  }
  if (document.querySelectorAll('h1').length !== 1) out.push({ rule: 'content/title', severity: 'error', message: `The page has ${document.querySelectorAll('h1').length} top-level headings; it needs exactly one.`, fix: 'Use <Header> once for the title and <Section> or ## for everything else.' });

  for (const img of document.querySelectorAll('img')) {
    if (!img.hasAttribute('alt')) out.push({ rule: 'content/image-alt', severity: 'error', message: 'Image without alt text.', where: img.getAttribute('src') ?? name(img), fix: 'Describe the image in alt, or use alt="" if it is decoration.' });
    if (!img.getAttribute('width') || !img.getAttribute('height')) out.push({ rule: 'layout/image-size', severity: 'warning', message: 'Image without width and height; the page will jump as it loads.', where: img.getAttribute('src') ?? name(img), fix: 'Set width and height, or import the image so Astro does.' });
  }

  // Tables and code that no longer fit. Both stay inside their box, so nothing overflows the
  // page, but the content is hard to read.
  const lineCount = (el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  };
  for (const table of document.querySelectorAll('.kern-article table')) {
    const columns = table.rows[0]?.cells.length ?? 0;
    // A two-column table may hold a sentence in a cell; a wider one is for short values.
    const limit = columns >= 3 ? 3 : 5;
    const worst = [...table.querySelectorAll('th, td')].map((cell) => ({ cell, lines: lineCount(cell) })).sort((x, y) => y.lines - x.lines)[0];
    if (worst && worst.lines >= limit) out.push({ rule: 'layout/table-wrap', severity: 'warning', message: `A table cell wraps onto ${worst.lines} lines${mobile ? ' on the phone' : ''}.`, where: name(worst.cell), fix: 'Drop a column, shorten the cell text, or move the detail into prose. Four columns is the most a phone can hold.' });
  }
  for (const pre of document.querySelectorAll('.kern-article pre')) {
    if (pre.scrollWidth > pre.clientWidth + 2) {
      const longest = Math.max(...pre.textContent.split('\n').map((l) => l.length));
      const fits = Math.floor((longest * pre.clientWidth) / pre.scrollWidth) - 1;
      out.push({ rule: 'layout/code-clipped', severity: 'warning', message: `Code is cut off at the edge${mobile ? ' on the phone' : ''}: the longest line is ${longest} characters and about ${fits} fit.`, where: name(pre), fix: `Break or shorten lines to ${fits} characters or fewer, or show less code.` });
    }
  }

  // Text that runs out of its own box, e.g. a stat value too long for its cell.
  for (const el of document.querySelectorAll('.kern-article *, .kern-header *')) {
    if (el.closest('pre, .kern-scene, .kern-trace, table') || getComputedStyle(el).display.startsWith('inline')) continue;
    // The element's own text only: a margin note inside a paragraph is meant to sit outside it.
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own.length) continue;
    const right = Math.max(...own.map((n) => {
      const range = document.createRange();
      range.selectNode(n);
      return range.getBoundingClientRect().right;
    }));
    const over = Math.round(right - el.getBoundingClientRect().right);
    if (over > 1) out.push({ rule: 'layout/spill', severity: 'error', message: `Text runs ${over}px past the edge of its box${mobile ? ' on the phone' : ''} and may cover what is next to it.`, where: name(el), fix: 'Shorten it, or give it a wider box. In Stats a value holds about 7 characters (put the unit or the comparison in the label). In a Sequence on a phone an actor name holds about 8 characters and a message label about 10.' });
  }

  const tiny = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement;
    if (!node.textContent.trim() || !el || !el.getClientRects().length) continue;
    if (parseFloat(getComputedStyle(el).fontSize) < 11) tiny.add(el);
  }
  // Text a block marks as one line that must fit its box, outside stepped figures (those are checked per step).
  for (const el of document.querySelectorAll('[data-kern-fit]')) {
    if (el.closest('[data-kern-steps]') || !el.getClientRects().length) continue;
    if (el.scrollWidth > el.clientWidth + 1) out.push({ rule: 'layout/fit', severity: 'error', message: `Text is wider than its box${mobile ? ' on the phone' : ''}.`, where: name(el), fix: 'Shorten it: labels in a figure have room for about 12 to 22 characters. See ./kern catalog for the block.' });
  }
  if (tiny.size) out.push({ rule: 'type/small', severity: 'warning', message: `${tiny.size} piece(s) of text under 11px.`, where: [...tiny].slice(0, 3).map(name).join('; '), fix: 'Use var(--text-label) as the smallest size.' });

  if (reduced) {
    const running = document.getAnimations().filter((a) => a.playState === 'running');
    if (running.length) out.push({ rule: 'motion/reduced', severity: 'error', message: `${running.length} animation(s) still run when the reader asks for reduced motion.`, where: running.slice(0, 3).map((a) => (a.effect?.target ? name(a.effect.target) : 'unknown')).join('; '), fix: 'Wrap the animation in @media (prefers-reduced-motion: no-preference), or switch it off under reduce and show the end state.' });
  }
  return { issues: out, height: document.documentElement.scrollHeight };
}

/**
 * @param {{ dist: string, outDir: string, shots?: boolean, languages?: string[], moments?: boolean, thorough?: boolean }} options
 *   `languages`: the page's other languages, each checked like the main one; their screenshots and issues carry the
 *   code. `moments`: visit every mark of every figure with a clock (the moment sweep). `thorough`: also sweep in dark
 *   and at 1024 and 1800 px
 * @returns {Promise<{ issues: object[], shots: string[], loaded: { url: string, bytes: number, first: boolean }[],
 *   heights: Record<string, number>, browser: string, moments: { figures: object[], visited: number, ms: number } | null }>}
 *   `loaded`: every file the page asked for, with its size as sent (text gzipped) and whether it was
 *   asked for before the reader scrolls; `heights`: each variant's page height; `browser`: its version
 */
export async function browserChecks({ dist, outDir, shots = true, languages = [], moments = true, thorough = false }) {
  const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  const server = await serve(dist);
  const base = `http://127.0.0.1:${server.address().port}${PREFIX}`;
  const browser = await launch();
  const browserVersion = await browser.version();
  const found = new Map(); // de-duplicated across variants
  const saved = [];
  const heights = {};
  let loaded = [];
  let first = new Set();
  // The moment sweep: the figures seen at 1440 in light, every mark visited in any variant, and the time it took.
  const figures = [];
  let visited = 0;
  let sweepMs = 0;
  const add = (issue, variant) => {
    const key = `${issue.rule}|${issue.message}|${issue.where ?? ''}`;
    const had = found.get(key);
    if (had) had.seen.push(variant);
    else found.set(key, { ...issue, seen: [variant] });
  };
  if (shots) {
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
  }

  try {
    for (const lang of ['', ...languages])
    for (const variant of VARIANTS.filter((x) => !x.sweepOnly || (thorough && moments))) {
      const v = lang ? { ...variant, id: `${lang}-${variant.id}` } : variant;
      const context = await browser.newContext({ viewport: { width: v.width, height: v.height }, deviceScaleFactor: 1, colorScheme: v.scheme, reducedMotion: v.reduced ? 'reduce' : 'no-preference' });
      const page = await context.newPage();
      // Animated figures start finished, so whole-page screenshots are stills; steps are clicked below. Figures with
      // a clock also put it out (kernSeek), for the moment sweep.
      await page.addInitScript(SEEK_INIT);
      const requests = [];
      // A failed request is reported once, by the response handler below.
      page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && add({ rule: 'runtime/console', severity: 'error', message: m.text().slice(0, 300), fix: 'Fix the script error; open the page with ./kern dev to see it.' }, v.id));
      page.on('pageerror', (e) => add({ rule: 'runtime/error', severity: 'error', message: String(e).slice(0, 300), fix: 'Fix the script error; open the page with ./kern dev to see it.' }, v.id));
      page.on('response', (r) => {
        if (r.status() >= 400) add({ rule: 'runtime/request', severity: 'error', message: `${r.status()} for ${r.url().replace(base, '/')}`, fix: 'Check the path. Import images in the MDX (import pic from "./pic.png") rather than writing an address that starts with "/": the page must work from any folder.' }, v.id);
        else requests.push(r.url());
      });
      await page.goto(lang ? `${base}${lang}/` : base, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts.ready);
      // What has been asked for before any scrolling: the first view.
      if (v.id === 'desktop-light') first = new Set(requests);
      // Scroll through once so islands that load when visible are present.
      // On the way down, see whether anything passes under the contents rail, which stays put.
      const under = await page.evaluate(async () => {
        const rail = document.querySelector('.kern-contents');
        const texts = rail && getComputedStyle(rail).display !== 'none' ? [...document.querySelectorAll('.kern-article *')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) : [];
        const hits = new Set();
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 3) {
          scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 20));
          if (!texts.length) continue;
          const a = rail.getBoundingClientRect();
          for (const el of texts) {
            const b = el.getBoundingClientRect();
            if (b.width && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) hits.add(`${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 30)}"`);
          }
        }
        scrollTo(0, 0);
        return [...hits];
      });
      if (under.length && !v.sweepOnly) add({ rule: 'layout/rail', severity: 'error', message: 'Content passes under the contents rail while scrolling.', where: under.slice(0, 3).join('; '), fix: 'Nothing in the page should reach the window\'s left edge, where the contents lines are. Remove the style or element that puts it there; if a kit block does this, report it.' }, v.id);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(100);
      if (!v.reduced) await settle(page);

      const result = await page.evaluate(inspect, { mobile: v.width < 720, reduced: !!v.reduced });
      if (!v.sweepOnly) heights[v.id] = result.height;
      result.issues.forEach((i) => add(i, v.id));

      if (!v.reduced && !v.sweepOnly) {
        await page.evaluate(axeSource);
        const axe = await page.evaluate(() => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } }));
        for (const violation of axe.violations) {
          add({ rule: `a11y/${violation.id}`, severity: ['serious', 'critical'].includes(violation.impact) ? 'error' : 'warning', message: violation.help, where: violation.nodes.slice(0, 3).map((n) => n.target.join(' ')).join('; '), fix: violation.nodes[0]?.failureSummary?.replace(/\s+/g, ' ').slice(0, 240) ?? violation.helpUrl }, v.id);
        }
      }

      if (shots && v.shots) {
        // One viewport at a time, by scrolling. A full-page capture resizes the page, which
        // restarts animations and would show them mid-flight.
        const slices = Math.ceil(result.height / v.height);
        for (let i = 0; i < slices; i++) {
          const file = path.join(outDir, `${v.id}-${String(i + 1).padStart(2, '0')}.jpg`);
          // The bar and the fade at the foot stay in the window; after the first slice they would cover the seams.
          await page.evaluate(([y, hide]) => {
            document.documentElement.toggleAttribute('data-kern-capture', hide);
            scrollTo(0, y);
          }, [i * v.height, i > 0]);
          await page.waitForTimeout(80);
          await page.screenshot({ path: file, type: 'jpeg', quality: 85 });
          saved.push(rel(file));
        }
        await page.evaluate(() => {
          document.documentElement.removeAttribute('data-kern-capture');
          scrollTo(0, 0);
        });
      }

      // Every played figure: each step button must select its step (a picture per step), and a figure with a clock
      // is visited at each of its marks (the rules, contrast and a picture at each).
      const sweeps = moments && (v.scenes || (thorough && (variant.id === 'desktop-dark' || v.sweepOnly)));
      if (v.scenes || sweeps) {
        const main = variant.id === 'desktop-light';
        const mobile = v.width < 720;
        const phone = mobile ? ' on the phone' : '';
        const size = variant.id.split('-')[0];
        const prefix = lang ? `${lang}-` : '';
        for (const f of await figureList(page)) {
          const fig = page.locator(FIGURES).nth(f.index - 1);
          // What the page's author called it: the messages name the figure by its kind.
          const called = `${f.kind} (playable figure ${f.index} on the page)`;
          await fig.scrollIntoViewIfNeeded().catch(() => {});
          let clock = null;
          if (f.clock && moments) {
            clock = await waitForClock(fig);
            if (!clock) add({ rule: 'clock/hydrate', severity: 'error', message: `${called} has a play clock but never woke up (hydrated) in the browser.`, fix: 'Hydrate it: <Component client:visible … />.' }, v.id);
          }
          if (v.scenes && f.stepped) {
            const buttons = fig.locator('[data-kern-step]');
            const count = await buttons.count();
            if (!(await fig.locator('[data-kern-play]').count())) add({ rule: 'scene/play', severity: 'error', message: `${called} has no play control.`, fix: 'Use the kit <Scene> or <Trace> component rather than a copy of its markup.' }, v.id);
            for (let b = 0; b < count; b++) {
              // A figure with one variant keeps its button for the keyboard but out of sight, where a
              // pointer cannot reach it: press it as the keyboard would.
              await buttons.nth(b).click({ timeout: 4000 }).catch(() => buttons.nth(b).evaluate((el) => el.click()));
              await settle(page);
              if ((await buttons.nth(b).getAttribute('aria-current')) !== 'step') {
                add({ rule: 'scene/steps', severity: 'error', message: `${called}: pressing step ${b + 1} did not select it.`, fix: 'It must be hydrated: <Scene client:visible …> or <Trace client:visible={{ rootMargin: "800px" }} …>.' }, v.id);
              }
              for (const problem of await fig.evaluate(sceneFit)) {
                add({ rule: 'scene/fit', severity: 'error', message: `${called}, step ${b + 1}${phone}: ${problem}`, fix: SCENE_FIX }, v.id);
              }
              if (shots) saved.push(await jpeg(page, fig, path.join(outDir, `${prefix}scene-${f.index}-step-${b + 1}-${size}.jpg`)));
            }
          }
          if (main && clock) {
            const names = clock.marks.map((m) => m.name);
            if (!names.length || (names.every((n) => /^step-\d+$/.test(n)) && !f.hasSteps)) add({ rule: 'clock/marks', severity: 'warning', message: `${called} has a clock but no marks: name the moments worth checking (marks).`, fix: 'Pass marks to usePlayClock: the moments where it draws the most, the widest or something different, such as a thing half-way or the longest label shown (see the skill, "Beyond the kit").' }, v.id);
            else if (names.length > 60) add({ rule: 'clock/marks', severity: 'warning', message: `${called} has ${names.length} marks; the check visits every one.`, fix: 'Keep the marks that show something different, and leave out the moments in between.' }, v.id);
          }
          if (!sweeps || !clock) continue;
          const began = Date.now();
          const probing = main ? probeMarks(clock.marks) : [];
          const pictures = new Map();
          // Without the page bar for the whole sweep: see figurePng.
          await capturing(page, true);
          // A label that wraps at rest, as the page's pictures show it (a title on a phone), is the page's design, not
          // a fault of a moment: only wraps that rest does not have are reported.
          await seekTo(fig, clock.total);
          const atRest = new Set((await rulesAt(fig)).filter((i) => i.rule === 'figure/wrap' && i.key).map((i) => i.key));
          for (const mark of clock.marks) {
            if (!(await seekTo(fig, mark.at))) {
              add({ rule: 'clock/seek', severity: 'error', message: `${called}: moving its clock to ${mark.name} (${mark.at} ms) did not finish within 5 s.`, fix: 'A seek resolves once the moment has rendered: draw the figure from play.t, and do not hold it in a loop of its own (see the skill, "Beyond the kit").' }, v.id);
              break;
            }
            visited++;
            const see = ` See it: kern shot --at '[data-kern-clock] >> nth=${f.clockIndex}' --seek ${mark.name}${mobile ? ' --phone' : ''}`;
            for (const { rule, problem } of (await rulesAt(fig)).filter((i) => i.rule !== 'figure/wrap' || !atRest.has(i.key))) add({ rule, severity: 'error', message: `${called}, at ${mark.name} (${mark.at} ms)${phone}: ${problem}`, fix: `${MOMENT_FIX[rule]}${see}` }, v.id);
            if (!v.sweepOnly) for (const issue of await contrastAt(page, fig)) add({ ...issue, message: `${called}, at ${mark.name}: ${issue.message}` }, v.id);
            if (probing.includes(mark)) pictures.set(mark.name, await figurePng(fig));
            if (shots && v.scenes) {
              const file = path.join(outDir, `${prefix}scene-${f.index}-at-${mark.name}-${size}.jpg`);
              await fig.screenshot({ path: file, type: 'jpeg', quality: 85 });
              saved.push(rel(file));
            }
          }
          for (const name of await purityProbe(fig, probing, pictures)) {
            add({ rule: 'clock/pure', severity: 'warning', message: `${called} draws ${name} differently when it is reached from a later moment: its picture depends on something other than its clock (a timer, a counter, a CSS animation carrying meaning).`, fix: 'Draw it from play.t only (see the skill, "Beyond the kit").' }, v.id);
          }
          await seekTo(fig, clock.total);
          await capturing(page, false);
          const ms = Date.now() - began;
          sweepMs += ms;
          if (main && !lang) figures.push({ index: f.index, kind: f.kind, name: clock.name, total: clock.total, marks: clock.marks, ms });
        }
        // A page's own played figure without a clock: seen only at rest.
        if (main) {
          for (const called of await page.evaluate((selector) => {
            const all = [...document.querySelectorAll(selector)];
            return [...document.querySelectorAll('[data-kern-play]')].filter((el) => !el.closest('[data-kern-clock]')).map((el) => {
              const fig = el.closest(selector);
              return fig ? `${window.__kernKindOf(fig)} (playable figure ${all.indexOf(fig) + 1} on the page)` : 'A figure';
            });
          }, FIGURES)) {
            add({ rule: 'clock/missing', severity: 'warning', message: `${called} plays, but has no clock, so kern check sees it only at rest.`, fix: 'Build it on usePlayClock from @kern/kit/replay.tsx (see the skill, "Beyond the kit").' }, v.id);
          }
        }
      }
      if (v.id === 'desktop-light') loaded = [...new Set(requests)];
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }

  const bytes = (url) => {
    const p = path.join(dist, decodeURIComponent(new URL(url).pathname).slice(PREFIX.length));
    const file = fs.existsSync(p) && fs.statSync(p).isDirectory() ? path.join(p, 'index.html') : p;
    if (!fs.existsSync(file)) return 0;
    // As a host sends it: text is compressed, fonts and images already are.
    return /\.(html|css|js|mjs|json|svg|txt|xml)$/.test(file) ? zlib.gzipSync(fs.readFileSync(file)).length : fs.statSync(file).size;
  };
  return { issues: [...found.values()], shots: saved, moments: moments ? { figures, visited, ms: sweepMs } : null, loaded: loaded.map((url) => ({ url: url.replace(base, '/'), bytes: bytes(url), first: first.has(url) })), heights, browser: browserVersion };
}

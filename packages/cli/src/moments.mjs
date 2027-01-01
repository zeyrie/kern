// Moments: what `kern check` and `kern shot --seek` share to look at a played figure at a point of its timeline.
// A figure built on the kit's usePlayClock puts a handle on its root under window.kernSeek (el.kernClock, see
// packages/kit/src/replay.tsx); these move it, let it settle, and run the figure rules there.
import { KernError } from './paths.mjs';

/** @typedef {{ index: number, kind: 'Trace'|'Scene'|'Sequence'|'Gates'|'Cycle'|'Figure', name: string,
 *   total: number, marks: { name: string, at: number }[] }} Clocked  one played figure, marks sorted by time */

/** The init script for the check and for `kern shot --seek`: figures rest finished (kernStill) and put out their clock. */
export const SEEK_INIT = () => {
  window.kernStill = true;
  window.kernSeek = true;
};

/** Every played figure, outermost only: stepped ones and clocked ones, in page order. */
export const FIGURES = ':is([data-kern-steps], [data-kern-clock]):not(:is([data-kern-steps], [data-kern-clock]) *)';

/** What the page's author called the figure: its kind, from the kit's class names. Runs in the page. */
export function kindOf(el) {
  const c = el.classList;
  if (c.contains('kern-seq')) return 'Sequence';
  if (c.contains('kern-scene')) return 'Scene';
  if (c.contains('kern-gates')) return 'Gates';
  if (c.contains('kern-cycle')) return 'Cycle';
  if (typeof el.className === 'string' && el.className.includes('trace')) return 'Trace';
  return 'Figure';
}

/**
 * Finish what CSS is doing inside the figure, so a moment is seen as arrived: finite animations and transitions
 * finished, infinite ones paused at 0, SVG animations paused at 0. Repeated while finishing starts new ones.
 */
export const settleFigure = (locator) =>
  locator.evaluate(async (el) => {
    const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
    for (let round = 0; round < 5; round++) {
      await frames();
      let finished = 0;
      for (const a of el.getAnimations({ subtree: true })) {
        const timing = a.effect?.getComputedTiming();
        if (timing?.iterations === Infinity) {
          a.pause();
          a.currentTime = 0;
        } else if (a.playState !== 'finished') {
          try {
            a.finish();
            finished++;
          } catch {
            // An animation that cannot finish (no end) is left as it is.
          }
        }
      }
      for (const svg of el.querySelectorAll('svg')) {
        svg.pauseAnimations?.();
        svg.setCurrentTime?.(0);
      }
      if (!finished) break;
    }
    await frames();
  });

/** Every figure on the page, as `[{ index (1-based), kind, name, clock, stepped, hasSteps, clockIndex }]`. */
export const figureList = (page) =>
  page.evaluate(`window.__kernKindOf ??= ${kindOf.toString()}`).then(() => page.evaluate(
    (selector) => {
      const kind = window.__kernKindOf;
      return [...document.querySelectorAll(selector)].map((el, i) => ({
        index: i + 1,
        kind: kind(el),
        name: el.getAttribute('data-kern-clock') ?? '',
        clock: el.hasAttribute('data-kern-clock'),
        stepped: el.hasAttribute('data-kern-steps'),
        hasSteps: !!el.querySelector('[data-kern-step]'),
        // Its place among every [data-kern-clock] on the page, for `kern shot --at '[data-kern-clock] >> nth=…'`.
        clockIndex: el.hasAttribute('data-kern-clock') ? [...document.querySelectorAll('[data-kern-clock]')].indexOf(el) : -1,
      }));
    },
    FIGURES,
  ));

/** The figure's clock once it has hydrated: `{ name, total, marks: [{ name, at }] }` in time order, or null. */
export async function waitForClock(locator, ms = 10000) {
  const handle = await locator.evaluateHandle((el) => el).catch(() => null);
  if (!handle) return null;
  try {
    await locator.page().waitForFunction((el) => !!el.kernClock, handle, { timeout: ms });
  } catch {
    return null;
  } finally {
    await handle.dispose().catch(() => {});
  }
  return locator.evaluate((el) => {
    const c = el.kernClock;
    return { name: c.name, total: c.total, marks: Object.entries(c.marks).map(([name, at]) => ({ name, at })).sort((a, b) => a.at - b.at) };
  });
}

/** A moment for `--seek`: 1200, 1200ms, 50%, start, end or a mark's name; in ms. */
export function resolveMoment(clock, value) {
  const v = String(value);
  let m;
  if ((m = /^(\d+)(ms)?$/.exec(v))) return Number(m[1]);
  if ((m = /^(\d+(?:\.\d+)?)%$/.exec(v))) return Math.round((clock.total * Number(m[1])) / 100);
  if (v === 'start') return 0;
  if (v === 'end') return clock.total;
  const mark = clock.marks.find((k) => k.name === v);
  if (mark) return mark.at;
  throw new KernError(`There is no moment "${v}" in this figure.`, `Its marks: ${clock.marks.map((k) => `${k.name} (${k.at} ms)`).join(', ') || 'none'}. Or give a time: 1200, 1200ms, 50%.`);
}

// Runs in the page, on one Scene: text that does not fit where it is drawn.
export function sceneFit(scene) {
  const problems = [];
  const text = (el) => `"${el.textContent.trim().slice(0, 30)}"`;
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  for (const panel of scene.querySelectorAll('.kern-scene-panel')) {
    const box = panel.getBoundingClientRect();
    for (const el of panel.querySelectorAll('.kern-scene-panel-body > *, .kern-scene-panel-head > *')) {
      const r = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      if (r.right > box.right + 1 || range.getBoundingClientRect().right > box.right - 1) problems.push(`${text(el)} is wider than its panel.`);
    }
    const [title, status] = panel.querySelectorAll('.kern-scene-panel-head > *');
    if (title && status && hit(title.getBoundingClientRect(), status.getBoundingClientRect())) problems.push(`the status ${text(status)} runs into the panel title.`);
  }
  for (const link of scene.querySelectorAll('.kern-scene-link')) {
    const packet = link.querySelector('.kern-scene-packet');
    const label = link.querySelector('.kern-scene-link-label');
    if (!packet) continue;
    const p = packet.getBoundingClientRect();
    if (label && hit(p, label.getBoundingClientRect())) problems.push(`the packet ${text(packet)} covers the link label ${text(label)}.`);
    for (const panel of scene.querySelectorAll('.kern-scene-panel')) if (hit(p, panel.getBoundingClientRect())) problems.push(`the packet ${text(packet)} covers a panel.`);
  }
  // Any block can mark text that must fit on one line in its box.
  for (const el of scene.querySelectorAll('[data-kern-fit]')) {
    if (el.scrollWidth > el.clientWidth + 1) problems.push(`${text(el)} is wider than its panel.`);
  }
  return [...new Set(problems)];
}

/**
 * Runs in the page, on one figure at one moment: `[{ rule, problem }]`. A function handed to the page cannot reach
 * its neighbours, so `rulesAt` puts `sceneFit` in the page first, as window.__kernSceneFit.
 */
export function figureRules(el) {
  const out = [];
  for (const problem of window.__kernSceneFit(el)) out.push({ rule: 'scene/fit', problem });

  const label = (e) => {
    const text = (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
    if (text) return `"${text}"`;
    const cls = typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    return `${e.tagName.toLowerCase()}${cls}`;
  };
  const skipped = (e) => {
    if (e.closest('.kern-sr, .kern-warp')) return true;
    const svg = e.closest('svg');
    if (svg && svg !== e) return true;
    for (let d = e.parentElement; d; d = d.parentElement) if (d.tagName === 'DETAILS' && !d.open && !e.closest('summary')) return true;
    if (!e.getClientRects().length) return true;
    const style = getComputedStyle(e);
    if (style.display === 'none' || style.visibility === 'hidden') return true;
    // Fully transparent, here or above it inside the figure: nobody sees it.
    for (let d = e; d && d !== el.parentElement; d = d.parentElement) if (getComputedStyle(d).opacity === '0') return true;
    return false;
  };

  // figure/spill: something drawn past the figure's left or right edge, after its clipping ancestors.
  const box = el.getBoundingClientRect();
  const spills = [];
  for (const e of el.querySelectorAll('*')) {
    if (skipped(e)) continue;
    const r = e.getBoundingClientRect();
    let left = r.left;
    let right = r.right;
    let top = r.top;
    let bottom = r.bottom;
    for (let a = e.parentElement; a; a = a.parentElement) {
      if (getComputedStyle(a).overflowX !== 'visible') {
        const c = a.getBoundingClientRect();
        left = Math.max(left, c.left);
        right = Math.min(right, c.right);
        top = Math.max(top, c.top);
        bottom = Math.min(bottom, c.bottom);
      }
      if (a === el) break;
    }
    if (right - left <= 0 || bottom - top <= 0) continue;
    const past = Math.max(box.left - left, right - box.right);
    if (past > 1) spills.push({ e, side: box.left - left >= right - box.right ? 'left' : 'right', past: Math.round(past) });
  }
  for (const s of spills.filter((s) => !spills.some((o) => o !== s && o.e.contains(s.e))).slice(0, 3)) {
    out.push({ rule: 'figure/spill', problem: `${label(s.e)} reaches ${s.past}px past the figure's ${s.side} edge` });
  }

  // figure/wrap: labels meant to stay on one line. Counted as the lines a piece of the label's text is broken onto,
  // not by its box's height, which a fixed-size chip or a list of items also has.
  const LABELS = '.kern-tag, .kern-scene-status, [data-kern-step], [data-kern-fit]';
  const linesOf = (e) => {
    let most = 1;
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const tops = [];
      for (const r of range.getClientRects()) if (r.width > 0 && !tops.some((t) => Math.abs(t - r.top) < r.height / 2)) tops.push(r.top);
      most = Math.max(most, tops.length);
    }
    return most;
  };
  for (const e of el.querySelectorAll(LABELS)) {
    if (e.querySelector(LABELS) || skipped(e)) continue;
    const lines = linesOf(e);
    // A step's label is checked even where it wraps at rest too: that is the fault this rule is for.
    if (lines > 1) out.push({ rule: 'figure/wrap', problem: `${label(e)} wraps onto ${lines} lines`, key: e.closest('[data-kern-step]') ? null : label(e) });
  }

  // layout/overflow: the page scrolls sideways at this moment.
  const over = document.documentElement.scrollWidth - innerWidth;
  if (over > 1) out.push({ rule: 'layout/overflow', problem: `the page scrolls sideways by ${over}px` });
  return out;
}

/** Run the figure rules on the figure at `locator`, where it is now. */
export async function rulesAt(locator) {
  // Given as source through the debugging protocol, which a page's own script policy does not stop.
  await locator.page().evaluate(`window.__kernSceneFit ??= ${sceneFit.toString()}`);
  return locator.evaluate(figureRules);
}

/**
 * axe's colour contrast on the figure only (axe must already be in the page). Issues as the whole-page axe run maps
 * them. Text the figure dims on purpose at this moment (an opacity under 1 on it or around it, inside the figure: a
 * step not reached yet, or one already done) is left out: the same text is checked at full strength at rest.
 */
export async function contrastAt(page, locator) {
  const violations = await locator.evaluate(async (el) => {
    const dimmed = (node) => {
      for (let d = node; d && d !== el.parentElement; d = d.parentElement) if (parseFloat(getComputedStyle(d).opacity) < 1) return true;
      return false;
    };
    const axe = await window.axe.run(el, { runOnly: { type: 'rule', values: ['color-contrast'] }, elementRef: true });
    return axe.violations
      .map((v) => ({ id: v.id, impact: v.impact, help: v.help, helpUrl: v.helpUrl, nodes: v.nodes.filter((n) => !(n.element && dimmed(n.element))).map((n) => ({ target: n.target, failureSummary: n.failureSummary })) }))
      .filter((v) => v.nodes.length);
  });
  return violations.map((violation) => ({
    rule: `a11y/${violation.id}`,
    severity: ['serious', 'critical'].includes(violation.impact) ? 'error' : 'warning',
    message: violation.help,
    where: violation.nodes.slice(0, 3).map((n) => n.target.join(' ')).join('; '),
    fix: violation.nodes[0]?.failureSummary?.replace(/\s+/g, ' ').slice(0, 240) ?? violation.helpUrl,
  }));
}

/**
 * Move the figure's clock to `ms`, wait for it to draw there, and settle what CSS is doing. False when the seek did
 * not finish within `limit` ms (a figure that never renders the moment would otherwise hold the check forever).
 */
export async function seekTo(locator, ms, limit = 5000) {
  const done = await locator.evaluate((e, [at, wait]) => Promise.race([e.kernClock.seek(at).then(() => true), new Promise((r) => setTimeout(() => r(false), wait))]), [ms, limit]);
  if (done) await settleFigure(locator);
  return done;
}

/**
 * A PNG of the figure, in memory. The caller hides the page bar for the whole sweep (`capturing`) rather than around
 * each picture: showing and hiding the bar's blurred fade makes Chromium repaint, which the purity probe need not see.
 */
export const figurePng = (locator) => locator.screenshot({ type: 'png' });

/** Hide the page bar and the fade at the foot (kit.css), or show them again. */
export const capturing = (page, on) => page.evaluate((hide) => document.documentElement.toggleAttribute('data-kern-capture', hide), on);

/** The marks the purity probe looks at again: the first, the middle one, and the last but one (fewer if there are fewer). */
export function probeMarks(marks) {
  const picks = new Set([0, Math.floor((marks.length - 1) / 2), marks.length - 2].filter((i) => i >= 0 && i < marks.length));
  return [...picks].sort((a, b) => a - b).map((i) => marks[i]);
}

/**
 * The purity probe: seek again, in reverse order, to the marks whose pictures were taken during the sweep
 * (`pictures`: mark name → PNG), and compare. Returns the names of the marks drawn differently.
 */
export async function purityProbe(locator, marks, pictures) {
  const differ = [];
  for (const mark of [...marks].reverse()) {
    if (!pictures.has(mark.name)) continue;
    await seekTo(locator, mark.at);
    // Byte for byte: with partial raster off (chromium.mjs), the same moment gives the same picture.
    if (!(await figurePng(locator)).equals(pictures.get(mark.name))) differ.push(mark.name);
  }
  return differ;
}

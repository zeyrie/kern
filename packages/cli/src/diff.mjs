// Comparing a page's pictures: the last check against a saved baseline, or one baseline against another.
// It builds and checks nothing; it reads the JPEGs `.kern/shots/` and baseline folders hold.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { KernError, cacheDir, pagesHomeOrThrow, pagesIn, projectDir, rel, tokensDir, version } from './paths.mjs';
import { loadSharp } from './images.mjs';
import { CSS as GALLERY_CSS, esc } from './gallery.mjs';

export const LABEL = /^[a-z0-9][a-z0-9._-]*$/;
const SLICE = /^(?:([a-z]{2,3}(?:-[a-z0-9]+)?)-)?((?:desktop|mobile)-(?:light|dark))-(\d\d)\.jpg$/;

/** Throw the user's error for a label that is not a baseline name. */
export function checkLabel(label) {
  if (typeof label !== 'string' || !LABEL.test(label)) {
    throw new KernError(`"${label}" is not a baseline name.`, 'Use lower-case letters, digits, dots, dashes and underscores, starting with a letter or digit: before, 0.1.7, kit-change.');
  }
}

/** A project's baseline folder: $KERN_BASELINES/<page>/<label>, else <project>/.kern/baselines/<label>. */
export function baselineDir(dir, label) {
  checkLabel(label);
  const home = process.env.KERN_BASELINES;
  return home
    ? path.join(path.resolve(home), path.basename(dir), label)
    : path.join(dir, '.kern', 'baselines', label);
}

const baselineParent = (dir) => {
  const home = process.env.KERN_BASELINES;
  return home ? path.join(path.resolve(home), path.basename(dir)) : path.join(dir, '.kern', 'baselines');
};

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** A project's saved baselines: label, picture count, time and size. */
export function baselines(given) {
  const dir = projectDir(given);
  const parent = baselineParent(dir);
  const labels = fs.existsSync(parent)
    ? fs.readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(parent, e.name, 'baseline.json'))).map((e) => e.name).sort()
    : [];
  const list = labels.map((label) => {
    const folder = path.join(parent, label);
    const manifest = readJson(path.join(folder, 'baseline.json')) ?? {};
    const bytes = fs.readdirSync(folder).filter((f) => f.endsWith('.jpg')).reduce((n, f) => n + fs.statSync(path.join(folder, f)).size, 0);
    return { label, pictures: (manifest.shots ?? []).length, at: manifest.at ?? null, mb: Math.round(bytes / 1e4) / 100 };
  });
  return { page: path.basename(dir), baselines: list };
}

/** Copy a check's pictures and manifest into a baseline folder. */
export function saveBaseline(dir, label, shotsDir, manifest) {
  const target = baselineDir(dir, label);
  const replaced = fs.existsSync(target);
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target, { recursive: true });
  for (const shot of manifest.shots ?? []) fs.copyFileSync(path.join(shotsDir, shot.file), path.join(target, shot.file));
  fs.writeFileSync(path.join(target, 'baseline.json'), JSON.stringify({ ...manifest, label }, null, 2));
  return { label, dir: rel(target), pictures: (manifest.shots ?? []).length, replaced };
}

const missingBaseline = (dir, label) => {
  const saved = baselines(dir).baselines.map((b) => b.label);
  return new KernError(`${path.basename(dir)} has no baseline "${label}".`, `Save one with: kern check --baseline ${label}. Saved here: ${saved.length ? saved.join(', ') : 'none'}.`);
};

const browserOf = (manifest) => (typeof manifest.browser === 'string' ? manifest.browser : manifest.browser?.version ?? null);
const major = (v) => (v == null ? null : String(v).split('.')[0]);

/** The pixels that differ by more than the threshold, and how many there are. */
function compareRaw(a, b, threshold) {
  const count = a.info.width * a.info.height;
  const differing = new Uint8Array(count);
  let pixels = 0;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    if (Math.abs(a.data[o] - b.data[o]) > threshold || Math.abs(a.data[o + 1] - b.data[o + 1]) > threshold || Math.abs(a.data[o + 2] - b.data[o + 2]) > threshold || Math.abs(a.data[o + 3] - b.data[o + 3]) > threshold) {
      differing[i] = 1;
      pixels++;
    }
  }
  return { differing, pixels };
}

const svgText = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const decode = (sharp, file) => sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

/** One picture: before | after | diff, with a label over each panel. */
async function writeTriptych(sharp, fromFile, toFile, outFile, { threshold, percent }) {
  const a = await decode(sharp, fromFile);
  const b = await decode(sharp, toFile);
  const w1 = a.info.width, h1 = a.info.height, w2 = b.info.width, h2 = b.info.height;
  const sameSize = w1 === w2 && h1 === h2;
  const labels = sameSize ? ['before', 'after', `diff ${percent.toFixed(2)} %`] : [`before ${w1} × ${h1}`, `after ${w2} × ${h2}`];
  const panels = sameSize ? [w1, w1, w1] : [w1, w2];
  const lefts = [];
  let x = 0;
  for (const w of panels) {
    lefts.push(x);
    x += w + 16;
  }
  const width = panels.reduce((n, w) => n + w, 0) + 16 * (panels.length - 1);
  const height = 28 + Math.max(h1, h2);

  const composite = [];
  composite.push({ input: fromFile, left: 0, top: 28 });
  composite.push({ input: toFile, left: lefts[1], top: 28 });
  if (sameSize) {
    const { differing } = compareRaw(a, b, threshold);
    const diff = Buffer.alloc(w1 * h1 * 4);
    for (let i = 0; i < w1 * h1; i++) {
      const o = i * 4;
      if (differing[i]) {
        diff[o] = 230; diff[o + 1] = 20; diff[o + 2] = 20; diff[o + 3] = 255;
      } else {
        for (let c = 0; c < 3; c++) diff[o + c] = Math.round(128 + (b.data[o + c] - 128) * 0.3);
        diff[o + 3] = 255;
      }
    }
    const diffPng = await sharp(diff, { raw: { width: w1, height: h1, channels: 4 } }).png().toBuffer();
    composite.push({ input: diffPng, left: lefts[2], top: 28 });
  }
  const texts = labels.map((label, i) => `<text x="${lefts[i] + 8}" y="19" font-family="sans-serif" font-size="14" fill="#333">${svgText(label)}</text>`).join('');
  composite.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${texts}</svg>`), left: 0, top: 0 });
  await sharp({ create: { width, height, channels: 4, background: '#ffffff' } }).composite(composite).png().toFile(outFile);
}

const DIFF_CSS = `
article{max-width:var(--grid-full);margin:var(--space-8) auto 0;padding:0 var(--grid-page-padding)}
article h1{font-family:var(--font-display);font-size:var(--text-h2);line-height:var(--leading-h2);font-weight:var(--heading-weight);letter-spacing:var(--heading-tracking);margin:0}
article p{margin:var(--space-2) 0 0;color:var(--color-text-secondary);font-family:var(--font-ui);font-size:var(--text-label);line-height:var(--leading-label)}
article p.warn{color:var(--color-text-primary)}
article section{margin-top:var(--space-7);border-top:var(--stroke-hairline) solid var(--color-line-rule);padding-top:var(--space-4)}
article h2{margin:0;font-size:var(--text-body);line-height:var(--leading-body);font-weight:var(--heading-weight)}
article .file{color:var(--color-text-primary)}
article img.triptych{display:block;max-width:100%;height:auto;margin-top:var(--space-3);border:var(--stroke-hairline) solid var(--color-line-rule);border-radius:var(--radius-s);background:var(--color-surface-sunken)}
article .moved a{color:var(--color-text-primary)}
article .moved span{white-space:nowrap;margin-right:var(--space-2)}
`;

const countWords = [['changed', 'changed'], ['size', 'resized'], ['moved', 'moved'], ['missing', 'missing'], ['new', 'new'], ['under', 'close'], ['same', 'the same']];
const countsText = (counts) => countWords.filter(([k]) => counts[k]).map(([k, word]) => `${counts[k]} ${word}`).join(', ') || 'no pictures';

const sliceOf = (file) => {
  const m = SLICE.exec(file);
  return m ? { variant: `${m[1] ? `${m[1]}-` : ''}${m[2]}`, nn: Number(m[3]) } : null;
};

/**
 * Compare one project's pictures: `from` a baseline label, `to` another label, or the last check (`to` undefined).
 * @returns {Promise<object>} the DiffResult, also written as `diff.json` beside the report
 */
export async function diffProject(dir, from, { to, threshold = 16, tolerance = 0.05 } = {}) {
  const page = path.basename(dir);
  checkLabel(from);
  if (to !== undefined) checkLabel(to);
  const fromFolder = baselineDir(dir, from);
  const fromManifest = readJson(path.join(fromFolder, 'baseline.json'));
  if (!fs.existsSync(fromFolder) || !fromManifest) throw missingBaseline(dir, from);
  let toFolder, toManifest;
  if (to !== undefined) {
    toFolder = baselineDir(dir, to);
    toManifest = readJson(path.join(toFolder, 'baseline.json'));
    if (!fs.existsSync(toFolder) || !toManifest) throw missingBaseline(dir, to);
  } else {
    toFolder = path.join(dir, '.kern', 'shots');
    toManifest = readJson(path.join(dir, '.kern', 'shots.json'));
    if (!fs.existsSync(toFolder) || !toManifest) throw new KernError(`${page} has no pictures from a check yet.`, 'Run kern check first.');
  }

  let sharp = null;
  const imageLibrary = () => {
    if (!sharp) sharp = loadSharp();
    if (!sharp) throw new KernError('The image library did not load, so the pictures cannot be compared.', 'Run kern doctor to see what is wrong with this install.');
    return sharp;
  };

  const fromShots = new Map((fromManifest.shots ?? []).map((s) => [s.file, s]));
  const toShots = new Map((toManifest.shots ?? []).map((s) => [s.file, s]));
  const names = [...new Set([...fromShots.keys(), ...toShots.keys()])].sort();

  const results = [];
  for (const file of names) {
    const f = fromShots.get(file);
    const t = toShots.get(file);
    if (!t) { results.push({ file, status: 'missing' }); continue; }
    if (!f) { results.push({ file, status: 'new' }); continue; }
    if (f.sha1 === t.sha1) { results.push({ file, status: 'same' }); continue; }
    const sharpNow = imageLibrary();
    const a = await decode(sharpNow, path.join(fromFolder, file));
    const b = await decode(sharpNow, path.join(toFolder, file));
    if (a.info.width !== b.info.width || a.info.height !== b.info.height) {
      results.push({ file, status: 'size', size: [`${a.info.width}×${a.info.height}`, `${b.info.width}×${b.info.height}`] });
      continue;
    }
    const { pixels } = compareRaw(a, b, threshold);
    const percent = Math.round((pixels / (a.info.width * a.info.height)) * 100 * 1000) / 1000;
    results.push({ file, status: percent <= tolerance ? 'under' : 'changed', percent });
  }

  // Whole-page slices after a height change: the first differing slice keeps its status; later ones moved.
  const heightsFrom = fromManifest.heights ?? {};
  const heightsTo = toManifest.heights ?? {};
  const moves = [];
  const variants = [...new Set(Object.keys(heightsFrom).filter((v) => v in heightsTo && heightsFrom[v] !== heightsTo[v]))].sort();
  for (const variant of variants) {
    const slices = results
      .map((r) => ({ r, s: sliceOf(r.file) }))
      .filter(({ s }) => s && s.variant === variant)
      .sort((x, y) => x.s.nn - y.s.nn);
    const first = slices.find(({ r }) => r.status !== 'same' && r.status !== 'under');
    if (!first) continue;
    for (const { r, s } of slices) if (s.nn > first.s.nn) r.status = 'moved';
    moves.push({ variant, from: heightsFrom[variant], to: heightsTo[variant], first: first.r.file });
  }

  const counts = { same: 0, under: 0, changed: 0, size: 0, moved: 0, missing: 0, new: 0 };
  for (const r of results) counts[r.status]++;
  const failing = new Set(['changed', 'size', 'missing', 'new', 'moved']);
  const ok = !results.some((r) => failing.has(r.status));

  const browserFrom = browserOf(fromManifest);
  const browserTo = browserOf(toManifest);
  const browser = { from: browserFrom, to: browserTo, differs: major(browserFrom) !== major(browserTo) || !browserFrom || !browserTo };

  const toName = to ?? 'last check';
  const reportDir = path.join(dir, '.kern', 'diff', to !== undefined ? `${from}-to-${to}` : from);
  fs.rmSync(reportDir, { recursive: true, force: true });
  fs.mkdirSync(reportDir, { recursive: true });

  for (const r of results) {
    if (!['changed', 'size', 'moved'].includes(r.status)) continue;
    if (!fromShots.has(r.file) || !toShots.has(r.file)) continue;
    const png = path.join(reportDir, `${r.file.replace(/\.jpg$/, '')}.png`);
    await writeTriptych(imageLibrary(), path.join(fromFolder, r.file), path.join(toFolder, r.file), png, { threshold, percent: r.percent ?? 0 });
    r.triptych = rel(png);
  }

  const reportFile = path.join(reportDir, 'index.html');
  const report = { page, from, to: toName, ok, report: rel(reportFile), folder: rel(reportDir), counts, browser, moves, results };

  const movedByVariant = (variant) => results.filter((r) => r.status === 'moved' && sliceOf(r.file)?.variant === variant);

  const resultHtml = (r) => {
    const facts = [r.status, ...(r.percent !== undefined ? [`${r.percent.toFixed(2)} %`] : []), ...(r.size ? [r.size.join(' → ')] : [])].join(' · ');
    let picture = '';
    if (r.triptych) picture = `<img class="triptych" src="${esc(path.basename(r.triptych))}" alt="${esc(`${r.file}: before, after and diff`)}">`;
    else if (r.status === 'missing') picture = `<img class="triptych" src="${esc(pathToFileURL(path.join(fromFolder, r.file)).href)}" alt="${esc(r.file)}">`;
    else if (r.status === 'new') picture = `<img class="triptych" src="${esc(pathToFileURL(path.join(toFolder, r.file)).href)}" alt="${esc(r.file)}">`;
    return `<section><h2>${esc(r.file)}</h2><p class="file">${esc(facts)}</p>${picture}</section>`;
  };

  const rank = { changed: 0, size: 1, missing: 2, new: 3 };
  const shown = results
    .filter((r) => r.status in rank)
    .sort((a, b) => (rank[a.status] - rank[b.status]) || (b.percent ?? 0) - (a.percent ?? 0) || a.file.localeCompare(b.file));

  const label = (name) => (name === toName && to === undefined ? 'These pictures' : `Baseline "${name}"`);
  const moveHtml = moves.map((m) => {
    const dirWord = m.to > m.from ? 'taller' : 'shorter';
    const lines = movedByVariant(m.variant).filter((r) => sliceOf(r.file).nn > sliceOf(m.first).nn);
    const namesHtml = lines.map((r) => `<span>${r.triptych ? `<a href="${esc(path.basename(r.triptych))}">${esc(r.file)}</a>` : esc(r.file)}</span>`).join(' ');
    return `<p>${esc(`The page is ${Math.abs(m.to - m.from)} px ${dirWord} at ${m.variant} from ${m.first}: later slices moved.`)}</p>${namesHtml ? `<p class="moved">${namesHtml}</p>` : ''}`;
  }).join('\n');

  const tokens = fs.readFileSync(path.join(tokensDir, 'dist', 'relay.css'), 'utf8');
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kern diff: ${esc(page)}</title>
<style>${tokens}${GALLERY_CSS}${DIFF_CSS}</style>
<article>
<h1>${esc(page)}: ${esc(from)} → ${esc(toName)}</h1>
<p>${esc(countsText(counts))}</p>
<p>${esc(`Baseline "${from}": Kern ${fromManifest.kern ?? 'unknown'}, browser ${browserFrom ?? 'unknown'}. ${label(toName)}: Kern ${toManifest.kern ?? 'unknown'}, browser ${browserTo ?? 'unknown'}.`)}</p>
${browser.differs ? `<p class="warn">${esc(`The baseline was made with browser ${browserFrom ?? 'unknown'}, these pictures with ${browserTo ?? 'unknown'}: some differences may be the browser's.`)}</p>` : ''}
${moveHtml}
${shown.map(resultHtml).join('\n')}
</article>
</html>
`;
  fs.writeFileSync(reportFile, html);
  fs.writeFileSync(path.join(reportDir, 'diff.json'), JSON.stringify(report, null, 2));
  return report;
}

/**
 * Compare one baseline against every page in the pages folder, and write one overview of them.
 */
export async function diffAll(from, options = {}) {
  checkLabel(from);
  const home = pagesHomeOrThrow();
  const names = pagesIn(home);
  const entries = await Promise.all(names.map(async (page) => {
    const dir = path.join(home, page);
    const reportDir = path.join(dir, '.kern', 'diff', options.to !== undefined ? `${from}-to-${options.to}` : from);
    try {
      const result = await diffProject(dir, from, options);
      return { page, dir, reportDir, result, ok: result.ok, counts: result.counts, report: path.join(reportDir, 'index.html') };
    } catch (error) {
      if (!(error instanceof KernError)) throw error;
      return { page, dir, error: error.message };
    }
  }));
  const ok = entries.every((e) => e.ok);

  const card = (e) => {
    const firstTriptych = e.result?.results.find((r) => r.triptych);
    const shot = path.join(e.dir, '.kern', 'shots', 'desktop-light-01.jpg');
    const coverFile = firstTriptych ? path.join(e.reportDir, path.basename(firstTriptych.triptych)) : shot;
    const cover = fs.existsSync(coverFile)
      ? `<img class="cover" src="${esc(pathToFileURL(coverFile).href)}" alt="" loading="lazy">`
      : `<div class="cover none">No pictures</div>`;
    const facts = e.result ? countsText(e.result.counts).split(', ').join(' · ') : e.error;
    const inner = `${cover}<div class="text"><h2>${esc(e.page)}</h2><p class="facts">${esc(facts)}</p></div>`;
    return e.report && fs.existsSync(e.report) ? `<a class="card" href="${esc(pathToFileURL(e.report).href)}">${inner}</a>` : `<a class="card" aria-disabled="true">${inner}</a>`;
  };
  const tokens = fs.readFileSync(path.join(tokensDir, 'dist', 'relay.css'), 'utf8');
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kern diff: ${esc(from)}</title>
<style>${tokens}${GALLERY_CSS}</style>
<header><h1>Pages: ${esc(from)}</h1><p>${esc(`${entries.length} page${entries.length === 1 ? '' : 's'} · compared with their last check · Kern ${version}`)}</p></header>
<main>
${entries.map(card).join('\n')}
</main>
</html>
`;
  const file = path.join(cacheDir, 'diff', from, 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  return {
    from,
    file,
    url: pathToFileURL(file).href,
    ok,
    pages: entries.map((e) => (e.result ? { page: e.page, ok: e.ok, counts: e.counts, report: e.report } : { page: e.page, ok: false, error: e.error })),
  };
}

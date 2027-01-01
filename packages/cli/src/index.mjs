// The Kern library. Every CLI command is one of these functions; scripts can import them.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { KernError, MARK, browsersDir, cacheDir, checkout, findProject, givenDir, kitDir, modulesDir, pagesHome, pagesHomeOrThrow, pagesIn, projectDir, rel, root, run, settings, show, tokensDir, version } from './paths.mjs';
import { lint } from './lint.mjs';
import { gallery } from './gallery.mjs';
import { baselines, baselineDir, checkLabel, diffAll, diffProject, saveBaseline } from './diff.mjs';
import { announce, rebuiltSince, servedBuild, withdraw } from './serving.mjs';
import { formats, globalSkill, refreshGlobalSkill, init, kitCurrent, migrate, pages, prepare, skillState, themes } from './project.mjs';

export { KernError, lint, init, migrate, pages, globalSkill, refreshGlobalSkill, gallery, formats, themes, version, diffAll, baselines };

const starter = path.join(root, 'starter');
const astroBin = path.join(modulesDir, 'astro', 'bin', 'astro.mjs');
/** Run Astro in a project with Kern's configuration, which `prepare` put there with the kit. */
const astro = (dir, args, options) => run('node', [astroBin, ...args, '--config', path.join('.kern', 'kit', 'astro.config.mjs')], { cwd: dir, ...options });
// Sizes as sent (text gzipped). `firstView` is what loads before the reader scrolls: it decides how fast the
// page appears, so going over is an error. `page` is everything the whole page loads; a long page with many
// figures may honestly need more, so going over is a warning.
const BUDGET = { js: 200_000, css: 40_000, html: 80_000, firstView: 600_000, page: 2_000_000 };

/**
 * The size limits for a project: Kern's, which suit most pages, with any the project sets in its
 * kern.json ("budget": { "js": 400 }, in KB). A long, detailed page is allowed to be a heavy one.
 */
function budgetFor(dir) {
  const own = settings(dir).budget ?? {};
  const limits = { ...BUDGET };
  const raised = [];
  for (const [kind, kb] of Object.entries(own)) {
    if (!(kind in BUDGET) || typeof kb !== 'number' || !(kb > 0)) throw new KernError(`"budget" in kern.json: "${kind}": ${JSON.stringify(kb)} is not a limit Kern knows.`, `Use numbers in KB for any of: ${Object.keys(BUDGET).join(', ')}. For example "budget": { "js": 400 }.`);
    limits[kind] = kb * 1000;
    raised.push(kind);
  }
  return { limits, raised };
}
const last = (text, n = 1500) => text.replace(/\x1b\[[0-9;]*m/g, '').trim().slice(-n);

/** Starter text left in a page: lines of content.mdx that are word for word a starter's. */
function placeholders(dir) {
  return contentFiles(dir).flatMap((file) => placeholdersIn(file));
}

/** A page's content: content.mdx, then content.<code>.mdx for each other language. */
function contentFiles(dir) {
  const src = path.join(dir, 'src');
  if (!fs.existsSync(src)) return [];
  return fs.readdirSync(src).filter((f) => /^content(\.[A-Za-z-]+)?\.mdx$/.test(f)).sort((a, b) => a.length - b.length || a.localeCompare(b)).map((f) => path.join(src, f));
}

/** The codes of a page's other languages: ['de', 'ta']. */
export const otherLanguages = (dir) => contentFiles(dir).map((f) => path.basename(f).split('.')).filter((parts) => parts.length === 3).map((parts) => parts[1]);

function placeholdersIn(file) {
  // Lines that carry content: not imports, structure, or the starter's own comments.
  const lines = (text) => {
    let comment = false;
    return text.split('\n').map((line) => {
      if (line.includes('{/*')) comment = true;
      const skip = comment || line.trim().length < 25 || /^\s*(import |---|-\s*\{|<Section |<\/|\|\s*-)/.test(line);
      if (line.includes('*/}')) comment = false;
      return skip ? null : line.trim();
    });
  };
  const known = new Set();
  for (const f of formats()) for (const line of lines(fs.readFileSync(path.join(starter, 'formats', `${f}.mdx`), 'utf8'))) if (line) known.add(line);
  const issues = [];
  lines(fs.readFileSync(file, 'utf8')).forEach((line, i) => {
    if (line && known.has(line)) issues.push({ rule: 'content/placeholder', severity: 'error', message: `Starter text was left in: "${line.slice(0, 70)}"`, file: rel(file), line: i + 1, fix: 'Replace it with the real content, or delete the block if the page does not need it.' });
  });
  return issues;
}

/** Rebuild the tokens. Only a checkout has their seeds; an install carries them built. */
export async function buildTokens() {
  if (!checkout) return { ok: true, output: 'Tokens come built with the install.' };
  // Skip when the output is newer than every source, so pages checked at the same time don't
  // rewrite each other's theme files mid-build.
  const tokens = tokensDir;
  const mtime = (p) => (fs.existsSync(p) ? fs.statSync(p).mtimeMs : 0);
  const sources = ['build.mjs', 'foundation.json', ...themes().map((t) => `themes/${t}.json`)].map((f) => mtime(path.join(tokens, f)));
  const outputs = themes().flatMap((t) => [`dist/${t}.css`, `dist/${t}.json`]).map((f) => mtime(path.join(tokens, f)));
  if (Math.min(...outputs) > Math.max(...sources)) return { ok: true, output: 'Tokens are up to date.' };
  const { code, output } = await run('node', [path.join(tokensDir, 'build.mjs')]);
  return { ok: code === 0, output };
}

/** Tokens, then the page. Returns the path of the built site. */
export async function build(given) {
  const dir = projectDir(given);
  // A kern serve running for this page keeps dist up to date: use what it built, and do not build beside it.
  const served = await servedBuild(dir);
  if (served) return { page: path.basename(dir), dist: show(path.join(dir, 'dist')), saved: null, served };
  const tokens = await buildTokens();
  if (!tokens.ok) throw new KernError(`Tokens failed to build:\n${last(tokens.output)}`, 'Fix tokens/foundation.json or tokens/themes/*.json.');
  prepare(dir);
  const { code, output } = await astro(dir, ['build']);
  if (code !== 0) throw new KernError(`The page failed to build:\n${last(output)}`, 'Fix the error above. In MDX, leave blank lines inside block tags and close every tag.');
  relocate(path.join(dir, 'dist'));
  // Smaller to download, the same to look at: fonts cut to the page's characters, PNGs repacked.
  const { slim } = await import('./slim.mjs');
  const saved = await slim(path.join(dir, 'dist'), { cache: path.join(cacheDir, 'fonts'), from: dir });
  return { page: path.basename(dir), dist: show(path.join(dir, 'dist')), saved };
}

/**
 * Make the built page work from any address: a domain root, a sub-folder, or a bucket path.
 * Astro writes asset addresses from the site root ("/_astro/…"); a single page can use
 * addresses relative to itself instead.
 */
function relocate(dist) {
  const edit = (file, change) => fs.writeFileSync(file, change(fs.readFileSync(file, 'utf8')));
  // Each language is one folder down, so its addresses climb one level.
  const pages = [['index.html', './'], ...fs.readdirSync(dist, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(dist, e.name, 'index.html'))).map((e) => [`${e.name}/index.html`, '../'])];
  for (const [file, up] of pages) edit(path.join(dist, file), (html) => html.replaceAll('="/_astro/', `="${up}_astro/`).replaceAll('url(/_astro/', `url(${up}_astro/`));
  const assets = path.join(dist, '_astro');
  if (!fs.existsSync(assets)) return;
  for (const f of fs.readdirSync(assets)) if (f.endsWith('.css')) edit(path.join(assets, f), (css) => css.replaceAll('url(/_astro/', 'url(./'));
}

/**
 * Build the page and serve the built folder, exactly as a host would. Resolves with the
 * address and a `close` function.
 *
 * With `watch`, a change to the page, the kit or the tokens rebuilds the page and reloads it
 * in the browser. `onRebuild` is called after each attempt with `{ ok, files, ms, error? }`;
 * while a build fails the browser shows the error, with the lines around it.
 */
export async function serve(given, { port = 4400, watch = false, onRebuild } = {}) {
  const dir = projectDir(given);
  const { serveDir } = await import('./serve.mjs');
  const { errorPage } = await import('./error-page.mjs');
  const dist = path.join(dir, 'dist');
  const failed = (error, files) => errorPage({ output: error.message, fix: error.fix, files, root: dir });
  // While it watches, it says so in the project, so check, shot and build use its dist instead of
  // building the same folder beside it.
  let url;
  const say = (state) => watch && announce(dir, { watching: true, url, ...state });
  // When watching, a page that does not build yet is still served: as its error, until it is fixed.
  let failure;
  let started = Date.now();
  say({ building: true, started });
  await build(dir).catch((error) => {
    if (!watch) throw error;
    failure = error;
  });
  let server;
  for (let p = port; !server && p < port + 20; p++) {
    server = await serveDir(dist, { port: p, live: watch }).catch((error) => {
      if (error.code !== 'EADDRINUSE') throw error;
    });
  }
  if (!server) throw new KernError(`Ports ${port} to ${port + 19} are all in use.`, 'Pass another with --port.');
  if (failure) server.failure = failed(failure, []);
  url = `http://localhost:${server.address().port}/`;
  say({ building: false, started, ok: !failure, error: failure?.message, fix: failure?.fix });
  const watchers = watch ? watchSources(dir, async (files) => {
    const start = Date.now();
    say({ building: true, started: start });
    try {
      await build(dir);
      say({ building: false, started: start, ok: true });
      server.reload();
      onRebuild?.({ ok: true, files, ms: Date.now() - start });
    } catch (error) {
      say({ building: false, started: start, ok: false, error: error.message, fix: error.fix });
      server.reload(failed(error, files));
      onRebuild?.({ ok: false, files, ms: Date.now() - start, error: error.message });
    }
  }) : [];
  const close = () => {
    withdraw(dir);
    watchers.forEach((w) => w.close());
    server.close();
    server.closeAllConnections();
  };
  return { page: path.basename(dir), dist: show(dist), url, watching: watch, ...(failure && { error: failure.message }), close };
}

/**
 * Call `changed(files)` when anything a page is built from changes: its own source, the kit,
 * the token seeds. Changes that arrive together, or while a build runs, become one call.
 */
function watchSources(dir, changed) {
  // The project's own files; and, when Kern runs from a checkout, the kit and the token seeds it is built from.
  const places = [
    [path.join(dir, 'src'), true],
    [path.join(dir, MARK), false],
    ...(checkout ? [[path.join(kitDir, 'src'), true], [path.join(tokensDir, 'foundation.json'), false], [path.join(tokensDir, 'build.mjs'), false], [path.join(tokensDir, 'themes'), true]] : []),
  ];
  const pending = new Set();
  let timer;
  let busy = false;
  const flush = async () => {
    if (busy || !pending.size) return;
    busy = true;
    const files = [...pending];
    pending.clear();
    await changed(files);
    busy = false;
    flush(); // anything saved during the build
  };
  return places.filter(([p]) => fs.existsSync(p)).map(([p, recursive]) =>
    fs.watch(p, { recursive }, (_event, name) => {
      const file = show(recursive && name ? path.join(p, name) : p);
      // Editors write temporary files next to the one being saved.
      if (/(^|\/)(\.|#)|~$|\.sw.$|\.tmp$/.test(name ?? '')) return;
      pending.add(file);
      clearTimeout(timer);
      timer = setTimeout(flush, 120);
    }),
  );
}

/**
 * Live preview. In a terminal it runs in the foreground until stopped. From a script or an
 * agent (`background`) it starts a detached server and returns its address; `stop` ends it.
 */
export async function dev(given, { background = false, stop = false } = {}) {
  const dir = projectDir(given);
  const page = path.basename(dir);
  if (stop) {
    const { code, output } = await astro(dir, ['dev', 'stop']);
    return { page, stopped: code === 0, detail: last(output, 200) };
  }
  const tokens = await buildTokens();
  if (!tokens.ok) throw new KernError(`Tokens failed to build:\n${last(tokens.output)}`);
  prepare(dir);
  if (!background) return astro(dir, ['dev'], { inherit: true });
  const { code, output } = await astro(dir, ['dev', '--background']);
  const url = output.match(/https?:\/\/[^\s"\\]+/)?.[0];
  if (code !== 0 || !url) throw new KernError(`The preview did not start:\n${last(output, 600)}`, 'If one is already running, stop it with: kern dev --stop');
  return { page, url, stop: 'kern dev --stop' };
}

/** Download Kern's own browser into the user's cache folder, for machines without Chrome or one like it. */
export async function setup() {
  const { code, output } = await run('node', [path.join(modulesDir, 'playwright-core', 'cli.js'), 'install', 'chromium', '--only-shell'], { env: { PLAYWRIGHT_BROWSERS_PATH: browsersDir } });
  if (code !== 0) throw new KernError(`Downloading the browser failed:\n${last(output)}`, 'Check the network and run kern setup again.');
  // Downloaded is not the same as usable: start it once.
  const { ownBrowserTrouble, OWN_FIX } = await import('./chromium.mjs');
  const trouble = await ownBrowserTrouble();
  if (trouble) throw new KernError(`The browser was downloaded to ${show(browsersDir)}, but it does not start: ${trouble}.`, OWN_FIX);
  return { browsers: show(browsersDir) };
}

/**
 * What Kern can do on this machine and in this folder, and what unblocks the rest. Nothing is
 * installed up front; each capability is found when asked for.
 * @returns {Promise<{ ok: boolean, version: string, checks: { name: string, state: 'ready' | 'blocked' | 'note', detail: string, fix?: string }[] }>}
 *   `ok` is false only when building pages is blocked.
 */
export async function doctor(given) {
  const checks = [];
  const add = (name, state, detail, fix) => checks.push({ name, state, detail, ...(fix && { fix }) });
  const major = Number(process.versions.node.split('.')[0]);
  add('Node', major >= 22 ? 'ready' : 'blocked', `${process.versions.node}${major >= 22 ? '' : ', but Kern needs 22 or newer'}`, major >= 22 ? undefined : 'Upgrade Node: brew upgrade node');
  const parts = [astroBin, path.join(tokensDir, 'dist', 'relay.css'), path.join(kitDir, 'src', 'route.astro')].filter((p) => !fs.existsSync(p));
  add('Building pages', parts.length ? 'blocked' : 'ready', parts.length ? `missing: ${parts.map(show).join(', ')}` : `Kern ${version}, with its kit, theme and page builder`, parts.length ? (checkout ? 'Run: npx pnpm install && node tokens/build.mjs' : 'Reinstall Kern: brew reinstall kern') : undefined);

  const { findBrowser, ownBrowserTrouble, BROWSER_FIX, OWN_FIX } = await import('./chromium.mjs');
  const browser = await findBrowser().catch(() => null);
  const trouble = browser ? null : await ownBrowserTrouble().catch(() => null);
  add(
    'Looking at pages (check\'s browser half, shot)',
    browser ? 'ready' : 'blocked',
    browser ? `${browser.name}${browser.own ? '' : `, ${show(browser.path)}`}` : trouble ? `Kern's own browser is downloaded but does not start: ${trouble}; check still lints, builds and weighs the page, but nobody looks at it` : 'no Chromium-family browser found; check still lints, builds and weighs the page, but nobody looks at it',
    browser ? undefined : trouble ? OWN_FIX : BROWSER_FIX,
  );
  add('Smaller fonts and images', 'ready', 'fonts are cut to each page\'s characters and PNGs repacked on every build');

  const from = givenDir(given);
  const dir = findProject(from);
  if (!dir) {
    const old = fs.existsSync(path.join(from, 'src', 'pages', '[...lang].astro'));
    add('Project', 'note', old ? `${show(from)} is a page from Kern's workshop` : `${show(from)} is not a Kern project`, old ? `Turn it into one: kern migrate${given ? ` ${given}` : ''}` : `Start one here: kern init${given ? ` ${given}` : ''}`);
  } else {
    const s = settings(dir);
    add('Project', 'ready', `${show(dir)} (${s.theme} theme, ${s.format})`);
    const link = fs.lstatSync(path.join(dir, 'node_modules'), { throwIfNoEntry: false });
    const linked = link?.isSymbolicLink() && fs.readlinkSync(path.join(dir, 'node_modules')) === modulesDir;
    const real = link && !link.isSymbolicLink();
    add('Kit in this project', real ? 'blocked' : kitCurrent(dir) && linked ? 'ready' : 'note', real ? 'node_modules is a folder of installed packages, not a link to Kern\'s' : kitCurrent(dir) && linked ? 'the copy in .kern is the installed Kern\'s' : 'older than the installed Kern, or not made yet; the next build, check or serve brings it up to date', real ? 'Remove node_modules; Kern links its own.' : undefined);
    const skill = skillState(dir);
    const stale = skill.filter((k) => k.state !== 'current');
    add('Skill for agents', stale.length ? 'blocked' : 'ready', stale.length ? stale.map((k) => `${k.place}: ${k.state}`).join('; ') : `current in ${skill.map((k) => k.place).join(' and ')}`, stale.length ? 'Write the installed Kern\'s skill into the project: kern init' : undefined);
  }
  // The skill for every folder: optional, but an old one misleads an agent more than none.
  const everywhere = globalSkill().places;
  const states = [...new Set(everywhere.map((k) => k.state))];
  const off = everywhere.every((k) => k.state === 'missing');
  const old = everywhere.filter((k) => k.state === 'outdated');
  add(
    'Skill in every folder',
    old.length ? 'blocked' : states.length === 1 && states[0] === 'current' ? 'ready' : 'note',
    off ? 'not installed: agents find the skill inside each project' : everywhere.map((k) => `${k.place}: ${k.state === 'linked' ? 'a link, left as it is' : k.state === 'other' ? 'another skill named kern, left as it is' : k.state}`).join('; '),
    old.length ? 'Bring it up to this Kern: kern skill --global' : off ? 'Optional. For agents started outside a project to know Kern: kern skill --global' : everywhere.some((k) => k.state === 'missing') ? 'Install it in the places it is missing: kern skill --global' : undefined,
  );
  const home = pagesHome();
  add('Pages folder', 'note', home ? `${show(home)}, ${pagesIn(home).length} page(s): kern init <name> starts a page there, and its pages can be named from any folder (kern serve <name>)` : 'not set: pages are made where you run kern init', home ? undefined : 'Optional. To keep every page in one place: kern pages <folder>');
  const onPath = (bin) => (process.env.PATH ?? '').split(path.delimiter).some((d) => d && fs.existsSync(path.join(d, bin)));
  const agents = [['opencode', 'OpenCode'], ['claude', 'Claude Code'], ['codex', 'Codex'], ['cursor-agent', 'Cursor']].filter(([bin]) => onPath(bin)).map(([, name]) => name);
  add('Agents on this machine', 'note', agents.length ? `${agents.join(', ')}: each finds the skill in the project folder` : 'none of OpenCode, Claude Code, Codex or Cursor found on the PATH; any agent that reads AGENTS.md can still write the page');
  return { ok: !checks.some((c) => c.state === 'blocked' && ['Node', 'Building pages'].includes(c.name)), version, checks };
}

/** The block catalog, or one block (case-insensitive). */
export function catalog(name) {
  const data = JSON.parse(fs.readFileSync(path.join(kitDir, 'catalog.json'), 'utf8'));
  if (!name) return data;
  const wanted = name.toLowerCase();
  const block = data.blocks.find((b) => b.name.toLowerCase() === wanted) ?? data.blocks.find((b) => b.import.toLowerCase().includes(`/${wanted}.`));
  if (!block) throw new KernError(`No block "${name}".`, `Blocks: ${data.blocks.map((b) => b.name).join(', ')}.`);
  return block;
}

/** Browser issues name an element and its text. Find that text in the page's source. */
function locate(dir, issues) {
  const sources = fs.readdirSync(path.join(dir, 'src')).filter((f) => /^(content|scenes)(\.[A-Za-z-]+)?\.(mdx|ts)$/.test(f)).sort((a, b) => a.length - b.length).map((f) => path.join(dir, 'src', f)).map((f) => ({ file: show(f), lines: fs.readFileSync(f, 'utf8').split('\n') }));
  for (const issue of issues) {
    if (issue.file) continue;
    const quoted = [...`${issue.where ?? ''} ${issue.message}`.matchAll(/"([^"]{4,})"/g)].map((m) => m[1]);
    search: for (const text of quoted) {
      // The page shows typeset text; the source may differ past the first few words.
      for (const probe of [text, text.slice(0, 24), text.slice(0, 12)]) {
        if (probe.trim().length < 4) continue;
        for (const s of sources) {
          const line = s.lines.findIndex((l) => l.includes(probe.trim()));
          if (line >= 0) {
            issue.file = s.file;
            issue.line = line + 1;
            break search;
          }
        }
      }
    }
  }
}

function budget(dist, loaded, { limits: BUDGET, raised }) {
  const set = (kind) => (raised.includes(kind) ? ' (set in kern.json)' : '');
  const raise = (kind) => ` If this page needs to be this heavy (a long, detailed page with many figures), raise the limit in kern.json: "budget": { "${kind}": <KB> }, and say so in your report.`;
  const issues = [];
  const sizes = { js: 0, css: 0, html: 0 };
  const count = (p) => {
    const kind = path.extname(p).slice(1);
    if (kind in sizes && fs.existsSync(p)) sizes[kind] += zlib.gzipSync(fs.readFileSync(p)).length;
  };
  if (loaded) {
    // What the page really loads. The build can emit files no page refers to.
    for (const { url } of loaded) count(path.join(dist, url.endsWith('/') ? `${url}index.html` : url));
  } else {
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(p);
        else count(p);
      }
    };
    walk(dist);
  }
  const kb = (n) => `${Math.round(n / 1000)} KB`;
  const names = { js: 'JavaScript', css: 'CSS', html: 'HTML' };
  for (const kind of Object.keys(sizes)) {
    if (sizes[kind] > BUDGET[kind]) issues.push({ rule: `budget/${kind}`, severity: 'error', message: `${names[kind]} is ${kb(sizes[kind])} gzipped; the budget is ${kb(BUDGET[kind])}${set(kind)}.`, fix: `${kind === 'js' ? 'Only blocks that react to the reader should ship JavaScript; do not add client: directives to static blocks or new client libraries.' : 'Remove unused styles or content.'}${raise(kind)}` });
  }
  const sum = (files) => files?.reduce((total, r) => total + r.bytes, 0);
  const top = (files) => [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((r) => `${r.url} ${kb(r.bytes)}`).join('; ');
  const before = loaded?.filter((r) => r.first);
  const firstView = sum(before);
  const page = sum(loaded);
  if (firstView > BUDGET.firstView) {
    issues.push({ rule: 'budget/first-view', severity: 'error', message: `Before the reader scrolls, the page loads ${kb(firstView)}; the budget is ${kb(BUDGET.firstView)}${set('firstView')}.`, where: top(before), fix: `Load images below the top lazily (loading="lazy"), hydrate figures with client:visible, and drop fonts the page does not use.${raise('firstView')}` });
  }
  if (page > BUDGET.page) {
    issues.push({ rule: 'budget/page', severity: 'warning', message: `The whole page loads ${kb(page)}; pages are usually under ${kb(BUDGET.page)}.`, where: top(loaded), fix: 'Fine if the content needs it. Otherwise shrink the largest images.' });
  }
  return { issues, sizes: { ...sizes, firstView: firstView ?? null, page: page ?? null }, budget: BUDGET, raised };
}

/**
 * Components that pages have added themselves: not in the kit, so candidates to review, test and
 * promote into it.
 * @returns {{ page: string, name: string, file: string, kind: 'static' | 'interactive', lines: number,
 *   about: string, uses: number, animated: boolean, reducedMotion: boolean, literals: number, alsoIn: string[] }[]}
 * `all` looks at every page in the pages folder instead of one project; `alsoIn` then names the other
 * pages with a component of the same name, the strongest sign that it belongs in the kit.
 */
export function custom(given, { all = false } = {}) {
  const found = [];
  const home = pagesHome();
  if (all && !home) throw new KernError('--all looks at every page in your pages folder, and none is set.', 'Set it: kern pages <folder>');
  for (const project of all ? pagesIn(home).map((name) => path.join(home, name)) : [projectDir(given)]) {
    const page = path.basename(project);
    const src = path.join(project, 'src');
    if (!fs.existsSync(src)) continue;
    const all = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        // src/pages holds the route, which every page has.
        if (entry.isDirectory()) entry.name === 'node_modules' || p === path.join(src, 'pages') || walk(p);
        else all.push(p);
      }
    };
    walk(src);
    const content = all.filter((f) => /\.(mdx|astro|tsx|jsx)$/.test(f)).map((f) => ({ f, text: fs.readFileSync(f, 'utf8') }));
    const literals = lint([src]);
    for (const { f, text } of content.filter((c) => /\.(astro|tsx|jsx)$/.test(c.f))) {
      const name = path.basename(f).replace(/\.[a-z]+$/, '');
      // Its own styles: a stylesheet it imports counts as part of it.
      const sheets = [...text.matchAll(/import\s+['"](\.[^'"]+\.css)['"]/g)].map((m) => path.resolve(path.dirname(f), m[1])).filter((p) => fs.existsSync(p));
      const whole = [text, ...sheets.map((p) => fs.readFileSync(p, 'utf8'))].join('\n');
      // What it is for: the comment it opens with.
      const about = (text.match(/^(?:---\s*\n)?\s*((?:\/\/.*\n)+)/) ?? text.match(/^\s*(?:<!--|\/\*\*?)([\s\S]*?)(?:-->|\*\/)/))?.[1] ?? '';
      found.push({
        page,
        name,
        file: rel(f),
        kind: f.endsWith('.astro') ? 'static' : 'interactive',
        lines: whole.split('\n').length,
        about: about.replace(/^\s*(?:\/\/|\*)\s?/gm, '').replace(/\s+/g, ' ').trim(),
        uses: content.filter((c) => c.f !== f).reduce((n, c) => n + (c.text.match(new RegExp(`<${name}[\\s/>]`, 'g')) ?? []).length, 0),
        animated: /@keyframes|animation\s*:|transition\s*:|requestAnimationFrame|\.animate\(/.test(whole),
        reducedMotion: /prefers-reduced-motion/.test(whole),
        literals: literals.filter((i) => [f, ...sheets].map((p) => rel(p)).includes(i.file)).length,
        alsoIn: [],
      });
    }
  }
  for (const c of found) c.alsoIn = found.filter((o) => o.name === c.name && o.page !== c.page).map((o) => o.page);
  return found;
}

/**
 * One screenshot of one thing in one state (see shot.mjs for the options). Builds the page first;
 * `build: false` photographs the built page as it is, which is what to use beside `kern serve`.
 */
export async function shot(given, { build: fresh = true, ...options } = {}) {
  const dir = projectDir(given);
  const slug = path.basename(dir);
  const dist = path.join(dir, 'dist');
  if (!fresh && !fs.existsSync(path.join(dist, 'index.html'))) throw new KernError(`${slug} has not been built.`, 'Leave out --no-build.');
  const { findBrowser, BROWSER_FIX } = await import('./chromium.mjs');
  if (!(await findBrowser())) throw new KernError('There is no browser to photograph the page with.', BROWSER_FIX);
  const { takeShot } = await import('./shot.mjs');
  for (let attempt = 1; ; attempt++) {
    // Built here, or by a kern serve running for the page; if that builds again meanwhile, photograph again.
    const served = fresh ? (await build(dir)).served : null;
    const taken = await takeShot({ dist, outDir: path.join(dir, '.kern', 'shot'), ...options });
    if (!served || attempt === 3 || !rebuiltSince(dir, served.started)) return { page: slug, ...taken, served: served?.url ?? null };
  }
}

/**
 * Run every check on a project.
 * @param {string} [given] the project's folder; the one the command is run in when left out
 * @param {{ kit?: boolean, browser?: boolean, shots?: boolean, draft?: boolean, moments?: boolean, thorough?: boolean }} [options]
 *   `draft` allows starter text; `kit` also lints Kern's kit (for work on Kern itself); `moments: false` skips the
 *   visit to every mark of the played figures (not a full check then); `thorough` also visits them in dark and at
 *   1024 and 1800 px
 * @returns `looked`: whether the page was looked at in a browser. A check that passes without it is not a full one.
 *   `moments`: the played figures and the marks visited, or null when they were not.
 */
export async function check(given, { kit = false, browser = true, shots = true, draft = false, baseline, moments = true, thorough = false } = {}) {
  if (baseline !== undefined) checkLabel(baseline);
  const dir = projectDir(given);
  const slug = path.basename(dir);
  const dist = path.join(dir, 'dist');
  const issues = [];
  const ran = [];
  let saved = [];
  let sizes = null;
  let limits = null;
  let raised = [];
  let heights = null;
  let browserVersion = null;
  let shotsManifest = null;
  let swept = null;

  ran.push('tokens');
  const tokens = await buildTokens();
  if (!tokens.ok) issues.push({ rule: 'tokens/build', severity: 'error', message: last(tokens.output, 600), fix: 'Fix tokens/foundation.json or tokens/themes/*.json; colours must meet their contrast targets.' });

  ran.push('lint');
  issues.push(...lint([path.join(dir, 'src'), ...(kit ? [path.join(kitDir, 'src')] : [])]));
  if (!draft) issues.push(...placeholders(dir));

  // From here on the check reads dist. When a kern serve built it and builds it again meanwhile (a
  // save during the check), what was seen is a mix of two pages: look again.
  const before = issues.length;
  let built = false;
  let served = null;
  let loaded;
  let looked = false;
  for (let attempt = 1; ; attempt++) {
    issues.length = before;
    built = false;
    looked = false;
    loaded = undefined;
    heights = null;
    browserVersion = null;
    swept = null;
    if (tokens.ok) {
      if (attempt === 1) ran.push('build');
      try {
        served = (await build(dir)).served ?? null;
        built = true;
      } catch (error) {
        if (!(error instanceof KernError)) throw error;
        issues.push({ rule: 'build', severity: 'error', message: error.message, fix: error.fix });
      }
    }

    if (built && browser) {
      const { browserChecks } = await import('./browser.mjs');
      const { findBrowser, BROWSER_FIX } = await import('./chromium.mjs');
      if (!(await findBrowser())) {
        const { ownBrowserTrouble, OWN_FIX } = await import('./chromium.mjs');
        const trouble = await ownBrowserTrouble();
        issues.push({ rule: 'browser/none', severity: 'warning', message: `${trouble ? `Kern's own browser does not start (${trouble})` : 'There is no browser on this machine'}, so the page was built and weighed but not looked at: layout, contrast, figures and screenshots were not checked.`, fix: `${trouble ? OWN_FIX : BROWSER_FIX}. Then check again; a page is not done until it has been looked at.` });
      } else {
        looked = true;
        if (!ran.includes('browser')) ran.push('browser');
        // Keep the last check's pictures as `previous` before this one writes new ones.
        if (attempt === 1 && shots) keepPrevious(dir);
        // The checks drive a real browser; if they break off, say so as a result, not as a stack trace.
        const result = await browserChecks({ dist, outDir: path.join(dir, '.kern', 'shots'), shots, languages: otherLanguages(dir), moments, thorough }).catch((error) => ({
          issues: [{ rule: 'check/broke', severity: 'error', message: `The browser checks broke off before they finished: ${String(error.message ?? error).split('\n')[0].slice(0, 300)}`, fix: 'This is a fault in Kern\'s check, not necessarily in the page. Run kern check --no-browser to see lint and build results, and kern shot to look at the page. If one figure or block triggers it, try the page without it to find which, and report it: https://github.com/zeyrie/kern/issues' }],
          shots: [],
          loaded: undefined,
          heights: {},
          browser: null,
          moments: null,
        }));
        issues.push(...result.issues);
        saved = result.shots;
        loaded = result.loaded;
        heights = result.heights ?? null;
        browserVersion = result.browser ?? null;
        swept = result.moments ?? null;
      }
    }
    if (!served || !rebuiltSince(dir, served.started)) break;
    if (attempt === 3) throw new KernError(`${slug} was rebuilt by kern serve three times during the check, so it could not be checked as one page.`, 'Stop saving while the check runs, and run it again.');
  }
  if (built) {
    ran.push('budget');
    const b = budget(dist, loaded, budgetFor(dir));
    issues.push(...b.issues);
    sizes = b.sizes;
    limits = b.budget;
    raised = b.raised;
  }

  let baselineSaved;
  if (looked && shots) {
    const shotsDir = path.join(dir, '.kern', 'shots');
    const files = fs.existsSync(shotsDir) ? fs.readdirSync(shotsDir).filter((f) => f.endsWith('.jpg')).sort() : [];
    const kitFile = path.join(dir, '.kern', 'kit.stamp');
    const kitStamp = fs.existsSync(kitFile) ? fs.readFileSync(kitFile, 'utf8') : null;
    shotsManifest = {
      kern: version,
      kit: kitStamp,
      browser: browserVersion,
      platform: process.platform,
      arch: process.arch,
      at: new Date().toISOString(),
      heights: heights ?? {},
      shots: files.map((file) => ({ file, sha1: createHash('sha1').update(fs.readFileSync(path.join(shotsDir, file))).digest('hex') })),
    };
    fs.mkdirSync(path.join(dir, '.kern'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.kern', 'shots.json'), JSON.stringify(shotsManifest, null, 2));
  }
  if (baseline !== undefined) {
    if (shotsManifest && shotsManifest.shots.length) {
      baselineSaved = saveBaseline(dir, baseline, path.join(dir, '.kern', 'shots'), shotsManifest);
    } else {
      baselineSaved = null;
      issues.push({ rule: 'diff/baseline', severity: 'warning', message: `Nothing was saved as baseline "${baseline}": the page was not looked at in a browser.`, fix: 'Run the full check (with a browser, without --no-shots).' });
    }
  }

  locate(dir, issues);
  const errors = issues.filter((i) => i.severity === 'error').length;
  // A record of this check: when, how it went, and which rules fired.
  const rules = [...issues.reduce((m, i) => m.set(`${i.severity} ${i.rule}`, (m.get(`${i.severity} ${i.rule}`) ?? 0) + 1), new Map())].map(([key, count]) => ({ severity: key.split(' ')[0], rule: key.split(' ')[1], count }));
  fs.mkdirSync(path.join(dir, '.kern'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.kern', 'check.json'), JSON.stringify({ at: new Date().toISOString(), ok: errors === 0, errors, warnings: issues.length - errors, full: looked && !draft && built && moments, sizes, heights, rules }, null, 2));
  return { page: slug, ok: errors === 0, errors, warnings: issues.length - errors, looked, ran, issues, shots: saved, sizes, budget: limits, budgetSet: raised, custom: custom(dir), served: served?.url ?? null, moments: swept, ...(baseline !== undefined && { baseline: baselineSaved }) };
}

/** Move the last check's pictures and manifest to the `previous` baseline, if there are any. */
function keepPrevious(dir) {
  const shotsDir = path.join(dir, '.kern', 'shots');
  const manifestFile = path.join(dir, '.kern', 'shots.json');
  if (!fs.existsSync(shotsDir) || !fs.existsSync(manifestFile)) return;
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  } catch {
    return;
  }
  const target = baselineDir(dir, 'previous');
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  try {
    fs.renameSync(shotsDir, target);
  } catch (error) {
    if (error.code !== 'EXDEV') throw error;
    fs.cpSync(shotsDir, target, { recursive: true });
    fs.rmSync(shotsDir, { recursive: true, force: true });
  }
  fs.writeFileSync(path.join(target, 'baseline.json'), JSON.stringify({ ...manifest, label: 'previous' }, null, 2));
  fs.rmSync(manifestFile, { force: true });
}

/**
 * Compare a project's last check (or another baseline) with a baseline.
 * @param {string} [given] the project's folder; the one the command is run in when left out
 */
export async function diff(given, from, options = {}) {
  checkLabel(from);
  if (options.to !== undefined) checkLabel(options.to);
  return diffProject(projectDir(given), from, options);
}

/**
 * Check every page in the pages folder, one after another.
 * @returns {{ ok: boolean, pages: { page: string, ok: boolean, errors?: number, warnings?: number, looked?: boolean, baseline?: object | null, error?: string }[] }}
 */
export async function checkAll(options = {}) {
  const home = pagesHomeOrThrow();
  const pages = [];
  for (const name of pagesIn(home)) {
    try {
      const r = await check(path.join(home, name), options);
      pages.push({ page: name, ok: r.ok, errors: r.errors, warnings: r.warnings, looked: r.looked, ...(options.baseline !== undefined && { baseline: r.baseline }) });
    } catch (error) {
      if (!(error instanceof KernError)) throw error;
      pages.push({ page: name, ok: false, error: error.message });
    }
  }
  return { ok: pages.every((p) => p.ok), pages };
}

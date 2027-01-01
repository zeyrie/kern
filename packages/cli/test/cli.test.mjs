// The CLI's surface: arguments, exit codes, JSON, projects and the catalog. Fast; no build or browser.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { cleanup, folder, kern, kernIn, kernWith, project, root } from './helpers.mjs';

after(cleanup);

test('help: no arguments, --help and help all print usage and exit 0; --version prints the version', () => {
  for (const args of [[], ['--help'], ['help']]) {
    const r = kern(...args);
    assert.equal(r.code, 0);
    assert.match(r.out, /kern init \[dir\]/);
  }
  assert.equal(kern('--version').out.trim(), JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
});

test('the version being worked on has release notes', async () => {
  const { notes } = await import(path.join(root, 'scripts/notes.mjs'));
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(notes(version)?.length > 80, `CHANGELOG.md needs a section "## ${version}" saying what changed`);
  assert.equal(notes('0.0.0'), null);
});

test('the man page names every command the help does', () => {
  const man = fs.readFileSync(path.join(root, 'man/kern.1'), 'utf8');
  const commands = [...kern('--help').out.matchAll(/^  kern ([a-z]+)/gm)].map((m) => m[1]);
  assert.ok(commands.length >= 10);
  for (const c of new Set(commands)) assert.match(man, new RegExp(`^\\.(B|BR) ${c}\\b`, 'm'), `man page lacks "${c}"`);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.man, 'man/kern.1');
  assert.ok(pkg.files.includes('man'));
});

test('the guide for agents names only commands and formats that exist', () => {
  const guide = fs.readFileSync(path.join(root, 'AGENT-GUIDE.md'), 'utf8');
  const commands = new Set([...kern('--help').out.matchAll(/^  kern ([a-z]+)/gm)].map((m) => m[1]));
  for (const [, c] of guide.matchAll(/`kern ([a-z]+)/g)) assert.ok(commands.has(c), `the guide names "kern ${c}", which is not a command`);
  assert.match(guide, /--format <explainer\|report\|guide\|essay>/);
  assert.match(guide, /\.agents\/skills\/kern\/SKILL\.md/);
});

test('an unknown command exits 2 and shows usage', () => {
  const r = kern('frobnicate');
  assert.equal(r.code, 2);
  assert.match(r.out, /Unknown command "frobnicate"/);
});

test('init: a project is content, a mark, and what agents read; nothing is installed', () => {
  const dir = folder('cache-notes');
  const r = kernIn(dir, 'init', '--format', 'report', '--json');
  assert.equal(r.code, 0, r.err);
  const j = r.json();
  assert.equal(j.created, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, 'kern.json'), 'utf8')), { kern: 1, theme: 'relay', format: 'report' });
  assert.match(fs.readFileSync(path.join(dir, 'src/content.mdx'), 'utf8'), /^title: "Cache Notes"$/m, 'the title comes from the folder');
  const skill = fs.readFileSync(path.join(root, 'skill/SKILL.md'), 'utf8');
  for (const place of ['.agents/skills/kern/SKILL.md', '.claude/skills/kern/SKILL.md']) assert.equal(fs.readFileSync(path.join(dir, place), 'utf8'), skill, place);
  assert.match(fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'), /\.agents\/skills\/kern\/SKILL\.md/);
  assert.equal(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n');
  for (const line of ['dist/', '.kern/', 'node_modules']) assert.ok(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8').split('\n').includes(line), line);
  // Kern's packages are linked, and its kit and tokens copied in to be read.
  assert.ok(fs.lstatSync(path.join(dir, 'node_modules')).isSymbolicLink());
  assert.ok(!fs.existsSync(path.join(dir, 'package.json')));
  for (const f of ['.kern/kit/Page.astro', '.kern/kit/route.astro', '.kern/kit/astro.config.mjs', '.kern/kit/catalog.json', '.kern/tokens/relay.css']) assert.ok(fs.existsSync(path.join(dir, f)), f);
});

test('init: a folder is made when named; the user\'s own AGENTS.md and .gitignore are added to, not replaced', () => {
  const dir = folder('work');
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# Ours\n\nOur rules.\n');
  fs.writeFileSync(path.join(dir, '.gitignore'), 'secrets.txt');
  assert.equal(kernIn(dir, 'init').code, 0);
  const agents = fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8');
  assert.match(agents, /^# Ours\n\nOur rules\.\n\n# A Kern page/);
  assert.match(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), /^secrets\.txt\ndist\/\n/);

  const named = kernIn(path.dirname(dir), 'init', 'another', '--title', 'Named', '--json');
  assert.equal(named.code, 0, named.err);
  assert.match(fs.readFileSync(path.join(path.dirname(dir), 'another/src/content.mdx'), 'utf8'), /^title: "Named"$/m);
});

test('init again: refreshes an outdated skill and leaves the page alone', () => {
  const dir = project('again');
  const content = path.join(dir, 'src/content.mdx');
  fs.writeFileSync(content, fs.readFileSync(content, 'utf8') + '\nMine.\n');
  fs.writeFileSync(path.join(dir, '.claude/skills/kern/SKILL.md'), 'an older skill');
  const j = kernIn(dir, 'init', '--json').json();
  assert.equal(j.created, false);
  assert.deepEqual(j.wrote, ['.claude/skills/kern/SKILL.md']);
  assert.match(fs.readFileSync(content, 'utf8'), /Mine\.\n$/);
});

test('init refuses a bad format, a folder inside a project, and a folder that has a page, with a fix', () => {
  const dir = project('outer');
  fs.mkdirSync(path.join(dir, 'inner'));
  const loose = folder('loose');
  fs.mkdirSync(path.join(loose, 'src'));
  fs.writeFileSync(path.join(loose, 'src/content.mdx'), 'theirs');
  for (const [cwd, args, message, fix] of [
    [folder('f'), ['init', '--format', 'slides'], /No format "slides"/, /Formats: essay, explainer, guide, report/],
    [path.join(dir, 'inner'), ['init'], /is inside the Kern project/, /folder of its own/],
    [loose, ['init'], /content\.mdx already exists/, /empty folder/],
  ]) {
    const r = kernIn(cwd, ...args);
    assert.equal(r.code, 1, args.join(' '));
    assert.match(r.err, message);
    assert.match(r.err, fix);
  }
  assert.equal(fs.readFileSync(path.join(loose, 'src/content.mdx'), 'utf8'), 'theirs');
});

test('a pages folder: init by name makes pages in it, commands find them by name from any folder, paths stay literal', () => {
  const home = folder('home');
  const work = folder('work');
  const env = { KERN_CONFIG: path.join(folder('settings'), 'config.json') };
  const run = (cwd, ...args) => kernWith(env, cwd, ...args);

  assert.match(run(work, 'pages').out, /No pages folder is set/);
  const set = run(work, 'pages', home, '--json').json();
  assert.equal(set.set, true);
  assert.equal(JSON.parse(fs.readFileSync(env.KERN_CONFIG, 'utf8')).pages, fs.realpathSync(home), 'kept in the user\'s settings, not in a project');

  // A name goes to the pages folder; a path is taken as written.
  assert.equal(run(work, 'init', 'dns-notes', '--title', 'DNS notes').code, 0);
  assert.ok(fs.existsSync(path.join(home, 'dns-notes', 'kern.json')));
  assert.ok(!fs.existsSync(path.join(work, 'dns-notes')));
  assert.equal(run(work, 'init', './local').code, 0);
  assert.ok(fs.existsSync(path.join(work, 'local', 'kern.json')));
  assert.ok(!fs.existsSync(path.join(home, 'local')));

  // No name outside a project: stop, rather than start a page where nobody will look for it.
  const bare = run(work, 'init');
  assert.equal(bare.code, 1);
  assert.match(bare.err, /needs a name/);
  assert.match(bare.err, /kern init \./);
  assert.ok(!fs.existsSync(path.join(work, 'kern.json')));
  // Inside a project it still refreshes that project; "." still starts one here.
  assert.match(run(path.join(home, 'dns-notes'), 'init').out, /already a Kern project/);
  assert.equal(run(folder('here'), 'init', '.').code, 0);
  // The same name again is that page, not a second one.
  assert.match(run(work, 'init', 'dns-notes').out, /already a Kern project/);

  // Commands find a page by name from a folder that has nothing to do with it.
  const away = folder('away');
  assert.equal(run(away, 'custom', 'dns-notes', '--json').code, 0);
  assert.equal(run(away, 'doctor', 'dns-notes', '--json').json().checks.find((c) => c.name === 'Project').state, 'ready');
  // A folder of that name here wins over the pages folder.
  fs.mkdirSync(path.join(home, 'local'));
  assert.equal(run(work, 'doctor', 'local', '--json').json().checks.find((c) => c.name === 'Project').state, 'ready');
  fs.rmdirSync(path.join(home, 'local'));
  const wrong = run(away, 'check', 'nope');
  assert.equal(wrong.code, 1);
  assert.match(wrong.err, /pages folder/);
  assert.match(wrong.err, /dns-notes/, 'the error lists the pages there are');
  const none = run(away, 'check');
  assert.equal(none.code, 1);
  assert.match(none.err, /dns-notes/);

  const list = run(away, 'pages', '--json').json();
  assert.deepEqual(list.pages, [{ name: 'dns-notes', title: 'DNS notes', format: 'explainer' }]);
  assert.match(run(away, 'doctor').out, /Pages folder: .*1 page/);
  // A project is not a pages folder.
  assert.equal(run(away, 'pages', path.join(home, 'dns-notes')).code, 1);

  // Every page at once: the components two pages share come first, each saying where else it is.
  for (const page of ['dns-notes', 'second']) {
    if (page === 'second') assert.equal(run(away, 'init', 'second').code, 0);
    fs.mkdirSync(path.join(home, page, 'src', 'components'), { recursive: true });
    fs.writeFileSync(path.join(home, page, 'src', 'components', 'Shared.astro'), '---\n// A thing both pages drew.\n---\n<p>shared</p>\n');
  }
  fs.writeFileSync(path.join(home, 'second', 'src', 'components', 'Alone.astro'), '<p>alone</p>\n');
  const every = run(away, 'custom', '--all', '--json').json();
  assert.deepEqual(every.map((c) => `${c.page}/${c.name}`).sort(), ['dns-notes/Shared', 'second/Alone', 'second/Shared']);
  assert.deepEqual(every.find((c) => c.page === 'second' && c.name === 'Shared').alsoIn, ['dns-notes']);
  assert.deepEqual(every.find((c) => c.name === 'Alone').alsoIn, []);
  const text = run(away, 'custom', '--all').out;
  assert.match(text, /In more than one page[^\n]*Shared ×2/);
  assert.ok(text.indexOf('  Shared') < text.indexOf('  Alone'), 'shared components are listed first');
  assert.deepEqual(run(away, 'custom', 'second', '--json').json().map((c) => c.name).sort(), ['Alone', 'Shared'], 'one page is still one page');

  // The gallery: every page, linked when it is built, with its cover when it has been checked.
  const cache = folder('cache');
  fs.mkdirSync(path.join(home, 'dns-notes', 'dist'), { recursive: true });
  fs.writeFileSync(path.join(home, 'dns-notes', 'dist', 'index.html'), '<p>built</p>');
  fs.mkdirSync(path.join(home, 'dns-notes', '.kern', 'shots'), { recursive: true });
  fs.writeFileSync(path.join(home, 'dns-notes', '.kern', 'shots', 'desktop-light-01.jpg'), '');
  const g = kernWith({ ...env, KERN_CACHE: cache }, away, 'gallery', '--json').json();
  assert.equal(g.file, path.join(cache, 'gallery', 'index.html'), 'written to the cache folder, not into the pages');
  assert.deepEqual(g.pages.map((p) => [p.name, p.built, p.cover]), [['dns-notes', true, true], ['second', false, false]]);
  const html = fs.readFileSync(g.file, 'utf8');
  assert.match(html, /href="file:[^"]*dns-notes\/dist\/index\.html"/);
  assert.match(html, /desktop-light-01\.jpg/);
  assert.match(html, /DNS notes/);
  assert.match(html, /kern check second/, 'a page that is not built says how to build it');

  // KERN_PAGES wins for one command; --unset goes back to pages made where init runs.
  assert.equal(kernWith({ ...env, KERN_PAGES: work }, away, 'pages', '--json').json().pages[0].name, 'local');
  assert.equal(run(away, 'pages', '--unset').code, 0);
  assert.equal(run(away, 'pages', '--json').json().home, null);
  assert.equal(run(folder('plain'), 'init').code, 0, 'without a pages folder, init starts a page where it is run');
  for (const args of [['gallery'], ['custom', '--all']]) {
    const r = run(away, ...args);
    assert.equal(r.code, 1);
    assert.match(r.err, /kern pages <folder>/);
  }
});

test('commands find the project from a folder inside it, take one as an argument, and say what to do outside one', () => {
  const dir = project('finder');
  assert.equal(kernIn(path.join(dir, 'src'), 'custom', '--json').code, 0);
  assert.equal(kern('custom', dir, '--json').code, 0);
  const outside = kernIn(folder('empty'), 'check');
  assert.equal(outside.code, 1);
  assert.match(outside.err, /not a Kern project/);
  assert.match(outside.err, /kern init/);
  const missing = kern('check', 'no-such-folder', '--json');
  assert.equal(missing.code, 1);
  const j = missing.json();
  assert.equal(j.ok, false);
  assert.match(j.error, /no folder "no-such-folder"/);
  assert.ok(j.fix);
});

test('migrate: a page from the workshop becomes a project; its content is untouched and a changed route is kept', () => {
  const old = (name, route) => {
    const dir = folder(name);
    fs.mkdirSync(path.join(dir, 'src/pages'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'node_modules/x'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), '{}');
    fs.writeFileSync(path.join(dir, 'astro.config.mjs'), 'export default {};');
    fs.writeFileSync(path.join(dir, 'src/content.mdx'), '---\ntitle: "Old"\nkicker: Guide\n---\n\nKept.\n');
    fs.writeFileSync(path.join(dir, 'src/pages/[...lang].astro'), route);
    return dir;
  };
  // The starter's route as the workshop wrote it, for another theme.
  const starter = fs.readFileSync(path.join(root, 'packages/kit/src/route.astro'), 'utf8').replaceAll('relay.css', 'manuscript.css').replaceAll("'/src/content*.mdx'", "'../content*.mdx'").replace("'Built with Kern'", "'Built with Kern · Manuscript theme'");
  const plain = old('plain', starter);
  assert.match(kernIn(plain, 'check').err, /kern migrate/, 'other commands point at migrate');
  const j = kernIn(plain, 'migrate', '--json').json();
  assert.deepEqual(j.removed, ['package.json', 'astro.config.mjs', 'node_modules', 'src/pages']);
  assert.equal(j.was, 'manuscript');
  assert.match(j.notes.join(' '), /Manuscript theme.*Relay now/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(plain, 'kern.json'), 'utf8')), { kern: 1, theme: 'relay', format: 'guide' });
  assert.match(fs.readFileSync(path.join(plain, 'src/content.mdx'), 'utf8'), /Kept\.\n$/);
  assert.ok(fs.lstatSync(path.join(plain, 'node_modules')).isSymbolicLink());
  assert.equal(kernIn(plain, 'migrate').code, 1, 'a project is not migrated twice');

  const own = old('own', starter.replace('<Content />', '<aside>Ours</aside>\n  <Content />'));
  const k = kernIn(own, 'migrate', '--json').json();
  assert.ok(!k.removed.includes('src/pages'));
  assert.match(k.notes.join(' '), /kept as this page's own route/);
  assert.match(fs.readFileSync(path.join(own, 'src/pages/[...lang].astro'), 'utf8'), /@kern\/tokens\/relay\.css[\s\S]*<aside>Ours<\/aside>/);
});

test('doctor: says what works and what unblocks the rest, and is not an error when only extras are blocked', () => {
  const dir = project('sick');
  fs.writeFileSync(path.join(dir, '.agents/skills/kern/SKILL.md'), 'old');
  const none = { KERN_BROWSERS: path.join(dir, 'no-browsers'), KERN_BROWSER: path.join(dir, 'no-browser') };
  const saved = { ...process.env };
  Object.assign(process.env, none);
  try {
    const r = kernIn(dir, 'doctor', '--json');
    assert.equal(r.code, 0, 'building still works');
    const by = Object.fromEntries(r.json().checks.map((c) => [c.name, c]));
    assert.equal(by['Building pages'].state, 'ready');
    assert.equal(by['Project'].state, 'ready');
    const looking = Object.values(by).find((c) => c.name.startsWith('Looking at pages'));
    assert.equal(looking.state, 'blocked');
    assert.match(looking.fix, /Chrome.*kern setup/);
    assert.equal(by['Skill for agents'].state, 'blocked');
    assert.match(by['Skill for agents'].detail, /\.agents\/skills\/kern: outdated/);
    assert.match(by['Skill for agents'].fix, /kern init/);
    assert.match(kernIn(dir, 'doctor').out, /BLOCKED  Skill for agents[\s\S]*2 thing\(s\) blocked; the rest works/);
    assert.equal(Object.fromEntries(kernIn(folder('nowhere'), 'doctor', '--json').json().checks.map((c) => [c.name, c]))['Project'].state, 'note');
  } finally {
    for (const key of Object.keys(none)) saved[key] === undefined ? delete process.env[key] : (process.env[key] = saved[key]);
  }
});

test('custom lists the components a page has added, with what a reviewer needs to know', () => {
  const dir = project('custom');
  fs.mkdirSync(path.join(dir, 'src/components'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src/content.mdx'), "import Orbit from './components/Orbit.tsx';\n\n<Orbit client:visible />\n\n<Orbit client:visible />\n");
  fs.writeFileSync(path.join(dir, 'src/components/Orbit.tsx'), "// Two bodies circling: shows why the period grows with distance.\n// The kit has no free-form animation.\nimport './orbit.css';\nimport './orbit-more.css';\nexport default function Orbit() {\n  return <div className=\"orbit\" />;\n}\n");
  fs.writeFileSync(path.join(dir, 'src/components/orbit.css'), '.orbit {\n  color: #ff0000;\n  animation: spin 2s linear infinite;\n}\n');
  // A second stylesheet: its literals count too.
  fs.writeFileSync(path.join(dir, 'src/components/orbit-more.css'), '.orbit {\n  background: #00ff00;\n}\n');
  const list = kernIn(dir, 'custom', '--json').json();
  assert.equal(list.length, 1);
  const [c] = list;
  assert.equal(c.name, 'Orbit');
  assert.equal(c.file, 'src/components/Orbit.tsx');
  assert.equal(c.kind, 'interactive');
  assert.equal(c.uses, 2);
  assert.match(c.about, /^Two bodies circling.*free-form animation\.$/);
  assert.equal(c.animated, true);
  assert.equal(c.reducedMotion, false);
  assert.equal(c.literals, 2);
  assert.match(kernIn(dir, 'custom').out, /NO reduced-motion state/);
});

test('the package ships what an install needs, and nothing of the workshop', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.bin.kern, 'packages/cli/src/cli.mjs');
  for (const f of ['packages/cli/src', 'packages/kit/src', 'packages/kit/catalog.json', 'tokens/dist', 'starter', 'skill']) assert.ok(pkg.files.includes(f), f);
  for (const [name, range] of Object.entries(pkg.dependencies)) assert.match(range, /^\d+\.\d+\.\d+$/, `${name} is pinned`);
  const skill = fs.readFileSync(path.join(root, 'skill/SKILL.md'), 'utf8');
  for (const gone of ['~/Production', 'pages/<page>', 'kern new', './kern', 'manuscript', 'pnpm']) assert.ok(!skill.includes(gone), `the skill still says "${gone}"`);
});

test('catalog covers every component in the kit, and every import it names exists', () => {
  const { blocks } = kern('catalog', '--json').json();
  const names = blocks.map((b) => b.name);
  const files = fs.readdirSync(path.join(root, 'packages/kit/src')).filter((f) => f.endsWith('.astro')).map((f) => f.slice(0, -6)).filter((f) => !['Bar', 'route'].includes(f)); // Page places the bar and Kern the route; a page writes neither
  for (const f of [...files, 'Scene', 'Trace']) {
    assert.ok(names.includes(f) || blocks.some((b) => b.import.includes(`/${f}.`)), `${f} is missing from catalog.json`);
  }
  for (const b of blocks) {
    for (const [, spec] of b.import.matchAll(/from '@kern\/kit\/([^']+)'/g)) {
      assert.ok(fs.existsSync(path.join(root, 'packages/kit/src', spec)), `${b.name} imports ${spec}, which does not exist`);
    }
    assert.ok(b.use && b.example, `${b.name} needs "use" and "example"`);
  }
});

test('catalog documents every prop Trace, Scene and Preview take for their effects', () => {
  const props = (name) => Object.entries(kern('catalog', name, '--json').json().props).map(([k, v]) => `${k} ${v}`).join(' ');
  for (const word of ['think', 'args', 'badge', 'resultTag', 'adds', 'call', 'repeat', 'mark', 'empty', 'note', 'meter', 'versus', 'prompt', 'count', 'seconds']) assert.match(props('Trace'), new RegExp(`\\b${word}\\b`), `Trace: ${word}`);
  for (const word of ['wide', 'code', 'focus', 'held', 'dim', 'note']) assert.match(props('Scene'), new RegExp(`\\b${word}\\b`), `Scene: ${word}`);
  for (const word of ['href', 'title', 'site', 'note', 'image', 'kind']) assert.ok(word in kern('catalog', 'Preview', '--json').json().props, `Preview: ${word}`);
});

test('catalog <block> is case-insensitive; an unknown block exits 1 and lists the blocks', () => {
  assert.equal(kern('catalog', 'scene', '--json').json().name, 'Scene');
  const r = kern('catalog', 'Carousel');
  assert.equal(r.code, 1);
  assert.match(r.err, /Blocks: .*Scene/);
});

test('slim: the characters a page can show include escapes, both cases and all of ASCII', async () => {
  const { characters } = await import('../src/slim.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kern-slim-'));
  fs.writeFileSync(path.join(dir, 'a.html'), '<p>né &#x2014; &#8594;</p>');
  fs.writeFileSync(path.join(dir, 'a.css'), '.x::after{content:"\\2026"}');
  fs.writeFileSync(path.join(dir, 'a.js'), 'const s = "\\u00d7";');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'ж');
  const text = characters(fs.readdirSync(dir).map((f) => path.join(dir, f)));
  for (const ch of ['é', 'É', '—', '→', '…', '×', '~', 'Z', ' ']) assert.ok(text.includes(ch), ch);
  assert.ok(!text.includes('ж'), 'only HTML, scripts and styles are read');
  fs.rmSync(dir, { recursive: true });
});

test('shot: outside a project it is an error with a fix', () => {
  const r = kernIn(folder('nothing'), 'shot');
  assert.equal(r.code, 1);
  assert.match(r.err, /kern init/);
});

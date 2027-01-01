// End to end: start projects in folders outside the repository, build them, look at them in a
// browser. Slow (about 20 s a project) and needs a browser (`kern doctor` says whether there is one).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { cleanup, example, folder, kernIn, kernWith, project, root } from './helpers.mjs';
import { writeFigures } from './fixtures/figures.mjs';
import { launch } from '../src/chromium.mjs';
import { serveDir } from '../src/serve.mjs';
import { SEEK_INIT, capturing, figurePng, settleFigure, waitForClock } from '../src/moments.mjs';

const content = (dir) => path.join(dir, 'src/content.mdx');
const rulesOf = (r) => [...new Set(r.issues.map((i) => i.rule))].sort();
after(cleanup);

test('the example page passes the full check, kit included', () => {
  const r = kernIn(example, 'check', '--kit', '--json');
  const j = r.json();
  assert.deepEqual(j.issues, []);
  assert.equal(r.code, 0);
  assert.deepEqual(j.ran, ['tokens', 'lint', 'build', 'browser', 'budget']);
  // 4 steps at 2 widths, and whole-page shots for 4 variants.
  assert.equal(j.shots.filter((s) => s.includes('/scene-1-step-')).length, 8);
  // And a picture at each moment of the Scene's clock, beside the step pictures: a packet half-way along step 2's link.
  assert.ok(j.shots.some((s) => /scene-1-at-step-2-send-desktop\.jpg$/.test(s)), j.shots.join(' '));
  assert.ok(j.shots.some((s) => /scene-1-at-step-2-send-mobile\.jpg$/.test(s)));
  assert.equal(j.moments.figures.length, 1);
  assert.equal(j.moments.figures[0].kind, 'Scene');
  assert.ok(j.moments.visited > 8, JSON.stringify(j.moments));
  for (const v of ['desktop-light', 'desktop-dark', 'mobile-light', 'mobile-dark']) assert.ok(j.shots.some((s) => s.includes(`/${v}-01.jpg`)), v);
  for (const s of j.shots) assert.ok(fs.statSync(path.join(example, s)).size > 2000, s);
  assert.equal(j.looked, true);
});

for (const format of ['essay', 'explainer', 'report', 'guide']) {
  test(`starter: ${format} builds clean in a folder of its own, and is not done until its starter text is replaced`, () => {
    const dir = project(`starter-${format}`, '--format', format, '--title', 'A title: with “quotes” & a colon');
    const draft = kernIn(dir, 'check', '--draft', '--json');
    assert.deepEqual(draft.json().issues, []);
    assert.equal(draft.code, 0);
    const html = fs.readFileSync(path.join(dir, 'dist/index.html'), 'utf8');
    assert.match(html, /<h1[^>]*>A title: with “quotes” &amp; a colon<\/h1>/);
    assert.equal(html.includes('astro-island'), format === 'explainer', 'only pages with a Scene ship an island');
    assert.ok(!fs.existsSync(path.join(dir, 'package.json')), 'nothing was installed in the project');

    const strict = kernIn(dir, 'check', '--no-browser', '--json');
    assert.equal(strict.code, 1);
    assert.deepEqual(rulesOf(strict.json()), ['content/placeholder']);
  });
}

test('no browser: the page is built and weighed, the check says nobody looked, and it is not an error', () => {
  const dir = project('unseen', '--format', 'essay');
  const none = { KERN_BROWSERS: path.join(dir, 'no-browsers'), KERN_BROWSER: path.join(dir, 'no-browser') };
  const saved = { ...process.env };
  Object.assign(process.env, none);
  try {
    const r = kernIn(dir, 'check', '--draft', '--json');
    assert.equal(r.code, 0);
    const j = r.json();
    assert.equal(j.looked, false);
    assert.deepEqual(rulesOf(j), ['browser/none']);
    assert.equal(j.issues[0].severity, 'warning');
    assert.match(j.issues[0].fix, /Chrome.*kern setup/);
    assert.deepEqual(j.ran, ['tokens', 'lint', 'build', 'budget']);
    assert.match(kernIn(dir, 'check', '--draft').out, /NOT A FULL CHECK/);
    const shot = kernIn(dir, 'shot', '--no-build');
    assert.equal(shot.code, 1);
    assert.match(shot.err, /no browser/);
  } finally {
    for (const key of Object.keys(none)) saved[key] === undefined ? delete process.env[key] : (process.env[key] = saved[key]);
  }
});

test('size limits are set by the project: a detailed page raises them in kern.json', () => {
  const dir = project('heavy', '--format', 'essay');
  const mark = path.join(dir, 'kern.json');
  const set = (budget) => fs.writeFileSync(mark, JSON.stringify({ kern: 1, theme: 'relay', format: 'essay', ...(budget && { budget }) }));
  // A limit under what the page weighs: the check fails, names where the limit came from and how to raise it.
  set({ html: 1 });
  const tight = kernIn(dir, 'check', '--draft', '--no-browser', '--json');
  assert.equal(tight.code, 1);
  const issue = tight.json().issues.find((i) => i.rule === 'budget/html');
  assert.match(issue.message, /the budget is 1 KB \(set in kern\.json\)/);
  assert.match(issue.fix, /raise the limit in kern\.json: "budget": \{ "html": <KB> \}/);
  // Raised past it: the same page passes, and the result says which limit was used.
  set({ html: 500 });
  const loose = kernIn(dir, 'check', '--draft', '--no-browser', '--json');
  assert.equal(loose.code, 0);
  assert.equal(loose.json().budget.html, 500000);
  assert.equal(loose.json().budget.js, 200000, 'the others keep Kern\'s');
  // A limit Kern does not know is an error with a fix, not silently ignored.
  set({ fonts: 10 });
  const wrong = kernIn(dir, 'check', '--draft', '--no-browser');
  assert.equal(wrong.code, 1);
  assert.match(wrong.err, /"fonts": 10 is not a limit Kern knows/);
  assert.match(wrong.err, /js, css, html, firstView, page/);
});

test('a project with its own route keeps it: Kern adds none', () => {
  const dir = project('own-route', '--format', 'essay');
  fs.mkdirSync(path.join(dir, 'src/pages'));
  fs.writeFileSync(path.join(dir, 'src/pages/[...lang].astro'), fs.readFileSync(path.join(root, 'packages/kit/src/route.astro'), 'utf8').replace('<Content />', '<p id="ours">Our shell.</p>\n  <Content />'));
  assert.equal(kernIn(dir, 'build').code, 0);
  assert.match(fs.readFileSync(path.join(dir, 'dist/index.html'), 'utf8'), /<p id="ours">Our shell\.<\/p>/);
});

test('a broken page: every kind of problem is reported, with a place and a fix', () => {
  const dir = project('broken', '--format', 'essay');
  fs.appendFileSync(
    content(dir),
    [
      '',
      '<p style="color: #ff0000; font-size: 9px; font-family: Arial">Off-token text.</p>',
      '',
      '<div style="width: 1800px">Too wide.</div>',
      '',
      '[A dead link](#nowhere) and an image: <img src="/missing.png" />',
      '',
      '# A second title',
      '',
    ].join('\n'),
  );
  const r = kernIn(dir, 'check', '--draft', '--json');
  assert.equal(r.code, 1);
  const j = r.json();
  const rules = rulesOf(j);
  for (const rule of ['tokens/color', 'tokens/type', 'tokens/font', 'layout/overflow', 'content/anchor', 'content/title', 'content/image-alt', 'runtime/request', 'a11y/color-contrast', 'type/small']) {
    assert.ok(rules.includes(rule), `expected ${rule}; got ${rules.join(', ')}`);
  }
  assert.ok(!rules.includes('runtime/console'), 'a failed request is reported once');
  for (const i of j.issues) assert.ok(i.fix, `${i.rule} has no fix`);
  const colour = j.issues.find((i) => i.rule === 'tokens/color');
  assert.equal(colour.file, 'src/content.mdx');
  assert.equal(colour.severity, 'warning', 'a page may style itself: literals are advice there');
  assert.ok(colour.line > 10);
  assert.match(j.issues.find((i) => i.rule === 'layout/overflow').where, /Too wide/);
});

test('a page that does not compile: one build error, and the browser is not run', () => {
  const dir = project('nobuild', '--format', 'essay');
  fs.appendFileSync(content(dir), '\n<Callout>never closed\n');
  const r = kernIn(dir, 'check', '--draft', '--json');
  assert.equal(r.code, 1);
  const j = r.json();
  assert.deepEqual(rulesOf(j), ['build']);
  assert.deepEqual(j.ran, ['tokens', 'lint', 'build']);
});

test('sidenotes that collide in the margin, and a Scene that is not hydrated', () => {
  const dir = project('layout', '--format', 'explainer');
  const file = content(dir);
  const long = 'This note runs long enough to take several lines in the margin so that the next one cannot fit below it. '.repeat(2);
  let text = fs.readFileSync(file, 'utf8').replace('<Scene client:visible', '<Scene');
  // A wide figure of the kit's starts below the notes hanging in the margin. Something a page makes
  // wide by hand does not, and runs under them.
  text = text.replace('Say what the thing is', `One.<Sidenote n={1}>${long}</Sidenote> Two.<Sidenote n={2}>${long}</Sidenote>\n\n<Figure wide caption="A wide figure right under the notes."><p>Kitwide.</p></Figure>\n\nThree.<Sidenote n={3}>${long}</Sidenote> Four.<Sidenote n={4}>${long}</Sidenote>\n\n<p style="width: calc(100% + 18rem)">Handwide, under the notes.</p>\n\nSay what the thing is`);
  fs.writeFileSync(file, text);
  const j = kernIn(dir, 'check', '--draft', '--json').json();
  const rules = rulesOf(j);
  assert.ok(rules.includes('layout/overlap'), rules.join(', '));
  const over = j.issues.filter((i) => i.rule === 'layout/overlap').map((i) => i.where).join(' ');
  assert.match(over, /Handwide/);
  assert.doesNotMatch(over, /Kitwide|A wide figure right under/, 'the kit\'s wide figure clears the notes');
  assert.ok(rules.includes('scene/steps'), rules.join(', '));
});

test('content that does not fit: a long stat, a wide table, long code, long Scene text', () => {
  const dir = project('fit', '--format', 'explainer');
  const file = content(dir);
  let text = fs.readFileSync(file, 'utf8');
  text = text.replace("value: '0%'", "value: '618 KB, of 700'").replace('const answer = await ask(question)', `const answer = await ask(${'question, '.repeat(14)}last)`);
  text += '\n| Step | Work done in this step | State | Commit | Owner | Notes on it |\n| --- | --- | --- | --- | --- | --- |\n| 1 | Kit v0 and the real page | Done and shipped | 47621d1 | Somebody | Nothing to add here |\n';
  fs.writeFileSync(file, text);
  const scenes = path.join(dir, 'src/scenes.ts');
  fs.writeFileSync(scenes, fs.readFileSync(scenes, 'utf8').replace("lines: ['GET /thing']", "lines: ['GET /a/very/long/path/that/cannot/fit/in/a/panel']").replace("packet: '200'", "packet: 'a very long packet name'"));
  const j = kernIn(dir, 'check', '--draft', '--json').json();
  const rules = rulesOf(j);
  for (const rule of ['layout/spill', 'layout/table-wrap', 'layout/code-clipped', 'scene/fit']) assert.ok(rules.includes(rule), `expected ${rule}; got ${rules.join(', ')}`);
  const fit = j.issues.filter((i) => i.rule === 'scene/fit').map((i) => i.message).join(' ');
  assert.match(fit, /wider than its panel/);
  assert.match(fit, /packet/);
  assert.match(j.issues.find((i) => i.rule === 'layout/spill').where, /618 KB, of 700/);
  // Browser issues are traced back to the line in the page's source.
  const spill = j.issues.find((i) => i.rule === 'layout/spill');
  assert.equal(spill.file, 'src/content.mdx');
  assert.match(fs.readFileSync(file, 'utf8').split('\n')[spill.line - 1], /618 KB, of 700/);
  assert.equal(j.budget.js, 200000);
});

test('the page that shows every effect still passes', () => {
  const r = kernIn(path.join(root, 'pages/trace-effects'), 'check', '--no-shots', '--json');
  assert.deepEqual(r.json().issues, []);
});

test('fenced code takes the theme colours, and the preview starts and stops in the background', async () => {
  const dir = project('fence', '--format', 'essay');
  fs.appendFileSync(content(dir), '\n```sh\nkern check\n```\n');
  assert.equal(kernIn(dir, 'build').code, 0);
  const html = fs.readFileSync(path.join(dir, 'dist/index.html'), 'utf8');
  assert.match(html, /<pre class="astro-code css-variables"/);
  assert.doesNotMatch(html, /github-dark/);

  const started = kernIn(dir, 'dev', '--json');
  assert.equal(started.code, 0, started.err || started.out);
  const { url } = started.json();
  try {
    const page = await fetch(url);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<h1/);
  } finally {
    assert.equal(kernIn(dir, 'dev', '--stop', '--json').json().stopped, true);
  }
  await assert.rejects(fetch(url));
});

test('serve: builds and serves the built folder until stopped', async () => {
  const child = spawn('node', [path.join(root, 'kern'), 'serve', '--port', '4470'], { cwd: example });
  try {
    const line = await new Promise((resolve, reject) => {
      child.stdout.on('data', (d) => /http:\/\/localhost:\d+\//.test(String(d)) && resolve(String(d)));
      child.on('exit', (code) => reject(new Error(`serve exited with ${code}`)));
    });
    const url = line.match(/http:\/\/localhost:\d+\//)[0];
    const page = await fetch(url);
    assert.equal(page.status, 200);
    const html = await page.text();
    const css = html.match(/href="(\.\/_astro\/[^"]+\.css)"/)[1];
    assert.equal((await fetch(new URL(css, url))).status, 200);
    assert.equal((await fetch(new URL('nope.html', url))).status, 404);
  } finally {
    child.kill();
  }
});

test('serve and check at once: check uses the page serve built, waits for a rebuild, and builds itself once serve stops', async () => {
  const dir = project('beside', '--format', 'essay', '--title', 'Beside');
  const mark = path.join(dir, '.kern', 'serve.json');
  const index = path.join(dir, 'dist', 'index.html');
  const child = spawn('node', [path.join(root, 'kern'), 'serve', '--port', '4490'], { cwd: dir });
  try {
    await new Promise((resolve, reject) => {
      child.stdout.on('data', (d) => /http:\/\/localhost:\d+\//.test(String(d)) && resolve());
      child.on('exit', (code) => reject(new Error(`serve exited with ${code}`)));
    });
    const said = JSON.parse(fs.readFileSync(mark, 'utf8'));
    assert.equal(said.pid, child.pid);
    assert.equal(said.building, false);

    // build: nothing is written; dist is the file serve wrote.
    const was = fs.statSync(index).mtimeMs;
    const b = kernIn(dir, 'build', '--json').json();
    assert.match(b.served.url, /localhost:4490/);
    assert.equal(fs.statSync(index).mtimeMs, was, 'build did not build beside serve');

    // check: the same, and it says so; it is still a full check.
    const c = kernIn(dir, 'check', '--draft', '--json').json();
    assert.match(c.served, /localhost:4490/);
    assert.equal(c.looked, true);
    assert.equal(c.errors, 0, JSON.stringify(c.issues.filter((i) => i.severity === 'error')));
    assert.equal(fs.statSync(index).mtimeMs, was, 'check did not build beside serve');
    assert.match(kernIn(dir, 'check', '--draft', '--no-browser').out, /kern serve is running for this page/);

    // A save just before the check: it waits for serve's rebuild and sees the new page, not the old one.
    const file = content(dir);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^title: .*$/m, 'title: "Changed beside serve"'));
    const after = kernIn(dir, 'check', '--draft', '--no-browser', '--json').json();
    assert.ok(after.served);
    assert.match(fs.readFileSync(index, 'utf8'), /Changed beside serve/, 'the check waited for the rebuild');
    assert.ok(fs.statSync(index).mtimeMs > was);

    // A page that does not build: check reports serve's error as its own build error.
    fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8')}\n\n<Nope>\n`);
    const broken = kernIn(dir, 'check', '--draft', '--no-browser', '--json').json();
    assert.equal(broken.ok, false);
    assert.ok(broken.issues.some((i) => i.rule === 'build'), JSON.stringify(broken.issues.map((i) => i.rule)));
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('\n\n<Nope>\n', ''));
    assert.equal(kernIn(dir, 'check', '--draft', '--no-browser', '--json').json().ok, true, 'and passes again once it is fixed');
  } finally {
    child.kill();
    await new Promise((resolve) => child.on('exit', resolve));
  }
  // Stopped: the note is gone, and the commands build for themselves again.
  assert.ok(!fs.existsSync(mark), 'serve took its note back when it stopped');
  const alone = kernIn(dir, 'build', '--json').json();
  assert.equal(alone.served, undefined);
  assert.ok(alone.saved);
  // A note left by a serve that was killed outright names a dead process, and is ignored.
  fs.writeFileSync(mark, JSON.stringify({ pid: child.pid, watching: true, building: true, started: Date.now(), root }));
  assert.ok(kernIn(dir, 'build', '--json').json().saved);
});

test('Sequence: one variant is checked like several, and a name too long for the phone names the figure', () => {
  const dir = project('sequence', '--format', 'essay');
  const seq = (actor) => `import type { SequenceProps } from '@kern/kit/sequence/Sequence.tsx';
export const walk: SequenceProps = {
  title: 'Fig. 1 — A test',
  file: 'walk.txt',
  actors: [{ id: 'r', label: '${actor}' }, { id: 'root', label: 'root' }, { id: 'tld', label: '.com' }, { id: 'ns', label: 'ns1' }],
  variants: [
    {
      label: 'Cold',
      status: 'Three hops',
      source: [{ text: 'R → root: where?', sends: 0 }, { text: 'root → R: ask .com', sends: 1 }],
      messages: [{ from: 'r', to: 'root', label: 'where?' }, { from: 'root', to: 'r', label: 'ask .com' }],
      checks: [{ text: 'answered?', verdict: 'Yes', tone: 'positive' }],
      summary: 'done',
    },
  ],
};
`;
  fs.writeFileSync(path.join(dir, 'src/scenes.ts'), seq('R'));
  fs.appendFileSync(content(dir), "\nimport Figure from '@kern/kit/Figure.astro';\nimport Sequence from '@kern/kit/sequence/Sequence.tsx';\nimport { walk } from './scenes.ts';\n\n<Figure wide caption=\"A walk.\"><Sequence client:visible {...walk} /></Figure>\n");
  // One variant has no visible tab to press; the check used to break off here.
  const ok = kernIn(dir, 'check', '--draft', '--no-shots', '--json');
  assert.deepEqual(ok.json().issues, []);
  assert.equal(ok.code, 0);

  fs.writeFileSync(path.join(dir, 'src/scenes.ts'), seq('the recursive resolver'));
  const long = kernIn(dir, 'check', '--draft', '--no-shots', '--json').json();
  const messages = long.issues.map((i) => `${i.message} ${i.fix}`).join(' ');
  assert.ok(long.issues.length > 0);
  assert.ok(!long.issues.some((i) => i.rule === 'check/broke'), messages);
  assert.match(messages, /Sequence/, 'the figure is called what the author called it');
  assert.match(messages, /actor name holds about 8 characters|four actors leave each about 8 characters/);
});

test('Trace: every step can be reached, and a line that is too long is reported', () => {
  const dir = project('trace', '--format', 'essay');
  const src = path.join(dir, 'src');
  const trace = (line) => `import type { TraceProps } from '@kern/kit/trace/Trace.tsx';
export const session: TraceProps = {
  title: 'Fig. 1 — A test',
  main: { title: 'Terminal', steps: [
    { label: 'You', lines: ['Do the thing.'] },
    { label: 'Run', kind: 'run', lines: [{ text: '${line}', to: 'file' }], result: 'done', tone: 'positive' },
  ] },
  side: { title: 'Touched', items: [{ id: 'file', name: 'out.txt' }] },
};
`;
  fs.writeFileSync(path.join(src, 'scenes.ts'), trace('./run --now'));
  fs.appendFileSync(content(dir), "\nimport Figure from '@kern/kit/Figure.astro';\nimport Trace from '@kern/kit/trace/Trace.tsx';\nimport { session } from './scenes.ts';\n\n<Figure wide caption=\"A trace.\"><Trace client:visible={{ rootMargin: '800px' }} {...session} /></Figure>\n");
  const ok = kernIn(dir, 'check', '--draft', '--json').json();
  assert.deepEqual(ok.issues, []);
  // 2 steps at 2 widths.
  assert.equal(ok.shots.filter((s) => s.includes('/scene-1-step-')).length, 4);
  const html = fs.readFileSync(path.join(dir, 'dist/index.html'), 'utf8');
  assert.match(html, /out\.txt/, 'the still, before any script runs, is the finished trace');

  fs.writeFileSync(path.join(src, 'scenes.ts'), trace(`./run ${'--a-very-long-flag '.repeat(6)}`));
  const long = kernIn(dir, 'check', '--draft', '--no-shots', '--json').json();
  assert.ok(long.issues.some((i) => i.rule === 'scene/fit' && /wider than its panel/.test(i.message)), JSON.stringify(long.issues.map((i) => i.rule)));
});

test('serve: a saved change rebuilds the page and tells the browser to reload', async () => {
  const dir = project('watch', '--format', 'essay');
  const child = spawn('node', [path.join(root, 'kern'), 'serve', '--port', '4480'], { cwd: dir });
  try {
    const line = await new Promise((resolve, reject) => {
      child.stdout.on('data', (d) => /http:\/\/localhost:\d+\//.test(String(d)) && resolve(String(d)));
      child.on('exit', (code) => reject(new Error(`serve exited with ${code}`)));
    });
    const url = line.match(/http:\/\/localhost:\d+\//)[0];
    assert.match(await (await fetch(url)).text(), /__kern\/live/, 'the served page listens for reloads');
    const dist = path.join(dir, 'dist/index.html');
    assert.doesNotMatch(fs.readFileSync(dist, 'utf8'), /__kern/, 'the built file is left as built');

    // What a browser tab does: hold the connection open and wait for a message.
    const live = await fetch(new URL('__kern/live', url));
    const reader = live.body.getReader();
    const reloaded = (async () => {
      for (let text = ''; ; ) {
        const { value, done } = await reader.read();
        if (done) return false;
        text += new TextDecoder().decode(value);
        if (text.includes('data: reload')) return true;
      }
    })();
    fs.appendFileSync(content(dir), '\nA sentence saved while serving.\n');
    assert.equal(await reloaded, true);
    assert.match(await (await fetch(url)).text(), /A sentence saved while serving/);

    // A change that does not build: the address shows the error and where it is.
    const waitFor = async (status) => {
      for (let i = 0; i < 100; i++) {
        const r = await fetch(url);
        if (r.status === status) return r.text();
        await new Promise((done) => setTimeout(done, 200));
      }
      throw new Error(`never answered ${status}`);
    };
    const good = fs.readFileSync(content(dir), 'utf8');
    fs.appendFileSync(content(dir), '\n<Broken\n');
    const error = await waitFor(500);
    assert.match(error, /Build failed/);
    assert.match(error, /content\.mdx:\d+/);
    assert.match(error, /class="hit"/, 'the failing line is shown');
    assert.match(error, /__kern\/live/, 'the error page reloads too');
    fs.writeFileSync(content(dir), good);
    assert.match(await waitFor(200), /A sentence saved while serving/);
    await reader.cancel();
  } finally {
    child.kill();
  }
});

test('languages: content.<code>.mdx is built to its own folder, linked both ways, and checked', () => {
  const dir = project('lang', '--format', 'essay', '--title', 'One page');
  const english = fs.readFileSync(content(dir), 'utf8');
  const german = english.replace(/^title: .*$/m, 'title: "Eine Seite"').replace(/^---\n/, '---\nui: { contents: Inhalt, language: Sprache }\n');
  fs.writeFileSync(content(dir).replace('content.mdx', 'content.de.mdx'), german);

  const result = kernIn(dir, 'check', '--draft', '--json').json();
  assert.deepEqual(result.issues, []);
  assert.ok(result.shots.some((s) => s.includes('/de-desktop-light-01')), 'the other language is looked at too');

  const dist = path.join(dir, 'dist');
  const main = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  const de = fs.readFileSync(path.join(dist, 'de/index.html'), 'utf8');
  assert.match(main, /<html lang="en"/);
  assert.match(de, /<html lang="de"/);
  assert.match(de, /<title>Eine Seite<\/title>/);
  // Each links to the other with an address relative to itself, and finds the shared files.
  assert.match(main, /<a href="\.\/de\/"[^>]*hreflang="de"/);
  assert.match(de, /<a href="\.\.\/"[^>]*hreflang="en"/);
  assert.match(de, /href="\.\.\/_astro\/[^"]+\.css"/);
  assert.match(de, /Deutsch/);
  assert.match(de, /aria-label="Sprache: Deutsch"/);
});

test('one language: no language menu', () => {
  kernIn(example, 'build');
  const html = fs.readFileSync(path.join(example, 'dist/index.html'), 'utf8');
  assert.match(html, /data-kern-mode/);
  assert.doesNotMatch(html, /<details class="kern-topbar-menu"/);
});

test('build: fonts are cut to the page\'s characters and still load; shot photographs a state', async () => {
  const built = kernIn(example, 'build', '--json').json();
  assert.ok(built.saved.fonts.files > 0);
  assert.ok(built.saved.fonts.after < built.saved.fonts.before * 0.6, JSON.stringify(built.saved.fonts));
  // Every cut file is still a WOFF2 font.
  const assets = path.join(example, 'dist/_astro');
  for (const f of fs.readdirSync(assets).filter((f) => f.endsWith('.woff2'))) assert.equal(fs.readFileSync(path.join(assets, f)).subarray(0, 4).toString(), 'wOF2', f);

  const out = path.join(example, '.kern/shot/test.png');
  const r = kernIn(example, 'shot', '--no-build', '--at', '[data-kern-steps]', '--play', '--wait', '600', '--out', out, '--json');
  assert.equal(r.code, 0, r.err || r.out);
  const j = r.json();
  assert.deepEqual(j.errors, []);
  assert.ok(j.width > 300 && j.height > 100);
  assert.ok(fs.statSync(out).size > 5000);
  fs.rmSync(out);

  const missing = kernIn(example, 'shot', '--no-build', '--at', '.not-there');
  assert.equal(missing.code, 1);
  assert.match(missing.err, /Nothing on the page matches/);
});

test('baselines: a saved check matches the next; previous shows only the edit', () => {
  const dir = project('baseline', '--format', 'essay');
  const first = kernIn(dir, 'check', '--draft', '--baseline', 'before', '--json');
  assert.equal(first.code, 0, first.err || first.out);
  const fj = first.json();
  assert.ok(fj.baseline.pictures > 4, JSON.stringify(fj.baseline));
  assert.equal(fj.baseline.label, 'before');
  assert.equal(fj.baseline.replaced, false);
  assert.ok(fs.existsSync(path.join(dir, '.kern/shots.json')));

  const second = kernIn(dir, 'check', '--draft', '--json');
  assert.equal(second.code, 0, second.err || second.out);
  const same = kernIn(dir, 'diff', 'before', '--json');
  assert.equal(same.code, 0, same.err || same.out);
  const sj = same.json();
  assert.ok(sj.results.length > 4);
  assert.ok(sj.results.every((r) => r.status === 'same'), JSON.stringify(sj.results.filter((r) => r.status !== 'same')));
  const previous = kernIn(dir, 'diff', 'previous', '--json');
  assert.equal(previous.code, 0, previous.err || previous.out);

  fs.appendFileSync(content(dir), '\nAnother paragraph of plain text added after the baseline was saved, to change the page.\n');
  const third = kernIn(dir, 'check', '--draft', '--json');
  assert.equal(third.code, 0, third.err || third.out);
  const after = kernIn(dir, 'diff', 'before', '--json');
  assert.equal(after.code, 1);
  const aj = after.json();
  const slices = aj.results.filter((r) => /^desktop-light-/.test(r.file));
  assert.ok(slices.some((r) => r.status === 'changed' || r.status === 'moved'), JSON.stringify(slices.map((r) => [r.file, r.status])));
  assert.ok(aj.results.some((r) => r.triptych && fs.existsSync(path.join(dir, r.triptych))));
});

test('across the pages folder: check --all --baseline, then diff --all', () => {
  const home = folder('home');
  for (const name of ['one', 'two']) assert.equal(kernIn(home, 'init', name, '--format', 'essay').code, 0, name);
  const env = { KERN_PAGES: home };
  const checked = kernWith(env, home, 'check', '--all', '--draft', '--baseline', 'b', '--json');
  assert.equal(checked.code, 0, checked.err || checked.out);
  const cj = checked.json();
  assert.equal(cj.ok, true);
  assert.equal(cj.pages.length, 2);
  assert.ok(cj.pages.every((p) => p.ok && p.baseline && p.baseline.label === 'b'), JSON.stringify(cj.pages));
  const diffed = kernWith(env, home, 'diff', '--all', 'b', '--json');
  assert.equal(diffed.code, 0, diffed.err || diffed.out);
  const dj = diffed.json();
  assert.ok(fs.existsSync(dj.file));
  assert.equal(dj.pages.length, 2);
  fs.rmSync(path.dirname(dj.file), { recursive: true, force: true });
});

// ---- Moments: played figures seen at each of their marks (PLAN.md, "Moments and baselines") ----

/** Open a built page in the browser as kern check does (with its seek script unless `init` is false), and run `fn`. */
async function inBrowser(dist, fn, { init = true, query = '' } = {}) {
  const server = await serveDir(dist);
  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    if (init) await page.addInitScript(SEEK_INIT);
    await page.goto(`http://127.0.0.1:${server.address().port}/${query}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    return await fn(page);
  } finally {
    await browser.close();
    server.close();
  }
}
const seek = async (figure, ms) => {
  await figure.evaluate((el, at) => el.kernClock.seek(at), ms);
  await settleFigure(figure);
};
const built = (dir) => {
  if (!fs.existsSync(path.join(dir, 'dist/index.html'))) assert.equal(kernIn(dir, 'build').code, 0);
  return path.join(dir, 'dist');
};

// One of each played kit figure, made once and shared by the tests below.
let figuresDir;
const figures = () => {
  if (!figuresDir) {
    figuresDir = project('figures', '--format', 'essay');
    writeFigures(figuresDir);
  }
  return figuresDir;
};
const KINDS = ['Trace', 'Scene', 'Sequence', 'Gates', 'Cycle'];
const STEPS = { Trace: 3, Scene: 3, Sequence: 2, Gates: 2, Cycle: 3 };

test('every kit figure has a clock: the check visits its marks, the steps\' ends and moments inside them', () => {
  const r = kernIn(figures(), 'check', '--draft', '--json');
  const j = r.json();
  assert.deepEqual(j.issues.filter((i) => i.rule.startsWith('clock/')), []);
  assert.deepEqual(j.issues, [], JSON.stringify(j.issues.map((i) => i.message)));
  assert.equal(r.code, 0);
  assert.deepEqual(j.moments.figures.map((f) => f.kind), KINDS);
  for (const f of j.moments.figures) {
    const names = f.marks.map((m) => m.name);
    for (let n = 1; n <= STEPS[f.kind]; n++) assert.ok(names.includes(`step-${n}`), `${f.kind} lacks step-${n}: ${names.join(' ')}`);
    assert.ok(names.some((n) => /^step-\d+-[a-z0-9-]+$/.test(n)), `${f.kind} has no mark inside a step: ${names.join(' ')}`);
    assert.deepEqual(f.marks.map((m) => m.at), [...f.marks.map((m) => m.at)].sort((a, b) => a - b), 'in time order');
    assert.ok(f.ms > 0);
  }
  assert.ok(j.shots.some((s) => /scene-2-at-step-1-send-desktop\.jpg$/.test(s)));
});

test('kit figures are time-pure, and a played step ends on its still except where PLAN.md says', async () => {
  const dist = built(figures());
  // Every mark of every figure, reached forwards on one load and backwards on another, draws the same picture, byte
  // for byte (launch() turns partial raster off, see chromium.mjs).
  const sweep = (backwards) =>
    inBrowser(dist, async (page) => {
      const out = [];
      await capturing(page, true);
      for (let i = 0; i < 5; i++) {
        const figure = page.locator('[data-kern-clock]').nth(i);
        await figure.scrollIntoViewIfNeeded();
        const clock = await waitForClock(figure);
        assert.ok(clock, `figure ${i + 1} woke up`);
        const pictures = new Map();
        for (const mark of backwards ? [...clock.marks].reverse() : clock.marks) {
          await seek(figure, mark.at);
          pictures.set(mark.name, await figurePng(figure));
        }
        out.push(pictures);
      }
      return out;
    });
  const forwards = await sweep(false);
  const backwards = await sweep(true);
  for (let i = 0; i < 5; i++) {
    for (const [name, png] of forwards[i]) assert.ok(png.equals(backwards[i].get(name)), `${KINDS[i]} draws ${name} differently backwards`);
  }

  // Pressing step N shows the still; seeking step-N shows the played end of step N. They are the same picture,
  // except the known exceptions (PLAN.md, "Moments and baselines": the lead's decision to keep them in 0.2.0): Scene's packet fades
  // out as it lands while its still shows it on the link (every step); Sequence's iris is closed at the end of a
  // variant another follows (all but the last); at the end, Cycle marks the last log line done while its still
  // shows it active. The test asserts they still differ, so this list stays true.
  const same = { Trace: () => true, Gates: () => true, Cycle: (n, count) => n < count, Sequence: (n, count) => n === count, Scene: () => false };
  await inBrowser(dist, async (page) => {
    await capturing(page, true);
    for (let i = 0; i < 5; i++) {
      const figure = page.locator('[data-kern-clock]').nth(i);
      await figure.scrollIntoViewIfNeeded();
      const clock = await waitForClock(figure);
      const count = STEPS[KINDS[i]];
      for (let n = 1; n <= count; n++) {
        const button = figure.locator('[data-kern-step]').nth(n - 1);
        await button.click({ timeout: 4000 }).catch(() => button.evaluate((el) => el.click()));
        await settleFigure(figure);
        const still = await figurePng(figure);
        await seek(figure, clock.marks.find((m) => m.name === `step-${n}`).at);
        const end = await figurePng(figure);
        assert.equal(still.equals(end), same[KINDS[i]](n, count), `${KINDS[i]} step ${n}: the still and the played end are ${same[KINDS[i]](n, count) ? 'expected to match' : 'a known exception and expected to differ'}`);
      }
    }
  });
});

test('kern shot --seek: a figure at a mark, a time or a share; every mark; in order with other steps', () => {
  const dir = figures();
  built(dir);
  const shot = (...args) => kernIn(dir, 'shot', '--no-build', ...args, '--json');
  for (const value of ['step-2', '50%', '1200']) {
    const r = shot('--at', '.kern-scene', '--seek', value);
    assert.equal(r.code, 0, r.err || r.out);
    const j = r.json();
    assert.deepEqual(j.errors, []);
    assert.ok(fs.statSync(path.join(dir, j.file)).size > 5000, value);
  }
  const nope = kernIn(dir, 'shot', '--no-build', '--at', '.kern-scene', '--seek', 'nope');
  assert.equal(nope.code, 1);
  assert.match(nope.err, /There is no moment "nope" in this figure/);
  assert.match(nope.err, /step-1 \(/);
  // Several clocks and no --at: say which.
  const which = kernIn(dir, 'shot', '--no-build', '--seek', 'step-1');
  assert.equal(which.code, 1);
  assert.match(which.err, /\[data-kern-clock\] >> nth=1 \(Scene\)/);

  const all = shot('--at', '.kern-scene', '--seek', 'all');
  assert.equal(all.code, 0, all.err || all.out);
  const aj = all.json();
  const marks = kernIn(dir, 'check', '--draft', '--no-shots', '--json').json().moments.figures.find((f) => f.kind === 'Scene').marks;
  assert.deepEqual(aj.files.map((f) => path.basename(f)), marks.map((m, i) => `${String(i + 1).padStart(2, '0')}-${m.name}.png`));
  for (const f of aj.files) assert.ok(fs.existsSync(path.join(dir, f)), f);
  assert.equal(aj.file, aj.files[0]);
  assert.equal(shot('--at', '.kern-scene', '--seek', 'all', '--out', path.join(dir, 'x.png')).code, 1, '--seek all writes one file per moment');

  const hovered = shot('--at', '.kern-scene', '--seek', 'step-2', '--hover', '[data-kern-step] >> nth=0');
  assert.equal(hovered.code, 0, hovered.err || hovered.out);
});

test('nothing for readers: without the check\'s script, no figure puts out a clock, even with ?seek in the address', async () => {
  const dist = built(example);
  for (const query of ['', '?seek']) {
    await inBrowser(
      dist,
      async (page) => {
        const scene = page.locator('.kern-scene');
        await scene.scrollIntoViewIfNeeded();
        // Hydrated, waiting under its play button.
        await page.waitForSelector('.kern-scene[data-idle]', { timeout: 10000 });
        assert.equal(await page.evaluate(() => [...document.querySelectorAll('*')].some((el) => 'kernClock' in el)), false, query);
        await page.waitForTimeout(1000);
        assert.equal(await page.locator('.kern-scene[data-idle]').count(), 1, `still waiting after a second ${query}`);
      },
      { init: false, query },
    );
  }
});

// A page's own played figure with faults only mid-play: between 1000 and 2000 ms a long word spills past its right
// edge, its tag wraps, and its row of tabs is 1200 px wide. At rest all three are fine.
const GROW_TSX = `// A row that grows mid-play: a test figure for kern check's moment sweep.
import { usePlayClock } from '@kern/kit/replay.tsx';
import './grow.css';

export default function Grow() {
  const play = usePlayClock({ total: 3000, name: 'grow', marks: { wide: 1500 } });
  const mid = play.t >= 1000 && play.t <= 2000;
  return (
    <div className="grow" {...play.rootProps}>
      <button type="button" className="grow-play" onClick={play.toggle} data-kern-play>Play</button>
      <div className="grow-stage" {...play.stageProps}>
        <p className="grow-label">{mid ? 'Unbreakable'.repeat(12) : 'Short'}</p>
        <span className="kern-tag grow-tag">{mid ? 'a tag much too long for its row' : 'ok'}</span>
        <div className="grow-tabs" style={mid ? { width: '1200px' } : undefined}>
          {['one', 'two', 'three', 'four', 'five', 'six', 'seven'].map((tab) => <span key={tab}>{tab}</span>)}
        </div>
      </div>
      {play.rw.warp}
    </div>
  );
}
`;
const GROW_CSS = `.grow { border: var(--stroke-hairline) solid var(--color-line-rule); padding: var(--space-3); }
.grow-label { color: var(--color-text-primary); margin: 0; }
.grow-tag { display: inline-block; max-width: calc(var(--space-7) * 2); }
.grow-tabs { display: flex; gap: var(--space-2); }
`;
let growDir;
const grow = () => {
  if (!growDir) {
    growDir = project('grow', '--format', 'explainer');
    fs.writeFileSync(path.join(growDir, 'src/Grow.tsx'), GROW_TSX);
    fs.writeFileSync(path.join(growDir, 'src/grow.css'), GROW_CSS);
    fs.appendFileSync(content(growDir), "\nimport Grow from './Grow.tsx';\n\n<Grow client:visible />\n");
  }
  return growDir;
};

test('a fault only mid-play is found at its mark, with the command that shows it', () => {
  const dir = grow();
  const faults = (j) => j.issues.filter((i) => /^figure\//.test(i.rule) || i.rule === 'layout/overflow');
  const rest = kernIn(dir, 'check', '--draft', '--no-moments', '--json').json();
  assert.deepEqual(faults(rest), [], 'at rest the figure is fine');
  assert.equal(rest.moments, null);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.kern/check.json'), 'utf8')).full, false);
  assert.match(kernIn(dir, 'check', '--draft', '--no-moments', '--no-shots').out, /Moments inside played figures were not checked \(--no-moments\): not a full check\./);

  const swept = kernIn(dir, 'check', '--draft', '--json');
  assert.equal(swept.code, 1);
  const j = swept.json();
  for (const rule of ['figure/spill', 'figure/wrap', 'layout/overflow']) {
    const found = j.issues.filter((i) => i.rule === rule && /at wide \(1500 ms\)/.test(i.message));
    assert.ok(found.length, `expected ${rule} at wide; got ${JSON.stringify(faults(j).map((i) => [i.rule, i.message]))}`);
    for (const i of found) assert.match(i.fix, /kern shot --at '\[data-kern-clock\] >> nth=1' --seek wide/);
  }
  assert.ok(j.issues.some((i) => i.rule === 'layout/overflow' && i.seen.includes('mobile-light')));
  assert.ok(j.issues.some((i) => i.rule === 'figure/spill' && /reaches \d+px past the figure's right edge/.test(i.message)));
  assert.ok(!j.issues.some((i) => i.rule.startsWith('clock/')), 'a pure figure with marks and a play button');
  const figure = j.moments.figures.find((f) => f.name === 'grow');
  assert.deepEqual(figure.marks, [{ name: 'wide', at: 1500 }]);
  assert.ok(j.shots.some((s) => s.endsWith(`scene-${figure.index}-at-wide-desktop.jpg`)));
  assert.match(kernIn(dir, 'check', '--draft', '--no-shots').out, /Moments: \d+ visited in 2 played figure\(s\)/);

  const thorough = kernIn(dir, 'check', '--draft', '--thorough', '--no-shots', '--json').json();
  assert.ok(thorough.issues.some((i) => i.rule === 'layout/overflow' && /at wide/.test(i.message) && i.seen.includes('narrow-light')), JSON.stringify(thorough.issues.filter((i) => i.rule === 'layout/overflow').map((i) => i.seen)));
});

test('what a page\'s own figures are told: not time-pure, no clock, no marks, never hydrated', () => {
  const dir = project('clocks', '--format', 'essay');
  const src = path.join(dir, 'src');
  fs.writeFileSync(
    path.join(src, 'Impure.tsx'),
    `// Draws a counter that its own timer moves: its picture depends on more than its clock.
import { useEffect, useState } from 'react';
import { usePlayClock } from '@kern/kit/replay.tsx';

export default function Impure() {
  const play = usePlayClock({ total: 2000, name: 'impure', marks: { early: 400, half: 1000, late: 1600 } });
  const [ticks, setTicks] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTicks((n) => n + 1), 40);
    return () => clearInterval(timer);
  }, []);
  return (
    <div {...play.rootProps}>
      <button type="button" onClick={play.toggle} data-kern-play>Play</button>
      <p>Frame {ticks} at {Math.round(play.t)} ms</p>
    </div>
  );
}
`,
  );
  fs.writeFileSync(
    path.join(src, 'Bare.tsx'),
    `// A clock with no marks and no stops.
import { usePlayClock } from '@kern/kit/replay.tsx';

export default function Bare({ name }: { name: string }) {
  const play = usePlayClock({ total: 1000, name });
  return (
    <div {...play.rootProps}>
      <button type="button" onClick={play.toggle} data-kern-play>Play</button>
      <p>At {Math.round(play.t)} ms</p>
    </div>
  );
}
`,
  );
  fs.appendFileSync(
    content(dir),
    "\nimport Impure from './Impure.tsx';\nimport Bare from './Bare.tsx';\n\n<Impure client:visible />\n\n<div className=\"own\"><button type=\"button\" data-kern-play>Play</button></div>\n\n<Bare client:visible name=\"bare\" />\n\n<Bare name=\"dry\" />\n",
  );
  const j = kernIn(dir, 'check', '--draft', '--no-shots', '--json').json();
  const of = (rule) => j.issues.filter((i) => i.rule === rule);
  assert.ok(of('clock/pure').length, JSON.stringify(j.issues.map((i) => [i.rule, i.message])));
  assert.match(of('clock/pure')[0].message, /Figure \(playable figure 1 on the page\) draws (early|half|late) differently/);
  assert.equal(of('clock/pure')[0].severity, 'warning');
  assert.ok(of('clock/missing').some((i) => /^A figure plays, but has no clock/.test(i.message) && i.severity === 'warning'));
  assert.ok(of('clock/marks').some((i) => /playable figure 2 on the page\) has a clock but no marks/.test(i.message) && i.severity === 'warning'));
  const dry = of('clock/hydrate');
  assert.equal(dry.length, 1);
  assert.equal(dry[0].severity, 'error');
  assert.match(dry[0].message, /playable figure 3 on the page\) has a play clock but never woke up/);
  assert.match(dry[0].fix, /client:visible/);
});

test('a baseline round trip on a page with its own played figure: only that figure\'s moments change', () => {
  const dir = grow();
  assert.ok(kernIn(dir, 'check', '--draft', '--baseline', 'a', '--json').json().baseline.pictures > 10);
  const css = path.join(dir, 'src/grow.css');
  fs.writeFileSync(css, fs.readFileSync(css, 'utf8').replace('.grow-label { color: var(--color-text-primary);', '.grow-label { color: var(--color-accent-ink);'));
  kernIn(dir, 'check', '--draft', '--json');
  const d = kernIn(dir, 'diff', 'a', '--json');
  assert.equal(d.code, 1, d.err || d.out);
  const changed = d.json().results.filter((r) => r.status !== 'same').map((r) => r.file);
  const k = kernIn(dir, 'check', '--draft', '--no-shots', '--json').json().moments.figures.find((f) => f.name === 'grow').index;
  assert.ok(changed.some((f) => f.startsWith(`scene-${k}-at-`)), changed.join(' '));
  assert.deepEqual(changed.filter((f) => f.startsWith('scene-') && !f.startsWith(`scene-${k}-`)), [], 'no other figure changed');
});

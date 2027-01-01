#!/usr/bin/env node
// Argument parsing and printing only. The work is in index.mjs.
import { parseArgs } from 'node:util';
import path from 'node:path';
import { spawn } from 'node:child_process';
import * as kern from './index.mjs';
import { readError } from './error-page.mjs';

const HELP = `kern — a designed, interactive web page from your content

  A project is one page in a folder of its own. Commands work on the project they are run in,
  or on the folder given as [dir]. With a pages folder set (kern pages), [dir] can also be the
  name of a page in it, from any folder.

  kern init [dir] [--format <f>] [--title "…"]     start a project in this folder (or dir, made if missing): the
                                                   starter page, and the skill and instructions agents read.
                                                   In a folder that already is one: refresh those to this Kern's
  kern pages [folder | --unset]                    the pages folder: set it, and kern init <name> makes new pages
                                                   in it and any command finds them by name (kern serve <name>).
                                                   Without an argument: show it and the pages in it
  kern check [dir | --all] [--baseline <label>]    lint, build, look at the page in a browser, weigh it
                                                   (--draft allows leftover starter text; --no-browser and
                                                   --no-shots skip those parts). --baseline saves its screenshots
                                                   as a named baseline for kern diff; --all checks every page in
                                                   the pages folder
                                                   --no-moments: skip visiting played figures' moments (drafting)
                                                   --thorough: also visit them in dark and at 1024 and 1800 px
  kern shot [dir] [--at <selector>] [steps]        one screenshot of one thing in one state, for what check does
                                                   not photograph: a hover, a click, a figure mid-play. Steps run
                                                   in the order given: --play, --click <sel>, --hover <sel>,
                                                   --press <key>, --type "<sel>=text", --wait <ms>, --seek <mark |
                                                   ms | 50% | all> (a played figure at a moment). Also --phone,
                                                   --dark, --full (whole page), --still, --reduced, --lang <code>,
                                                   --out <file>, --no-build (the page as last built)
  kern diff [dir] [label] [--to <label>] [--all]   compare the last check's pictures with a saved baseline, pixel
                                                   by pixel: report and before | after | diff pictures; exit 1
                                                   if any changed
  kern build [dir]                                 build the page to dist/: a static folder for any host
  kern serve [dir] [--port <n>] [--no-watch]       build, then serve dist/ as a host would, until Ctrl-C; a saved
                                                   change rebuilds the page and reloads the browser
  kern dev [dir] [--background | --stop]           live preview; in a terminal it runs until Ctrl-C. Scripts and
                                                   agents: --background starts it and prints the address
  kern catalog [block]                             the blocks, or one block's props and example
  kern skill [--global | --remove]                 the skill for every folder: --global writes Kern's skill where
                                                   agents look for your own skills (~/.agents/skills, ~/.claude/skills),
                                                   so an agent started anywhere can make a page; after an upgrade
                                                   the next kern command brings it up to date. --remove takes it
                                                   away. Without a flag: where it is
  kern custom [dir | --all]                        the components this page has added that the kit lacks; --all
                                                   looks at every page in the pages folder and puts the ones
                                                   that several pages share first
  kern gallery [--open]                            one overview of the pages in the pages folder: cover, title and
                                                   format of each, linked to the built page
  kern doctor [dir]                                what Kern can do on this machine and in this folder, and what
                                                   unblocks the rest
  kern setup                                       download Kern's own browser, for a machine without Chrome,
                                                   Chromium, Edge or Brave
  kern migrate [dir]                               turn a page made in Kern's workshop into a project, in place
  kern --version

  --json   on any command: print the result as JSON
  Exit codes: 0 ok, 1 the check found errors or the command failed, 2 wrong usage.

  Writing a page: kern init → edit src/content.mdx → kern check → look at the screenshots it lists
  (.kern/shots) → fix → check again.
  Your agent does that: open the folder in it and ask for the page. More: man kern
  Agents: after kern init, read .agents/skills/kern/SKILL.md in the project before writing anything.`;

const { values: flags, positionals, tokens } = parseArgs({
  allowPositionals: true,
  strict: false,
  tokens: true,
  options: {
    json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    format: { type: 'string' },
    title: { type: 'string' },
    kit: { type: 'boolean' },
    'no-browser': { type: 'boolean' },
    'no-shots': { type: 'boolean' },
    'no-moments': { type: 'boolean' },
    thorough: { type: 'boolean' },
    seek: { type: 'string', multiple: true },
    baseline: { type: 'string' },
    to: { type: 'string' },
    threshold: { type: 'string' },
    tolerance: { type: 'string' },
    'no-watch': { type: 'boolean' },
    draft: { type: 'boolean' },
    background: { type: 'boolean' },
    stop: { type: 'boolean' },
    unset: { type: 'boolean' },
    global: { type: 'boolean' },
    remove: { type: 'boolean' },
    all: { type: 'boolean' },
    open: { type: 'boolean' },
    port: { type: 'string' },
    version: { type: 'boolean', short: 'v' },
    at: { type: 'string' },
    click: { type: 'string', multiple: true },
    hover: { type: 'string', multiple: true },
    type: { type: 'string', multiple: true },
    press: { type: 'string', multiple: true },
    wait: { type: 'string', multiple: true },
    play: { type: 'boolean', multiple: true },
    phone: { type: 'boolean' },
    dark: { type: 'boolean' },
    full: { type: 'boolean' },
    still: { type: 'boolean' },
    reduced: { type: 'boolean' },
    'no-build': { type: 'boolean' },
    lang: { type: 'string' },
    out: { type: 'string' },
  },
});
const [command, ...rest] = positionals;
const arg = rest[0];
class UsageError extends Error {}
const LABEL = /^[a-z0-9][a-z0-9._-]*$/;
const badLabel = (label) => {
  throw new UsageError(`"${label}" is not a baseline name: use lower-case letters, digits, dots, dashes and underscores.`);
};
const openFile = (file) => spawn(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [file], { stdio: 'ignore', detached: true }).unref();
const diffOptions = () => {
  let threshold = 16;
  let tolerance = 0.05;
  if (flags.threshold !== undefined) {
    const v = flags.threshold;
    if (typeof v !== 'string' || !/^\d+$/.test(v) || Number(v) > 255) throw new UsageError(`--threshold must be an integer from 0 to 255 (got "${v}").`);
    threshold = Number(v);
  }
  if (flags.tolerance !== undefined) {
    const v = flags.tolerance;
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new UsageError(`--tolerance must be a number from 0 to 100 (got "${v}").`);
    tolerance = n;
  }
  return { ...(flags.to !== undefined && { to: flags.to }), threshold, tolerance };
};
const print = (text) => process.stdout.write(text + '\n');
// In a terminal, web addresses are links (OSC 8) and underlined, so they can be clicked or tapped.
// Piped output and --json stay plain text.
const linked = (text) => (process.stdout.isTTY ? text.replace(/(?:https?|file):\/\/[^\s"]+/g, (url) => `\x1b]8;;${url}\x1b\\\x1b[4m${url}\x1b[24m\x1b]8;;\x1b\\`) : text);
const out = (data, human) => print(flags.json ? JSON.stringify(data, null, 2) : linked(human(data)));

function showIssues(r) {
  const lines = [];
  for (const i of [...r.issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1))) {
    const at = i.file ? ` ${i.file}:${i.line}` : '';
    lines.push(`${i.severity === 'error' ? 'error' : 'warn '}  ${i.rule}${at}`);
    lines.push(`       ${i.message.split('\n').join('\n       ')}`);
    if (i.where) lines.push(`       at: ${i.where}`);
    if (i.seen && i.seen.length < 5) lines.push(`       in: ${i.seen.join(', ')}`);
    if (i.fix) lines.push(`       fix: ${i.fix}`);
  }
  if (lines.length) lines.push('');
  lines.push(`${r.page}: ${r.ok ? 'passed' : 'failed'} — ${r.errors} error(s), ${r.warnings} warning(s), exit ${r.ok ? 0 : 1}. Ran: ${r.ran.join(', ')}.`);
  if (r.served) lines.push(`kern serve is running for this page (${r.served}): checked as it built it, without building again.`);
  if (r.ok && !r.looked && r.ran.includes('build')) lines.push('NOT A FULL CHECK: the page was not looked at in a browser.');
  if (r.looked && flags['no-moments']) lines.push('Moments inside played figures were not checked (--no-moments): not a full check.');
  if (r.moments?.visited) lines.push(`Moments: ${r.moments.visited} visited in ${r.moments.figures.length} played figure(s) (${(r.moments.ms / 1000).toFixed(1)} s).`);
  if (r.sizes) {
    const kb = (n) => (n == null ? 'n/a' : `${Math.round(n / 1000)} KB`);
    const of = (k) => `${kb(r.sizes[k])} of ${kb(r.budget[k])}`;
    lines.push(`Size against budget (as sent): JS ${of('js')}, CSS ${of('css')}, HTML ${of('html')}; before scrolling ${r.sizes.firstView == null ? 'n/a' : of('firstView')}; whole page ${r.sizes.page == null ? 'n/a' : of('page')}.${r.budgetSet?.length ? ` This project sets its own limit for: ${r.budgetSet.join(', ')} (kern.json).` : ''}`);
  }
  if (r.custom?.length) {
    lines.push(`Beyond the kit (${r.custom.length}): ${r.custom.map((c) => c.name).join(', ')} — this page's own components; say what they are in your report (kern custom).`);
  }
  if (r.shots.length) {
    const dir = r.shots[0].slice(0, r.shots[0].lastIndexOf('/'));
    lines.push(`Screenshots (${r.shots.length}) in ${dir}/ — look at them before calling the page done:`);
    lines.push(`  ${r.shots.map((s) => s.slice(dir.length + 1)).join('  ')}`);
  }
  if (r.baseline) lines.push(`Saved as baseline "${r.baseline.label}" (${r.baseline.pictures} pictures) in ${r.baseline.dir}.${r.baseline.replaced ? ' It replaced the one there.' : ''}`);
  return lines.join('\n');
}

function showCustom(list, all) {
  if (!list.length) return all ? 'Your pages use only the kit\'s blocks.' : 'This page uses only the kit\'s blocks.';
  const lines = [`Components ${all ? `your pages have` : 'this page has'} added, not in the kit: ${list.length}${all ? ` in ${new Set(list.map((c) => c.page)).size} page(s)` : ''}.`, ''];
  if (all) {
    // By name, the ones in the most pages first: those are the candidates for the kit.
    const names = [...new Set(list.map((c) => c.name))].sort((a, b) => list.filter((c) => c.name === b).length - list.filter((c) => c.name === a).length || a.localeCompare(b));
    const shared = names.filter((n) => list.filter((c) => c.name === n).length > 1);
    lines.push(shared.length ? `In more than one page (the strongest candidates for the kit): ${shared.map((n) => `${n} ×${list.filter((c) => c.name === n).length}`).join(', ')}` : 'None has the same name in two pages.', '');
    list = names.flatMap((n) => list.filter((c) => c.name === n));
  }
  for (const c of list) {
    const facts = [
      c.kind,
      `${c.lines} lines`,
      c.uses ? `used ${c.uses}×` : 'not used',
      ...(c.animated ? [c.reducedMotion ? 'animated, handles reduced motion' : 'animated, NO reduced-motion state'] : []),
      ...(c.literals ? [`${c.literals} value(s) outside the tokens`] : ['tokens only']),
    ];
    lines.push(`  ${c.name}  ${c.file}${all && c.alsoIn.length ? `  (also in ${c.alsoIn.join(', ')})` : ''}`);
    lines.push(`      ${facts.join(' · ')}`);
    lines.push(`      ${c.about || '(no opening comment saying what it is for)'}`);
  }
  return lines.join('\n');
}

function showDoctor(r) {
  const mark = { ready: 'ready  ', blocked: 'BLOCKED', note: 'note   ' };
  const lines = [`Kern ${r.version}`, ''];
  for (const c of r.checks) {
    lines.push(`  ${mark[c.state]}  ${c.name}: ${c.detail}`);
    if (c.fix) lines.push(`           → ${c.fix}`);
  }
  const blocked = r.checks.filter((c) => c.state === 'blocked').length;
  lines.push('', blocked ? `${blocked} thing(s) blocked; the rest works. Each line above says what unblocks it.` : 'Everything Kern can do works here.');
  return lines.join('\n');
}

function showBlock(b) {
  const props = Object.entries(b.props ?? {});
  return [
    `${b.name}`,
    `  ${b.import.split('\n').join('\n  ')}`,
    '',
    `  Use: ${b.use}`,
    ...(b.avoid ? [`  Avoid: ${b.avoid}`] : []),
    ...(b.marks ? [`  Marks: ${b.marks}`] : []),
    ...(props.length ? ['', '  Props:', ...props.map(([k, v]) => `    ${k}: ${v}`)] : []),
    '',
    '  Example:',
    `    ${b.example.split('\n').join('\n    ')}`,
  ].join('\n');
}

try {
  // The skill for every folder follows the Kern that runs: a copy from another version is brought up to this one.
  // Said on stderr, so --json output stays what it was.
  if (command && command !== 'help' && !flags.help && !flags.remove) {
    const refreshed = kern.refreshGlobalSkill();
    if (refreshed.length) process.stderr.write(`Kern's skill in ${refreshed.join(' and ')} was from another version: brought up to Kern ${kern.version}.\n`);
  }
  if (flags.version) {
    print(kern.version);
  } else if (flags.help || !command || command === 'help') {
    print(HELP);
  } else if (command === 'init') {
    out(kern.init(arg, { format: flags.format, title: flags.title }), (r) =>
      r.created
        ? [`Started a Kern project in ${r.dir} (${r.theme} theme, ${r.format} format).`, `Wrote: ${r.wrote.join(', ')}`, `Edit: ${r.edit.join(', ')}`, `Then: ${r.next.join('  ·  ')}`, 'Open the folder in your agent (OpenCode, Claude Code, Codex, Cursor): it finds the skill there.'].join('\n')
        : `${r.dir} is already a Kern project. ${r.wrote.length ? `Brought up to date: ${r.wrote.join(', ')}.` : 'Its skill and instructions are this Kern\'s already.'}`,
    );
  } else if (command === 'skill') {
    if (flags.global && flags.remove) throw new UsageError('Give --global to install the skill or --remove to take it away, not both.');
    out(kern.globalSkill({ install: !!flags.global, remove: !!flags.remove }), (r) => {
      const words = { current: 'this Kern\'s', outdated: 'from another version of Kern', missing: 'not there', linked: 'a link, left as it is', other: 'another skill named kern, left as it is' };
      const lines = [];
      if (r.wrote.length) lines.push(`Wrote Kern's skill to ${r.wrote.join(' and ')}.`);
      if (r.removed.length) lines.push(`Removed Kern's skill from ${r.removed.join(' and ')}.`);
      if (flags.global && !r.wrote.length && !r.left.length) lines.push('The skill in every folder is this Kern\'s already.');
      if (flags.remove && !r.removed.length && !r.left.length) lines.push('There was no skill of Kern\'s to remove.');
      lines.push('The skill for every folder:', ...r.places.map((k) => `  ${k.place}/SKILL.md  ${words[k.state]}`));
      if (r.places.some((k) => k.state === 'current')) lines.push('Agents started in any folder (OpenCode, Claude Code, Codex, Cursor) now know Kern. After brew upgrade kern, the first kern command brings it up to the new version. A project keeps its own copy, which kern init refreshes.');
      else if (!flags.remove) lines.push('Install it with: kern skill --global');
      return lines.join('\n');
    });
  } else if (command === 'pages') {
    out(kern.pages(arg, { unset: !!flags.unset }), (r) => {
      if (r.unset) return 'The pages folder is unset: pages are made where you run kern init.';
      if (!r.home) return 'No pages folder is set: pages are made where you run kern init.\nTo keep every page in one place: kern pages <folder>';
      const width = Math.max(0, ...r.pages.map((p) => p.name.length));
      return [
        `${r.set ? 'The pages folder is now' : 'Pages folder:'} ${r.home}${r.fromEnv ? ' (from KERN_PAGES)' : ''}`,
        ...(r.pages.length ? ['', ...r.pages.map((p) => `  ${p.name.padEnd(width)}  ${p.format.padEnd(9)}  ${p.title}`), ''] : ['It has no pages yet.']),
        'New page: kern init <name>  ·  Work on one from any folder: kern serve <name>, kern check <name>',
      ].join('\n');
    });
  } else if (command === 'migrate') {
    out(kern.migrate(arg), (r) => [`${r.dir} is a Kern project now.`, `Removed: ${r.removed.join(', ') || 'nothing'}`, `Wrote: ${r.wrote.join(', ')}`, ...r.notes.map((n) => `Note: ${n}`), `Then: ${r.next.join('  ·  ')}`].join('\n'));
  } else if (command === 'doctor') {
    const result = await kern.doctor(arg);
    out(result, showDoctor);
    process.exitCode = result.ok ? 0 : 1;
  } else if (command === 'check') {
    const baseline = flags.baseline === true ? 'baseline' : flags.baseline;
    if (flags.baseline !== undefined && (typeof baseline !== 'string' || !LABEL.test(baseline))) badLabel(baseline);
    const options = { kit: !!flags.kit, browser: !flags['no-browser'], shots: !flags['no-shots'], draft: !!flags.draft, moments: !flags['no-moments'], thorough: !!flags.thorough, ...(flags.baseline !== undefined && { baseline }) };
    if (flags.all) {
      const result = await kern.checkAll(options);
      out(result, (r) => r.pages.map((p) => (p.error ? `  ${p.page}  ${p.error}` : `  ${p.page}  ${p.ok ? 'passed' : 'failed'}  ${p.errors} error(s), ${p.warnings} warning(s)${p.baseline ? `  saved as ${p.baseline.label}` : ''}`)).join('\n'));
      process.exitCode = result.ok ? 0 : 1;
    } else {
      const result = await kern.check(arg, options);
      out(result, showIssues);
      process.exitCode = result.ok ? 0 : 1;
    }
  } else if (command === 'diff') {
    const options = diffOptions();
    if (flags.all) {
      if (rest.length < 1) throw new UsageError('kern diff --all needs a baseline label.');
      const label = rest[0];
      if (!LABEL.test(label)) badLabel(label);
      const result = await kern.diffAll(label, options);
      if (flags.open) openFile(result.file);
      out(result, (r) => [`Compared ${r.pages.length} page(s) with baseline "${r.from}": ${r.file}`, ...r.pages.map((p) => `  ${p.page}  ${p.error ? p.error : p.ok ? 'passed' : 'changed'}`)].join('\n'));
      process.exitCode = result.ok ? 0 : 1;
    } else if (!rest.length) {
      const result = kern.baselines(arg);
      out(result, (r) => (r.baselines.length ? [`${r.page}: ${r.baselines.length} baseline(s)`, ...r.baselines.map((b) => `  ${b.label}  ${b.pictures} pictures  ${b.at ?? 'unknown time'}  ${b.mb} MB`)].join('\n') : `${r.page} has no baselines. Save one with: kern check --baseline <label>`));
      process.exitCode = 0;
    } else {
      let dir;
      let label;
      if (rest.length >= 2) [dir, label] = rest;
      else label = rest[0];
      if (!LABEL.test(label)) badLabel(label);
      if (options.to !== undefined && (typeof options.to !== 'string' || !LABEL.test(options.to))) badLabel(options.to);
      const result = await kern.diff(dir, label, options);
      if (flags.open) openFile(result.report.startsWith('~/') ? path.join(process.env.HOME ?? '', result.report.slice(2)) : path.resolve(result.report));
      out(result, (r) => {
        const changed = r.counts.changed + r.counts.size + r.counts.moved + r.counts.missing + r.counts.new;
        const lines = [`${r.page}: ${r.from} → ${r.to}: ${changed} of ${r.results.length} pictures changed`, `Report: ${r.report}`];
        if (r.results.some((x) => x.triptych)) lines.push(`The changes, one picture each: ${r.folder}/*.png`);
        if (r.browser.differs) lines.push(`The baseline was made with browser ${r.browser.from ?? 'unknown'}, these pictures with ${r.browser.to ?? 'unknown'}: some differences may be the browser's.`);
        return lines.join('\n');
      });
      process.exitCode = result.ok ? 0 : 1;
    }
  } else if (command === 'shot') {
    // The steps, in the order they were written.
    const steps = tokens.filter((t) => t.kind === 'option' && ['click', 'hover', 'type', 'press', 'wait', 'play', 'seek'].includes(t.name)).map((t) => ({ do: t.name, value: t.value }));
    // A moment's form is checked before anything is built.
    for (const s of steps.filter((s) => s.do === 'seek')) {
      if (typeof s.value !== 'string' || s.value.length > 40 || !/^(\d+(ms)?|\d+(\.\d+)?%|all|[a-z0-9]+(-[a-z0-9]+)*)$/.test(s.value)) throw new UsageError(`--seek needs a mark name, a time (1200, 1200ms) or a share (50%), got "${s.value ?? ''}".`);
    }
    const result = await kern.shot(arg, { build: !flags['no-build'], at: flags.at, steps, phone: !!flags.phone, dark: !!flags.dark, full: !!flags.full, still: !!flags.still, reduced: !!flags.reduced, lang: flags.lang, out: flags.out });
    out(result, (r) => [r.files ? `Saved ${r.files.length} pictures, one per moment, in ${r.file.slice(0, r.file.lastIndexOf('/'))}/ (${r.width} × ${r.height}). Look at them.` : `Saved ${r.file} (${r.width} × ${r.height}${steps.length ? `, after ${steps.map((s) => s.do).join(', ')}` : ''}). Look at it.`, ...r.errors.map((e) => `Script error on the page: ${e}`)].join('\n'));
  } else if (command === 'build') {
    out(await kern.build(arg), (r) => {
      const kb = (n) => `${Math.round(n / 1000)} KB`;
      const line = (what, t) => (t.files && t.after < t.before ? `\n${what}: ${kb(t.before)} → ${kb(t.after)} in ${t.files} file(s), nothing lost` : '');
      if (r.served) return `kern serve is running for this page (${r.served.url}) and keeps ${r.dist} built: it is up to date, as of ${new Date(r.served.started).toLocaleTimeString('en-GB')}.`;
      return `Built ${r.dist}${line('Fonts cut to the page\'s characters', r.saved.fonts)}${line('PNGs repacked', r.saved.images)}`;
    });
  } else if (command === 'serve') {
    const time = () => new Date().toLocaleTimeString('en-GB');
    const onRebuild = (b) => {
      if (flags.json) return;
      const what = b.files.length > 2 ? `${b.files.length} files` : b.files.join(', ');
      if (b.ok) print(`${time()}  ${what} changed: rebuilt in ${(b.ms / 1000).toFixed(1)} s, reloaded`);
      else print(`${time()}  ${what} changed: the build failed; the browser shows the error\n${readError(b.error).message.replace(/^/gm, '          ')}`);
    };
    const { close, ...r } = await kern.serve(arg, { port: flags.port ? Number(flags.port) : undefined, watch: !flags['no-watch'], onRebuild });
    out(r, () => `Serving ${r.dist} at ${r.url}\n${r.error ? 'The page does not build yet; the address shows the error.\n' : ''}${r.watching ? 'Watching the page: a saved change rebuilds it and reloads the browser.' : 'This is the built page, as a host would serve it.'} Ctrl-C to stop.${r.watching ? '\nkern check, shot and build can run meanwhile: they use the page as built here.' : ''}`);
    // Stopped: take back the note that says a serve is running for this page.
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
      close();
      process.exit(0);
    });
  } else if (command === 'dev') {
    const background = !!flags.background || !!flags.json || !process.stdout.isTTY;
    if (flags.stop) out(await kern.dev(arg, { stop: true }), (r) => `The preview of ${r.page} is ${r.stopped ? "stopped" : "still running: " + r.detail}.`);
    else if (background) out(await kern.dev(arg, { background: true }), (r) => `Preview of ${r.page}: ${r.url}\nIt runs in the background. Stop it with: ${r.stop}`);
    else process.exitCode = (await kern.dev(arg)).code;
  } else if (command === 'catalog') {
    out(kern.catalog(arg), (data) =>
      arg
        ? showBlock(data)
        : [data.note, '', ...data.blocks.map((b) => `  ${b.name.padEnd(10)} ${b.use.split('. ')[0].replace(/\.$/, '')}.`), '', `Tones: ${data.tones}`, '', 'Details: kern catalog <block>'].join('\n'),
    );
  } else if (command === 'custom') {
    out(kern.custom(arg, { all: !!flags.all }), (list) => showCustom(list, !!flags.all));
  } else if (command === 'gallery') {
    const result = kern.gallery();
    if (flags.open) openFile(result.file);
    out(result, (r) => {
      const todo = r.pages.filter((p) => !p.built || !p.cover);
      return [`The gallery of ${r.pages.length} page(s) in ${r.home}: ${r.file}`, ...(todo.length ? [`Not built or not checked yet, so shown without a link or a cover: ${todo.map((p) => p.name).join(', ')} (kern check <name>)`] : []), flags.open ? 'Opened in your browser.' : 'Open it: kern gallery --open'].join('\n');
    });
  } else if (command === 'setup') {
    out(await kern.setup(), (r) => `Kern's own browser is in ${r.browsers}.`);
  } else {
    print(`Unknown command "${command}".\n\n${HELP}`);
    process.exitCode = 2;
  }
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 2;
  } else if (error instanceof kern.KernError) {
    if (flags.json) print(JSON.stringify({ ok: false, error: error.message, fix: error.fix }, null, 2));
    else process.stderr.write(`${error.message}${error.fix ? `\n${error.fix}` : ''}\n`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}

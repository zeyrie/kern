// A Kern project: one page in a folder of its own. Starting one, turning an older page into one,
// and bringing a project's copy of the kit in step with the installed Kern before it is built.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { KernError, MARK, checkout, config, configFile, findProject, isName, kitDir, modulesDir, pagesHome, pagesIn, root, settings, show, tokensDir, version } from './paths.mjs';

const starter = path.join(root, 'starter');
export const THEME = 'relay';
export const themes = () => [THEME];
export const formats = () => fs.readdirSync(path.join(starter, 'formats')).filter((f) => f.endsWith('.mdx')).map((f) => f.slice(0, -4));

const IGNORE = ['dist/', '.kern/', '.astro/', 'node_modules'];
/** Where agents look for a project's skills: Codex, OpenCode and Cursor in the first, Claude Code in the second. */
const SKILL_DIRS = ['.agents/skills/kern', '.claude/skills/kern'];
const skillText = () => fs.readFileSync(path.join(root, 'skill', 'SKILL.md'), 'utf8');

const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};

/** What a copy was made from: every file's path, size and date. A change to any of them changes it. */
function stamp(dirs) {
  const hash = crypto.createHash('sha256').update(version);
  for (const dir of dirs) for (const file of walk(dir).sort()) {
    const s = fs.statSync(file);
    hash.update(`${path.relative(dir, file)}:${s.size}:${Math.round(s.mtimeMs)}\n`);
  }
  return hash.digest('hex').slice(0, 24);
}

/**
 * Make a project ready to build with the installed Kern: its copy of the kit and tokens (.kern/kit,
 * .kern/tokens) and its link to Kern's packages (node_modules). Cheap when nothing changed.
 * @returns {{ kit: 'current' | 'updated', modules: 'current' | 'linked' }}
 */
export function prepare(dir) {
  const result = { kit: 'current', modules: 'current' };
  const tokens = path.join(tokensDir, 'dist');
  if (!fs.existsSync(path.join(tokens, `${THEME}.css`))) throw new KernError('Kern\'s theme tokens are missing.', 'In a checkout, run: node tokens/build.mjs. In an install, reinstall Kern.');
  const kern = path.join(dir, '.kern');
  const mark = path.join(kern, 'kit.stamp');
  const now = stamp([path.join(kitDir, 'src'), tokens]);
  if (!fs.existsSync(mark) || fs.readFileSync(mark, 'utf8') !== now) {
    for (const [from, to] of [[path.join(kitDir, 'src'), path.join(kern, 'kit')], [tokens, path.join(kern, 'tokens')]]) {
      fs.rmSync(to, { recursive: true, force: true });
      fs.cpSync(from, to, { recursive: true });
    }
    fs.copyFileSync(path.join(kitDir, 'catalog.json'), path.join(kern, 'kit', 'catalog.json'));
    fs.writeFileSync(mark, now);
    result.kit = 'updated';
  }

  const link = path.join(dir, 'node_modules');
  const stat = fs.lstatSync(link, { throwIfNoEntry: false });
  if (stat && !stat.isSymbolicLink()) {
    throw new KernError(`${show(link)} is a folder of installed packages; a Kern project links to Kern's own instead.`, `If this is a page from Kern's workshop, run: kern migrate ${show(dir)}. Otherwise remove that folder.`);
  }
  if (!stat || fs.readlinkSync(link) !== modulesDir) {
    if (stat) fs.rmSync(link);
    fs.symlinkSync(modulesDir, link, 'junction');
    result.modules = 'linked';
  }
  return result;
}

/** Is the project's copy of the kit the installed one? */
export function kitCurrent(dir) {
  const mark = path.join(dir, '.kern', 'kit.stamp');
  return fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === stamp([path.join(kitDir, 'src'), path.join(tokensDir, 'dist')]);
}

/** The skill as agents find it in a project: 'current', 'outdated' or 'missing', per place. */
export function skillState(dir) {
  const text = skillText();
  return SKILL_DIRS.map((place) => {
    const file = path.join(dir, place, 'SKILL.md');
    return { place, state: !fs.existsSync(file) ? 'missing' : fs.readFileSync(file, 'utf8') === text ? 'current' : 'outdated' };
  });
}

/** The user's home, where agents look for skills that are theirs in every folder. KERN_HOME moves it (tests). */
const userHome = () => process.env.KERN_HOME || os.homedir();
const isKerns = (text) => /^---\n(?:.*\n)*?name: kern\n/.test(text);

/**
 * The skill for every folder: the same skill a project gets, in the user's own skill folders, so an agent started
 * anywhere knows Kern and can start a page. `install` writes or refreshes it, `remove` takes it away; neither
 * touches a folder that is a link or a skill that is not Kern's.
 * @returns {{ places: { place: string, state: 'current' | 'outdated' | 'missing' | 'linked' | 'other' }[], wrote: string[], removed: string[], left: string[] }}
 */
export function globalSkill({ install = false, remove = false, refresh = false } = {}) {
  const text = skillText();
  const wrote = [];
  const removed = [];
  const left = [];
  const look = (place) => {
    const folder = path.join(userHome(), place);
    const file = path.join(folder, 'SKILL.md');
    // A link is someone's own arrangement (a checkout's skill, say): it is reported and left alone.
    if (fs.lstatSync(folder, { throwIfNoEntry: false })?.isSymbolicLink()) return { folder, file, state: 'linked' };
    if (!fs.existsSync(file)) return { folder, file, state: 'missing' };
    const has = fs.readFileSync(file, 'utf8');
    return { folder, file, state: has === text ? 'current' : isKerns(has) ? 'outdated' : 'other' };
  };
  for (const place of SKILL_DIRS) {
    const { folder, file, state } = look(place);
    const name = `~/${place}`;
    if (state === 'linked' || state === 'other') {
      if (install || remove) left.push(name);
    } else if ((install && state !== 'current') || (refresh && state === 'outdated')) {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(file, text);
      wrote.push(name);
    } else if (remove && state !== 'missing') {
      fs.rmSync(file);
      if (!fs.readdirSync(folder).length) fs.rmdirSync(folder);
      removed.push(name);
    }
  }
  return { places: SKILL_DIRS.map((place) => ({ place: `~/${place}`, state: look(place).state })), wrote, removed, left };
}

/**
 * After an upgrade: bring a skill for every folder that is from another version of Kern up to this one. Only a
 * copy the user installed is rewritten; none is added. An install does this on every command; a checkout does
 * not, so that working on Kern never rewrites the user's skill (KERN_SKILL_REFRESH=1 makes it, for the tests).
 * It never fails a command: a home that cannot be written is left for `kern doctor` to report.
 * @returns {string[]} the places it rewrote
 */
export function refreshGlobalSkill() {
  if (checkout && !process.env.KERN_SKILL_REFRESH) return [];
  try {
    return globalSkill({ refresh: true }).wrote;
  } catch {
    return [];
  }
}

/** Write what an agent needs to find its way: the skill, AGENTS.md, CLAUDE.md, .gitignore. Never replaces the user's own AGENTS.md. */
function agentFiles(dir) {
  const wrote = [];
  const kept = [];
  const text = skillText();
  for (const place of SKILL_DIRS) {
    const file = path.join(dir, place, 'SKILL.md');
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    wrote.push(`${place}/SKILL.md`);
  }
  const agents = path.join(dir, 'AGENTS.md');
  const ours = fs.readFileSync(path.join(starter, 'AGENTS.md'), 'utf8');
  if (!fs.existsSync(agents)) {
    fs.writeFileSync(agents, ours);
    wrote.push('AGENTS.md');
  } else if (!fs.readFileSync(agents, 'utf8').includes('.agents/skills/kern/SKILL.md')) {
    // Theirs stays; ours is added under it once.
    fs.appendFileSync(agents, `\n${ours}`);
    wrote.push('AGENTS.md (added a section)');
  } else kept.push('AGENTS.md');
  // Claude Code reads CLAUDE.md; it points at the same instructions.
  const claude = path.join(dir, 'CLAUDE.md');
  if (!fs.existsSync(claude)) {
    fs.writeFileSync(claude, '@AGENTS.md\n');
    wrote.push('CLAUDE.md');
  } else kept.push('CLAUDE.md');
  const ignore = path.join(dir, '.gitignore');
  const had = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : '';
  const missing = IGNORE.filter((line) => !had.split('\n').some((l) => l.trim().replace(/\/$/, '') === line.replace(/\/$/, '')));
  if (missing.length) {
    fs.writeFileSync(ignore, `${had}${had && !had.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`);
    wrote.push('.gitignore');
  }
  return { wrote, kept };
}

const words = (s) => s.split(/[-_ ]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

/**
 * Start a project in a folder (made if it does not exist), or, in a folder that already is one,
 * bring its agent files up to date with the installed Kern.
 */
export function init(given, { format = 'explainer', title } = {}) {
  const home = pagesHome();
  // With a pages folder, a name is a page in it; a path (./x, /x, .) is taken as written. A folder
  // of that name here that is already a project is that project.
  const named = home && isName(given) && !fs.existsSync(path.join(path.resolve(given), MARK));
  const dir = named ? path.join(home, given) : path.resolve(given ?? '.');
  if (!given && home && !findProject(dir)) throw new KernError(`New pages go in your pages folder (${show(home)}), so a new page needs a name.`, 'Start it there with: kern init <name>. To start one in this folder instead: kern init .');
  if (fs.existsSync(path.join(dir, MARK))) {
    const files = agentFiles(dir);
    prepare(dir);
    return { dir: show(dir), created: false, ...settings(dir), wrote: files.wrote, edit: [], next: ['kern check'] };
  }
  const above = findProject(dir);
  if (above) throw new KernError(`${show(dir)} is inside the Kern project ${show(above)}.`, 'A project is one page. Start the new one in a folder of its own.');
  if (fs.existsSync(path.join(dir, 'src', 'pages', '[...lang].astro'))) throw new KernError(`${show(dir)} is a page from Kern's workshop.`, `Turn it into a project with: kern migrate${given ? ` ${given}` : ''}`);
  if (!formats().includes(format)) throw new KernError(`No format "${format}".`, `Formats: ${formats().join(', ')}.`);
  if (fs.existsSync(path.join(dir, 'src', 'content.mdx'))) throw new KernError(`${show(path.join(dir, 'src', 'content.mdx'))} already exists.`, 'Start the page in an empty folder, or move that file away first.');

  const fill = (text) => text.replaceAll('__TITLE__', JSON.stringify(title ?? words(path.basename(dir)))).replaceAll('__DATE__', new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }));
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, MARK), `${JSON.stringify({ kern: 1, theme: THEME, format }, null, 2)}\n`);
  const content = fs.readFileSync(path.join(starter, 'formats', `${format}.mdx`), 'utf8');
  fs.writeFileSync(path.join(dir, 'src', 'content.mdx'), fill(content));
  const scenes = content.includes('./scenes.ts');
  if (scenes) fs.copyFileSync(path.join(starter, 'formats', 'scenes.ts'), path.join(dir, 'src', 'scenes.ts'));
  const files = agentFiles(dir);
  prepare(dir);
  return { dir: show(dir), created: true, kern: 1, theme: THEME, format, wrote: [MARK, 'src/content.mdx', ...(scenes ? ['src/scenes.ts'] : []), ...files.wrote], edit: ['src/content.mdx', ...(scenes ? ['src/scenes.ts'] : [])], next: ['kern catalog', 'kern check'] };
}

/**
 * The pages folder: show it with the pages in it, set it, or unset it. It is the user's setting,
 * kept outside any project.
 */
export function pages(given, { unset = false } = {}) {
  if (unset || given) {
    const next = { ...config() };
    if (unset) delete next.pages;
    else {
      const dir = path.resolve(given.startsWith('~/') ? path.join(os.homedir(), given.slice(2)) : given);
      if (findProject(dir)) throw new KernError(`${show(dir)} is a Kern project; the pages folder holds projects, it is not one.`, `Use the folder above it: kern pages ${show(path.dirname(findProject(dir)))}`);
      fs.mkdirSync(dir, { recursive: true });
      next.pages = dir;
    }
    fs.mkdirSync(path.dirname(configFile()), { recursive: true });
    fs.writeFileSync(configFile(), `${JSON.stringify(next, null, 2)}\n`);
  }
  const home = pagesHome();
  const fromEnv = !!process.env.KERN_PAGES;
  const list = pagesIn(home).map((name) => {
    const dir = path.join(home, name);
    const text = fs.existsSync(path.join(dir, 'src', 'content.mdx')) ? fs.readFileSync(path.join(dir, 'src', 'content.mdx'), 'utf8') : '';
    return { name, title: text.match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1] ?? '', format: settings(dir).format ?? '' };
  });
  return { home: home ? show(home) : null, set: !!(given && !unset), unset, fromEnv, pages: list };
}

/**
 * Turn a page from Kern's workshop (a folder with its own package.json, Astro configuration and
 * route) into a project, in place. Its content is not touched.
 */
export function migrate(given) {
  const dir = path.resolve(given ?? '.');
  if (fs.existsSync(path.join(dir, MARK))) throw new KernError(`${show(dir)} is already a Kern project.`, 'Nothing to do. kern init refreshes its agent files.');
  const route = path.join(dir, 'src', 'pages', '[...lang].astro');
  if (!fs.existsSync(path.join(dir, 'src', 'content.mdx')) || !fs.existsSync(route)) throw new KernError(`${show(dir)} does not look like a Kern page (no src/content.mdx with src/pages/[...lang].astro).`, 'Give the folder of a page made with an earlier Kern.');

  const source = fs.readFileSync(route, 'utf8');
  const was = source.match(/@kern\/tokens\/([a-z-]+)\.css/)?.[1] ?? THEME;
  // The starter's route, whatever theme it was made for, is the kit's route now. One that was changed is the page's own.
  const plain = (text) => text.replace(/^\s*\/\/.*$/gm, '').replace(/@kern\/(tokens|kit\/fonts)\/[a-z-]+\.css/g, '@kern/$1/THEME.css').replace(/'\.\.\/content\*\.mdx'|'\/src\/content\*\.mdx'/g, 'CONTENT').replace(/Built with Kern[^'"]*/g, 'Built with Kern').replace(/\s+/g, ' ').trim();
  const standard = plain(source) === plain(fs.readFileSync(path.join(kitDir, 'src', 'route.astro'), 'utf8'));

  const removed = [];
  const remove = (name) => {
    const p = path.join(dir, name);
    if (!fs.lstatSync(p, { throwIfNoEntry: false })) return;
    fs.rmSync(p, { recursive: true, force: true });
    removed.push(name);
  };
  for (const name of ['package.json', 'astro.config.mjs', 'tsconfig.json', 'node_modules', '.astro', 'dist']) remove(name);
  const notes = [];
  if (standard) remove('src/pages');
  else {
    // Kept as the page's own route; only the theme files it names are brought to the one theme there is.
    fs.writeFileSync(route, source.replace(/@kern\/(tokens|kit\/fonts)\/[a-z-]+\.css/g, `@kern/$1/${THEME}.css`));
    notes.push('src/pages/[...lang].astro was changed from the starter, so it is kept as this page\'s own route. Kern\'s route is used when that folder is removed.');
  }
  if (was !== THEME) notes.push(`The page was in the ${words(was)} theme; this Kern has only ${words(THEME)}, so it is ${words(THEME)} now. Look at it again: fonts and widths differ.`);

  const format = (fs.readFileSync(path.join(dir, 'src', 'content.mdx'), 'utf8').match(/^kicker:\s*(.+)$/m)?.[1] ?? '').trim().toLowerCase();
  fs.writeFileSync(path.join(dir, MARK), `${JSON.stringify({ kern: 1, theme: THEME, format: formats().includes(format) ? format : 'explainer' }, null, 2)}\n`);
  const files = agentFiles(dir);
  prepare(dir);
  return { dir: show(dir), theme: THEME, was, removed, wrote: [MARK, ...files.wrote], notes, next: ['kern check'] };
}

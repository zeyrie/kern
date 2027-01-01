// One overview of every page in the pages folder: its cover, title and format, linked to the built
// page. It reads what each project already has (the built page in dist/, the screenshots of its
// last check) and builds nothing itself, so it is quick and shows the pages as they were last checked.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { KernError, cacheDir, pagesHome, show, tokensDir, version } from './paths.mjs';
import { pages } from './project.mjs';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const day = (file) => (fs.existsSync(file) ? fs.statSync(file).mtime.toISOString().slice(0, 10) : null);

// Token variables only, as in the kit: the gallery follows the theme, and light or dark with the system.
const CSS = `
*{box-sizing:border-box}
body{margin:0;padding:var(--space-8) var(--grid-page-padding);background:var(--color-surface-canvas);color:var(--color-text-primary);font-family:var(--font-text);font-size:var(--text-small);line-height:var(--leading-small)}
header,main{max-width:var(--grid-full);margin:0 auto}
h1{margin:0;font-family:var(--font-display);font-size:var(--text-h2);line-height:var(--leading-h2);font-weight:var(--heading-weight);letter-spacing:var(--heading-tracking)}
header p,.facts,.none{margin:var(--space-2) 0 0;color:var(--color-text-secondary);font-family:var(--font-ui);font-size:var(--text-label);line-height:var(--leading-label)}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(20rem,1fr));gap:var(--space-6);margin-top:var(--space-7)}
a.card{display:block;color:inherit;text-decoration:none;border:var(--stroke-hairline) solid var(--color-line-rule);border-radius:var(--radius-m);background:var(--color-surface-raised);overflow:hidden}
a.card:hover{border-color:var(--color-line-strong)}
a.card:focus-visible{outline:var(--stroke-rule) solid var(--color-focus-ring);outline-offset:var(--space-1)}
.cover{display:block;width:100%;aspect-ratio:16/10;object-fit:cover;object-position:top;border-bottom:var(--stroke-hairline) solid var(--color-line-rule);background:var(--color-surface-sunken)}
div.cover{display:grid;place-items:center;padding:var(--space-4);text-align:center}
.text{padding:var(--space-4)}
h2{margin:0;font-size:var(--text-body);line-height:var(--leading-body);font-weight:var(--heading-weight)}
.dark{display:none}
@media (prefers-color-scheme:dark){.dark{display:block}.dark+.light{display:none}}
@media (prefers-reduced-motion:no-preference){a.card{transition:border-color var(--duration-quick) var(--ease-out)}}
`;

/**
 * Write the gallery and say where it is.
 * @returns {{ file: string, url: string, home: string, pages: { name: string, title: string, format: string,
 *   built: boolean, cover: boolean, edited: string | null, checked: string | null }[] }}
 */
export function gallery() {
  const home = pagesHome();
  if (!home) throw new KernError('The gallery shows the pages in your pages folder, and none is set.', 'Set it: kern pages <folder>');
  const list = pages().pages.map((p) => {
    const dir = path.join(home, p.name);
    const index = path.join(dir, 'dist', 'index.html');
    const shot = (mode) => path.join(dir, '.kern', 'shots', `desktop-${mode}-01.jpg`);
    return { ...p, dir, index, light: shot('light'), dark: shot('dark'), built: fs.existsSync(index), cover: fs.existsSync(shot('light')), edited: day(path.join(dir, 'src', 'content.mdx')), checked: day(shot('light')) };
  });
  const card = (p) => {
    const todo = `kern check ${p.name}`;
    const cover = p.cover
      ? `${fs.existsSync(p.dark) ? `<img class="cover dark" src="${esc(pathToFileURL(p.dark).href)}" alt="" loading="lazy">` : ''}<img class="cover light" src="${esc(pathToFileURL(p.light).href)}" alt="" loading="lazy">`
      : `<div class="cover none">No screenshot yet: ${esc(todo)}</div>`;
    const facts = [p.name, p.format, p.edited && `edited ${p.edited}`, p.checked ? `checked ${p.checked}` : 'not checked', !p.built && `not built: ${todo}`].filter(Boolean);
    const inner = `${cover}<div class="text"><h2>${esc(p.title || p.name)}</h2><p class="facts">${facts.map(esc).join(' · ')}</p></div>`;
    return p.built ? `<a class="card" href="${esc(pathToFileURL(p.index).href)}">${inner}</a>` : `<a class="card" aria-disabled="true">${inner}</a>`;
  };
  const tokens = fs.readFileSync(path.join(tokensDir, 'dist', 'relay.css'), 'utf8');
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kern pages</title>
<style>${tokens}${CSS}</style>
<header><h1>Pages</h1><p>${esc(show(home))} · ${list.length} page${list.length === 1 ? '' : 's'} · as last built and checked · Kern ${esc(version)}</p></header>
<main>
${list.map(card).join('\n')}
</main>
</html>
`;
  const file = path.join(cacheDir, 'gallery', 'index.html');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  return { file, url: pathToFileURL(file).href, home: show(home), pages: list.map(({ name, title, format, built, cover, edited, checked }) => ({ name, title, format, built, cover, edited, checked })) };
}

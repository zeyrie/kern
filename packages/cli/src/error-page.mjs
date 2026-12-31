// The page `kern serve` shows in the browser while a build is failing: what went wrong, where,
// and the lines around it. It reloads itself when the next build succeeds.
import fs from 'node:fs';

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Pick the message and the place out of a build's output. */
export function readError(output) {
  const lines = output.split('\n');
  const at = lines.findIndex((l) => l.includes('[ERROR]'));
  const rest = at < 0 ? lines : lines.slice(at + 1);
  const end = rest.findIndex((l) => /^\s*(Location|Stack trace|Hint):/.test(l));
  const message = (end < 0 ? rest : rest.slice(0, end)).map((l) => l.trim()).filter(Boolean).join('\n') || lines.slice(-6).join('\n');
  const place = output.match(/Location:\s*\n\s*(\/[^\n:]+):(\d+)(?::(\d+))?/) ?? output.match(/(\/[^\s:]+\.(?:mdx|astro|tsx?|mjs|css|json)):(\d+)(?::(\d+))?/);
  const hint = output.match(/Hint:\s*\n\s*([^\n]+)/)?.[1];
  return { message, hint, file: place?.[1], line: place ? Number(place[2]) : undefined, column: place?.[3] ? Number(place[3]) : undefined };
}

/** @param {{ output: string, fix?: string, files?: string[], root: string }} failure */
export function errorPage({ output, fix, files = [], root }) {
  const { message, hint, file, line } = readError(output);
  let excerpt = '';
  if (file && line && fs.existsSync(file)) {
    const source = fs.readFileSync(file, 'utf8').split('\n');
    const from = Math.max(0, line - 4);
    excerpt = source.slice(from, line + 3).map((text, i) => {
      const n = from + i + 1;
      return `<div${n === line ? ' class="hit"' : ''}><i>${n}</i>${esc(text) || ' '}</div>`;
    }).join('');
  }
  const where = file ? `${file.startsWith(root) ? file.slice(root.length + 1) : file}${line ? `:${line}` : ''}` : '';
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Build failed — kern serve</title>
<style>
  :root { --bg: #fbfaf7; --ink: #1b1b1a; --dim: #6b6a66; --rule: #dedbd3; --panel: #f2f0ea; --bad: #b3261e; --hit: #fbe9e6; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0f1113; --ink: #ecebe7; --dim: #9a9892; --rule: #2a2d31; --panel: #171a1d; --bad: #ff8a7a; --hit: #3a1d1a; } }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 8vh 6vw; background: var(--bg); color: var(--ink); font: 16px/1.55 ui-sans-serif, system-ui, sans-serif; }
  main { max-width: 56rem; margin: 0 auto; }
  .tag, .where, pre, .code { font-family: ui-monospace, "SF Mono", Menlo, monospace; }
  .tag { margin: 0; color: var(--bad); font-size: 12px; letter-spacing: .08em; text-transform: uppercase; }
  h1 { margin: .5rem 0 1rem; font-size: 1.6rem; line-height: 1.3; font-weight: 600; white-space: pre-wrap; overflow-wrap: anywhere; }
  .where { margin: 0 0 1.5rem; color: var(--dim); font-size: 14px; }
  .code { margin: 0 0 1.5rem; border: 1px solid var(--rule); background: var(--panel); font-size: 13.5px; line-height: 1.7; overflow-x: auto; }
  .code div { padding: 0 1rem 0 0; white-space: pre; }
  .code i { display: inline-block; width: 3.5rem; padding-right: 1rem; color: var(--dim); font-style: normal; text-align: right; user-select: none; }
  .code .hit { background: var(--hit); box-shadow: inset 2px 0 var(--bad); }
  p { margin: 0 0 1rem; }
  .dim { color: var(--dim); }
  details { margin-top: 2rem; border-top: 1px solid var(--rule); padding-top: 1rem; }
  summary { cursor: pointer; color: var(--dim); font-size: 14px; }
  pre { margin: 1rem 0 0; color: var(--dim); font-size: 12.5px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
<main>
  <p class="tag">Build failed</p>
  <h1>${esc(message)}</h1>
  ${where ? `<p class="where">${esc(where)}</p>` : ''}
  ${excerpt ? `<div class="code">${excerpt}</div>` : ''}
  ${hint ? `<p>${esc(hint)}</p>` : ''}
  ${fix ? `<p>${esc(fix)}</p>` : ''}
  <p class="dim">${files.length ? `After a change to ${esc(files.join(', '))}. ` : ''}Save a fix and this page reloads.</p>
  <details><summary>Full build output</summary><pre>${esc(output)}</pre></details>
</main>
</body>
</html>`;
}

// A very small highlighter: enough for a line of code or a shell command in a figure.
// Trace and Scene share it; CodeBlock highlights whole files at build time instead.

const KEYWORDS = new Set('const let var return if else await async function import from export for while of in new class type try catch throw'.split(' '));
const TOKEN = /(\/\/.*$|#\s.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|((?<=\s)--?[a-zA-Z][\w-]*)|(\b\d[\d._]*\b)|([A-Za-z_$][\w$]*)(?=\()|([A-Za-z_$][\w$]*)/g;

const SHELL = /^\s*(\.\/|\$ |npx |npm |pnpm |git |cd |curl |node )/;

/** `extra` adds keywords, for a language that is not JavaScript or a shell. */
export function tokens(text: string, extra?: Set<string>): { text: string; kind?: string }[] {
  const out: { text: string; kind?: string }[] = [];
  // A command line has flags, strings and comments, but its words are not keywords.
  const shell = SHELL.test(text);
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    const kind = m[1] ? 'comment' : m[2] ? 'string' : m[3] ? 'constant' : m[4] ? 'constant' : shell ? undefined : m[5] ? 'function' : KEYWORDS.has(m[6]) || extra?.has(m[6]) ? 'keyword' : undefined;
    out.push({ text: m[0], kind });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

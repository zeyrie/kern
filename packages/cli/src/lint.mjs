// Token lint: finds values that bypass the theme tokens. Works on text, line by line, so it is
// deliberately conservative: it only flags declarations it can read with confidence.
// In the kit these are errors. In a page they are warnings: a page is free to design.
import fs from 'node:fs';
import path from 'node:path';
import { kitDir, rel } from './paths.mjs';

const EXT = new Set(['.css', '.astro', '.tsx', '.jsx', '.ts', '.mdx']);
const NAMED = 'white|black|red|green|blue|yellow|orange|purple|pink|gray|grey|silver|gold|navy|teal';
const COLOR_FN = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\(/;
const HEX = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/;
const COLOR_PROP = /(?:^|[\s;{"'`(])(?:color|background(?:-color)?|fill|stroke|border(?:-[a-z]+)*|outline(?:-color)?|box-shadow|text-decoration-color|caret-color|accent-color)\s*:/i;
const NAMED_VALUE = new RegExp(`:\\s*(?:${NAMED})\\s*(?:[;}"'\`]|$)`, 'i');
const DECL = /(?:^|[\s;{"'`])([a-z-]+)\s*:\s*([^;{}"'`]+?)\s*(?:[;"'`]|$)/gi;
const SPACING = /^(?:margin|padding|gap|row-gap|column-gap|inset|top|right|bottom|left|border-radius)(?:-[a-z]+)*$/;
const STYLE_HINT = /style|color|background|fill|stroke|border/i;

function* files(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(p);
    else if (EXT.has(path.extname(entry.name))) yield p;
  }
}

/** Lines that are CSS: all of a .css file, and `<style>` blocks elsewhere. */
function cssLines(file, lines) {
  if (file.endsWith('.css')) return lines.map(() => true);
  let inside = false;
  return lines.map((line) => {
    if (/<style[\s>]/.test(line)) inside = true;
    const now = inside;
    if (/<\/style>/.test(line)) inside = false;
    return now;
  });
}

/**
 * @param {string[]} dirs directories to scan
 * @returns {{ rule: string, severity: 'error' | 'warning', message: string, file: string, line: number, fix: string }[]}
 */
export function lint(dirs) {
  const issues = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const file of files(dir)) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      // The kit must use tokens: a literal there is an error. A page may style what it needs, so
      // there the same finding is advice: a literal does not follow the theme or dark mode.
      const page = !file.startsWith(kitDir + path.sep);
      const advise = (kitFix) => (page ? `${kitFix} A literal value does not follow the theme or dark mode; keep it only if that is intended.` : kitFix);
      const error = page ? 'warning' : 'error';
      const isCss = cssLines(file, lines);
      let inComment = false;
      let inSample = false; // a fenced block or a code={`…`} prop: code being shown, not styling
      const mdx = file.endsWith('.mdx');
      lines.forEach((raw, i) => {
        let line = raw;
        if (mdx) {
          if (inSample) {
            if (/^\s*(```|~~~)/.test(line) || /`\s*\}/.test(line)) inSample = false;
            return;
          }
          if (/^\s*(```|~~~)/.test(line)) return void (inSample = true);
          const open = line.search(/=\{\s*`/);
          if (open >= 0 && !/`\s*\}/.test(line.slice(open + 3))) {
            inSample = true;
            line = line.slice(0, open);
          }
          line = line.replace(/`[^`]*`/g, '');
        }
        // Drop CSS comments so prose in them is not read as code.
        if (inComment) {
          if (!line.includes('*/')) return;
          line = line.slice(line.indexOf('*/') + 2);
          inComment = false;
        }
        line = line.replace(/\/\*.*?\*\//g, '');
        if (line.includes('/*')) {
          inComment = true;
          line = line.slice(0, line.indexOf('/*'));
        }
        if (/^\s*\/\//.test(line)) return;
        const at = { file: rel(file), line: i + 1 };
        const styled = isCss[i] || /style\s*=/.test(line);

        // Colours. Outside CSS, only lines that look like styling are read, so a "#beef"
        // in prose or a link to "#added" is left alone.
        if ((isCss[i] || STYLE_HINT.test(line)) && !/^\s*@import/.test(line)) {
          const hex = line.match(HEX);
          if (hex && (isCss[i] || COLOR_PROP.test(line) || /style/.test(line))) {
            issues.push({ rule: 'tokens/color', severity: error, message: `Colour literal ${hex[0]}.`, ...at, fix: advise('Use a colour token, e.g. var(--color-text-secondary). List them in tokens/dist/<theme>.css.') });
          } else if (styled && COLOR_FN.test(line) && !/var\(/.test(line.split(COLOR_FN)[1] ?? '')) {
            issues.push({ rule: 'tokens/color', severity: error, message: 'Colour function with literal values.', ...at, fix: advise('Use a colour token (var(--color-…)).') });
          } else if (styled && COLOR_PROP.test(line) && NAMED_VALUE.test(line)) {
            issues.push({ rule: 'tokens/color', severity: error, message: 'Named colour.', ...at, fix: advise('Use a colour token (var(--color-…)).') });
          }
        }

        if (!styled) return;
        for (const [, prop, value] of line.matchAll(DECL)) {
          const p = prop.toLowerCase();
          if (value.includes('var(') || /^(?:inherit|initial|unset|revert|normal|none|auto|0)$/.test(value)) continue;
          if (p === 'font-family' || p === 'font') {
            issues.push({ rule: 'tokens/font', severity: error, message: `Font set directly: ${p}: ${value}.`, ...at, fix: advise('Use var(--font-text), var(--font-display), var(--font-ui) or var(--font-mono).') });
          } else if (p === 'font-size' && !/^[\d.]+em$/.test(value)) {
            issues.push({ rule: 'tokens/type', severity: error, message: `Font size set directly: ${value}.`, ...at, fix: advise('Use a type token: var(--text-label|small|body|lead|h3|h2|h1|display|code).') });
          } else if (p === 'line-height' && /\d(?:px|rem)$/.test(value)) {
            issues.push({ rule: 'tokens/type', severity: error, message: `Line height set directly: ${value}.`, ...at, fix: advise('Use the matching var(--leading-…) token.') });
          } else if (SPACING.test(p) && /(?:^|\s)-?(?:[2-9]|\d{2,})(?:\.\d+)?px\b/.test(value)) {
            issues.push({ rule: 'tokens/space', severity: 'warning', message: `Raw spacing: ${p}: ${value}.`, ...at, fix: advise('Use var(--space-1) … var(--space-10) (4 to 128 px), or var(--radius-s|m).') });
          }
        }
      });
    }
  }
  return issues;
}

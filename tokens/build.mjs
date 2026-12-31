// Builds theme tokens from foundation.json + themes/*.json.
// Colours are derived in OKLCH: each role names a contrast ratio against the canvas, and the
// lightness that meets it is solved for. Output: dist/<theme>.css and dist/<theme>.json.
// No dependencies. Run: node tokens/build.mjs
// With two folders, `node tokens/build.mjs <seeds> <out>`, it builds the seeds in one into the other:
// used to try out candidate themes without adding them to themes/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => JSON.parse(fs.readFileSync(path.join(dir, p), 'utf8'));
const foundation = read('foundation.json');
const [from = path.join(dir, 'themes'), to = path.join(dir, 'dist')] = process.argv.slice(2).map((p) => path.resolve(p));

// ---- colour maths -------------------------------------------------------------------------
function oklchToLinear({ l, c, h }) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}
const inGamut = (rgb) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);

// Keep lightness and hue; lower chroma until the colour fits sRGB.
function fit(color) {
  if (inGamut(oklchToLinear(color))) return color;
  let lo = 0;
  let hi = color.c;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToLinear({ ...color, c: mid }))) lo = mid;
    else hi = mid;
  }
  return { ...color, c: lo };
}
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const luminance = (color) => {
  const [r, g, b] = oklchToLinear(fit(color)).map(clamp01);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const encode = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const hex = (color) =>
  '#' +
  oklchToLinear(fit(color))
    .map((v) => Math.round(encode(clamp01(v)) * 255).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// Find the lightness (darker than the surface in light mode, lighter in dark mode) whose
// contrast against `canvas` is `target`. Contrast is monotonic in lightness on each side.
// Callers pass the worst-case surface, so the ratio holds on every surface text can sit on.
function solve({ h, c }, canvas, target, mode) {
  const canvasLum = luminance(canvas);
  let lo = mode === 'light' ? 0 : canvas.l;
  let hi = mode === 'light' ? canvas.l : 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const enough = ratio(luminance({ l: mid, c, h }), canvasLum) >= target;
    if (mode === 'light') enough ? (lo = mid) : (hi = mid);
    else enough ? (hi = mid) : (lo = mid);
  }
  // Take the side that meets the target.
  return fit({ l: mode === 'light' ? lo : hi, c, h });
}

// ---- theme build --------------------------------------------------------------------------
function colors(theme, mode) {
  const f = foundation.color;
  // A theme may name a second accent, the signal, for what is happening in a figure; without
  // one the signal is the accent.
  const t = { ...theme.color, signal: theme.color.signal ?? theme.color.accent };
  const canvas = t.canvas[mode];
  const sign = mode === 'light' ? 1 : -1;
  const seed = (spec) => {
    if (spec.from) return { h: t[spec.from].h, c: t[spec.from].c * (spec.chroma ?? 1) };
    return { h: spec.hue, c: spec.chroma };
  };
  const out = { 'surface/canvas': canvas };
  // Raised is lighter and sunken darker in both modes.
  for (const [name, s] of Object.entries(f.surface)) {
    out[`surface/${name}`] = fit({ l: clamp01(canvas.l + s.dl), c: canvas.c * s.chroma, h: canvas.h });
  }
  // The surface with the least contrast against text: the darkest one in light mode, the
  // lightest in dark mode. Soft tints are the furthest from the canvas, so they set it.
  const reach = Math.max(Math.abs(f.soft.dl), ...Object.values(f.surface).map((s) => Math.abs(s.dl)));
  const worst = { ...canvas, l: clamp01(canvas.l - reach * sign) };
  const solveOn = (color, target) => solve(color, worst, target, mode);
  for (const [name, spec] of Object.entries(f.contrast)) out[name] = solveOn(seed(spec), spec.ratio);
  const soft = (h) => fit({ l: clamp01(canvas.l + f.soft.dl * sign), c: f.soft.chroma, h });
  out['accent/soft'] = soft(t.accent.h);
  out['signal/soft'] = soft(t.signal.h);
  for (const [name, h] of Object.entries(f.status.hues)) {
    out[`status/${name}`] = solveOn({ h, c: f.status.chroma }, f.status.ink);
    out[`status/${name}-soft`] = soft(h);
  }
  f.data.hues.forEach((h, i) => {
    out[`data/${i + 1}`] = solveOn({ h, c: f.data.chroma }, f.data.ratio[mode]);
  });
  for (const [name, spec] of Object.entries(f.syntax)) out[`syntax/${name}`] = solveOn(seed(spec), spec.ratio);
  // A marked code line carries syntax colours, so it is no further from the canvas than the
  // surface those were solved against.
  const markL = mode === 'light' ? Math.max(f.mark[mode].l, worst.l) : Math.min(f.mark[mode].l, worst.l);
  out['mark/highlight'] = fit({ l: markL, c: f.mark[mode].c, h: f.mark.hue });
  out['code/background'] = out['surface/sunken'];
  return out;
}

// `compact` is the small-screen scale: a smaller base, and the largest roles moved down a step
// or two so headings fit a narrow column.
function typeScale(theme, compact = false) {
  const c = foundation.type.compact;
  const r = theme.type.ratio;
  const base = theme.type.base * (compact ? c.baseScale : 1);
  const unit = foundation.type.leadingUnit;
  const out = {};
  for (const [role, full] of Object.entries(foundation.type.steps)) {
    const step = compact ? (c.steps[role] ?? full) : full;
    const size = Math.round(base * r ** step * 2) / 2; // half-pixel precision
    const leading = Math.round((size * foundation.type.leading[role]) / unit) * unit;
    out[role] = { size, leading };
  }
  // Code is set in the mono, which looks larger than the text face at the same size.
  const code = Math.round(out.small.size * foundation.type.monoScale * 2) / 2;
  out.code = { size: code, leading: out.small.leading };
  return out;
}

const rem = (px) => `${+(px / 16).toFixed(4)}rem`;
const cssName = (role) => role.replace('/', '-');
const kebab = (s) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

function css(theme, light, dark, type, compact) {
  const vars = (c) => Object.entries(c).map(([k, v]) => `  --color-${cssName(k)}: ${hex(v)};`).join('\n');
  const lines = [];
  for (const [k, v] of Object.entries(theme.fonts)) lines.push(`  --font-${k}: ${foundation.fontStacks[v] ?? `"${v}"`};`);
  // Running prose on a wide page: justified and hyphenated (a serif at a long measure carries it),
  // or ragged right (a sans shows the uneven word spaces justifying makes).
  const justify = theme.type.justify ?? false;
  lines.push(`  --prose-align: ${justify ? 'justify' : 'start'};`, `  --prose-hyphens: ${justify ? 'auto' : 'manual'};`, `  --prose-wrap: ${justify ? 'wrap' : 'pretty'};`);
  // Weight and letter-spacing (in em) for the display, heading, stat and UI label voices.
  for (const [k, v] of Object.entries(theme.type.voice)) lines.push(`  --${k}-weight: ${v.weight};`, `  --${k}-tracking: ${v.tracking}em;`);
  for (const [k, v] of Object.entries(type)) {
    lines.push(`  --text-${k}: ${rem(v.size)};`, `  --leading-${k}: ${rem(v.leading)};`);
  }
  foundation.space.forEach((v, i) => lines.push(`  --space-${i + 1}: ${rem(v)};`));
  for (const [k, v] of Object.entries(foundation.grid)) lines.push(`  --grid-${kebab(k)}: ${rem(v)};`);
  for (const [k, v] of Object.entries(theme.radius)) lines.push(`  --radius-${k}: ${rem(v)};`);
  for (const [k, v] of Object.entries(foundation.stroke)) lines.push(`  --stroke-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(foundation.motion.duration)) lines.push(`  --duration-${k}: ${v}ms;`);
  for (const [k, v] of Object.entries(foundation.motion.ease)) lines.push(`  --ease-${k}: ${v};`);
  return [
    `/* Generated by tokens/build.mjs from themes/${theme.name.toLowerCase()}.json. Do not edit. */`,
    `:root {\n${lines.join('\n')}\n}`,
    `:root, [data-mode="light"] {\n  color-scheme: light;\n${vars(light)}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-mode="light"]) {\n    color-scheme: dark;\n${vars(dark).replace(/^/gm, '  ')}\n  }\n}`,
    `[data-mode="dark"] {\n  color-scheme: dark;\n${vars(dark)}\n}`,
    `@media (max-width: ${rem(foundation.type.compact.below)}) {\n  :root {\n${Object.entries(compact)
      .map(([k, v]) => `    --text-${k}: ${rem(v.size)};\n    --leading-${k}: ${rem(v.leading)};`)
      .join('\n')}\n  }\n}`,
    '',
  ].join('\n\n');
}

// ---- checks -------------------------------------------------------------------------------
// Every colour used for text must reach AA (4.5) and every graphic 3.0 on every surface it can
// sit on: canvas, raised, sunken, the soft tints and the code highlight.
function check(name, mode, c) {
  const problems = [];
  const text = Object.keys(c).filter((k) => /^(text|syntax|accent\/ink|signal\/ink|status\/[a-z]+$)/.test(k));
  const graphic = Object.keys(c).filter((k) => /^(data|line\/strong|accent\/line|signal\/line|focus)/.test(k));
  for (const surface of Object.keys(c).filter((k) => k.startsWith('surface/') || k.endsWith('soft') || k === 'mark/highlight')) {
    const bg = luminance(c[surface]);
    for (const k of text) {
      const r = ratio(luminance(c[k]), bg);
      if (r < 4.5) problems.push(`${name}/${mode} ${k} on ${surface}: ${r.toFixed(2)} < 4.5`);
    }
    for (const k of graphic) {
      const r = ratio(luminance(c[k]), bg);
      if (r < 3) problems.push(`${name}/${mode} ${k} on ${surface}: ${r.toFixed(2)} < 3`);
    }
  }
  return problems;
}

fs.mkdirSync(to, { recursive: true });
const problems = [];
for (const file of fs.readdirSync(from).filter((f) => f.endsWith('.json'))) {
  const theme = JSON.parse(fs.readFileSync(path.join(from, file), 'utf8'));
  const light = colors(theme, 'light');
  const dark = colors(theme, 'dark');
  const type = typeScale(theme);
  const compact = typeScale(theme, true);
  problems.push(...check(theme.name, 'light', light), ...check(theme.name, 'dark', dark));
  const slug = file.replace('.json', '');
  const toHex = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, hex(v)]));
  fs.writeFileSync(path.join(to, `${slug}.css`), css(theme, light, dark, type, compact));
  fs.writeFileSync(
    path.join(to, `${slug}.json`),
    JSON.stringify(
      { name: theme.name, fonts: theme.fonts, type, typeCompact: compact, radius: theme.radius, space: foundation.space, grid: foundation.grid, color: { light: toHex(light), dark: toHex(dark) } },
      null,
      2,
    ) + '\n',
  );
  console.log(`${theme.name}: ${Object.keys(light).length} colour roles x 2 modes, ${Object.keys(type).length} type roles`);
}
if (problems.length) {
  console.error(`\n${problems.length} contrast problem(s):\n` + problems.join('\n'));
  process.exit(1);
}
console.log('Contrast checks passed.');

// The token lint, on small fixtures. Fast; no build or browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lint } from '../src/lint.mjs';

function rules(name, text) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kern-lint-'));
  fs.writeFileSync(path.join(dir, name), text);
  try {
    return lint([dir]).map((i) => `${i.rule}:${i.line}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('flags colour literals in CSS', () => {
  assert.deepEqual(rules('a.css', '.a {\n  color: #ff0000;\n  background: rgb(0 0 0);\n  border-color: red;\n}\n'), ['tokens/color:2', 'tokens/color:3', 'tokens/color:4']);
});

test('accepts token variables, including inside colour functions', () => {
  assert.deepEqual(rules('a.css', '.a {\n  color: var(--color-text-primary);\n  background: color-mix(in oklch, var(--color-accent-ink) 20%, transparent);\n  margin: var(--space-4) 0;\n}\n'), []);
});

test('flags fonts and type sizes set directly, but not em-relative sizes', () => {
  assert.deepEqual(rules('a.css', '.a {\n  font-family: Arial;\n  font-size: 14px;\n  line-height: 20px;\n  font-size: 0.8em;\n}\n'), ['tokens/font:2', 'tokens/type:3', 'tokens/type:4']);
});

test('raw spacing is a warning; hairlines and zero are fine', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kern-lint-'));
  fs.writeFileSync(path.join(dir, 'a.css'), '.a {\n  padding: 13px;\n  margin: 0;\n  top: 1px;\n}\n');
  const issues = lint([dir]);
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(issues.length, 1);
  assert.equal(issues[0].severity, 'warning');
  assert.equal(issues[0].rule, 'tokens/space');
});

test('ignores CSS comments', () => {
  assert.deepEqual(rules('a.css', '/* color: #fff; */\n.a {\n  /* was\n  font-size: 12px;\n  */\n  margin: 0;\n}\n'), []);
});

test('reads inline styles in MDX and reports the line', () => {
  assert.deepEqual(rules('a.mdx', 'Prose.\n\n<p style="color: #f00; font-size: 9px">x</p>\n'), ['tokens/color:3', 'tokens/type:3']);
});

test('leaves prose alone: anchors, issue numbers, code samples and words like "red"', () => {
  const text = ['See [the section](#added) and issue #123456.', 'The button was red: nobody liked it.', 'Costs: 12px of patience.', '`color: #fff` in backticks is still prose here.'].join('\n\n');
  assert.deepEqual(rules('a.mdx', text + '\n'), []);
});

test('reads <style> blocks in .astro files', () => {
  assert.deepEqual(rules('A.astro', '---\nconst a = "#fff";\n---\n<div />\n<style>\n  div { color: #123456; }\n</style>\n'), ['tokens/color:6']);
});

test('code being shown in MDX is not linted: fenced blocks and code props', () => {
  const text = ['```css', '.a { color: #fff; font-size: 12px; }', '```', '', '<CodeBlock', '  lang="css"', '  code={`', '.a { color: #000; }', '`}', '/>', '', '<p style="color: #abc">after</p>'].join('\n');
  assert.deepEqual(rules('a.mdx', text + '\n'), ['tokens/color:12']);
});

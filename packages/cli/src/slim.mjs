// Makes a built page smaller to download without changing how it looks.
//
// Fonts: each font file is cut down to the characters the page can show. A theme's font files
// hold whole scripts (all of Latin, with every weight and optical size); a page uses a hundred or
// so of those characters. The characters are collected generously: everything that appears in
// the page's HTML, scripts and styles, in both cases (styles turn text into capitals), plus all
// of printable ASCII, so text a figure makes while running, or a reader types, is covered. Every
// layout feature and variable axis is kept. A character outside that set (an accented letter
// typed into a search box) is drawn in the fallback font. Narrowing a variable font's weight axis
// to the weights in use was tried and saves a little more, but it moves pixels, so it is not done.
//
// Images: PNGs are packed again at the strongest lossless setting. Images written in Markdown or
// passed to Astro's <Image> were already resized and converted by the build.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.prerender') continue;
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};

/** Every character the built page can show. */
export function characters(files) {
  const set = new Set();
  const add = (text) => {
    for (const ch of text) {
      set.add(ch);
      for (const other of ch.toUpperCase() + ch.toLowerCase()) set.add(other);
    }
  };
  for (let code = 0x20; code < 0x7f; code++) set.add(String.fromCodePoint(code));
  set.add('\u00a0');
  const point = (hex) => {
    const code = parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  };
  for (const file of files) {
    if (!/\.(html|js|css)$/.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    add(text);
    // Characters written as escapes: &#x2014; and &#8212; in HTML, \u2014 and \u{1F600} in scripts, \2014 in styles.
    add(text.replace(/&#x([0-9a-f]+);|&#(\d+);|\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})|\\([0-9a-f]{2,6})/gi, (_, a, b, c, d, e) => (b ? point(Number(b).toString(16)) : point(a ?? c ?? d ?? e))));
  }
  return [...set].sort().join('');
}

/**
 * @param {string} dist the built page
 * @param {{ cache?: string, from?: string }} [options] `cache`: a folder that keeps cut fonts between builds;
 *   `from`: where the page's own packages are (for its image library)
 * @returns {Promise<{ fonts: { files: number, before: number, after: number }, images: { files: number, before: number, after: number } }>}
 */
export async function slim(dist, { cache, from } = {}) {
  const files = walk(dist);
  const fonts = { files: 0, before: 0, after: 0 };
  const images = { files: 0, before: 0, after: 0 };
  const swap = (file, was, now, tally) => {
    tally.files++;
    tally.before += was.length;
    tally.after += Math.min(was.length, now.length);
    if (now.length < was.length) fs.writeFileSync(file, now);
  };

  const woff = files.filter((f) => f.endsWith('.woff2'));
  if (woff.length) {
    const text = characters(files);
    const subsetFont = require('subset-font');
    if (cache) fs.mkdirSync(cache, { recursive: true });
    for (const file of woff) {
      const was = fs.readFileSync(file);
      const kept = cache && path.join(cache, `${crypto.createHash('sha256').update(was).update(text).digest('hex').slice(0, 32)}.woff2`);
      let now;
      if (kept && fs.existsSync(kept)) now = fs.readFileSync(kept);
      else {
        // A font the library cannot read is left as it is.
        now = await subsetFont(was, text, { targetFormat: 'woff2' }).catch(() => was);
        if (kept) fs.writeFileSync(kept, now);
      }
      swap(file, was, now, fonts);
    }
  }

  const png = files.filter((f) => f.endsWith('.png'));
  if (png.length) {
    let sharp;
    try {
      // The image library comes with Astro, in the page's own packages.
      sharp = createRequire(path.join(fs.realpathSync(path.join(from ?? dist, 'node_modules', 'astro')), 'package.json'))('sharp');
    } catch {
      // No image library with this page: its images stay as built.
    }
    if (sharp) for (const file of png) {
      const was = fs.readFileSync(file);
      const now = await sharp(was, { animated: true }).png({ compressionLevel: 9, effort: 10, palette: false }).toBuffer().catch(() => was);
      swap(file, was, now, images);
    }
  }
  return { fonts, images };
}

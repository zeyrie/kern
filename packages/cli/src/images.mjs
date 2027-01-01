// The image library (sharp) that comes with Astro, in Kern's own packages.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { modulesDir } from './paths.mjs';

/** The sharp function, or null when it can't be loaded. */
export function loadSharp(modules = modulesDir) {
  try {
    return createRequire(path.join(fs.realpathSync(path.join(modules, 'astro')), 'package.json'))('sharp');
  } catch {
    return null;
  }
}

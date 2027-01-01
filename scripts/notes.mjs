// The release notes of one version, from CHANGELOG.md: `node scripts/notes.mjs 0.1.7`. Exits 1 when
// the version has no section, so a release without notes is not made.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function notes(version) {
  const text = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  const sections = text.split(/^## /m).slice(1);
  const section = sections.find((s) => s.split('\n')[0].trim() === version);
  return section ? section.slice(section.indexOf('\n')).trim() : null;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = (process.argv[2] ?? JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version).replace(/^v/, '');
  const found = notes(version);
  if (!found) {
    process.stderr.write(`CHANGELOG.md has no section "## ${version}". Write the release notes before releasing.\n`);
    process.exit(1);
  }
  process.stdout.write(`${found}\n`);
}

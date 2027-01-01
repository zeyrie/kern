// Makes a release: the tarball Homebrew installs, proven by installing it into an empty prefix and
// making a page with it in a folder outside this repository, and the formula that points at it.
// Nothing is uploaded: the last lines say what to run to publish.
//
//   node scripts/release.mjs            pack, test, write packaging/kern.rb
//   node scripts/release.mjs --lock     first pin every package the install will fetch (npm-shrinkwrap.json)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const run = (cmd, args, options = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], ...options });
const say = (text) => process.stdout.write(`${text}\n`);
const work = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kern-release-')));

try {
  if (process.argv.includes('--lock')) {
    // npm decides what an install fetches; pin that, so every install is the tested one.
    const lock = path.join(work, 'lock');
    fs.mkdirSync(lock);
    fs.copyFileSync(path.join(root, 'package.json'), path.join(lock, 'package.json'));
    run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--omit=dev'], { cwd: lock });
    run('npm', ['shrinkwrap'], { cwd: lock });
    fs.copyFileSync(path.join(lock, 'npm-shrinkwrap.json'), path.join(root, 'npm-shrinkwrap.json'));
    say('Pinned: npm-shrinkwrap.json');
  }
  if (!fs.existsSync(path.join(root, 'npm-shrinkwrap.json'))) throw new Error('No npm-shrinkwrap.json. Run: node scripts/release.mjs --lock');

  // The tokens are built, not committed; `files` in package.json decides what goes in.
  run('node', [path.join(root, 'tokens', 'build.mjs')]);
  const packed = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', work], { cwd: root }))[0];
  const tarball = path.join(work, packed.filename);
  const sha = crypto.createHash('sha256').update(fs.readFileSync(tarball)).digest('hex');
  say(`Packed ${packed.filename}: ${packed.files.length} files, ${Math.round(packed.size / 1000)} KB`);
  const stray = packed.files.map((f) => f.path).filter((f) => /^(pages|PLAN|AGENTS|scripts|packaging)|\/test\//.test(f));
  if (!packed.files.some((f) => f.path === 'npm-shrinkwrap.json')) throw new Error('The package lacks npm-shrinkwrap.json, so an install would not be the tested one.');
  if (stray.length) throw new Error(`The package holds files of the workshop: ${stray.slice(0, 5).join(', ')}`);

  // An empty prefix is a machine that has never seen Kern.
  const prefix = path.join(work, 'prefix');
  run('npm', ['install', '--global', '--prefix', prefix, '--no-audit', '--no-fund', tarball]);
  const kern = path.join(prefix, 'bin', 'kern');
  const page = path.join(work, 'a page');
  const k = (...args) => run(kern, args, { cwd: page });
  fs.mkdirSync(page);
  if (run(kern, ['--version']).trim() !== pkg.version) throw new Error('The installed kern reports another version.');
  k('init', '--format', 'explainer', '--title', 'Installed');
  const doctor = JSON.parse(k('doctor', '--json'));
  if (!doctor.ok) throw new Error(`doctor: ${JSON.stringify(doctor.checks.filter((c) => c.state === 'blocked'))}`);
  const check = JSON.parse(k('check', '--draft', '--json'));
  if (!check.ok) throw new Error(`check failed: ${JSON.stringify(check.issues.filter((i) => i.severity === 'error').map((i) => `${i.rule}: ${i.message}`))}`);
  if (!fs.existsSync(path.join(page, 'dist', 'index.html'))) throw new Error('No page was built.');
  say(`Installed into an empty prefix and made a page with it: check passed${check.looked ? ', looked at in a browser' : ' (no browser here, so it was not looked at)'}.`);

  const release = path.join(root, 'packaging');
  fs.mkdirSync(release, { recursive: true });
  fs.copyFileSync(tarball, path.join(release, packed.filename));
  fs.writeFileSync(
    path.join(release, 'kern.rb'),
    `class Kern < Formula
  desc "Designed, interactive web pages from your content, written by AI agents"
  homepage "https://github.com/zeyrie/kern"
  url "https://github.com/zeyrie/kern/releases/download/v${pkg.version}/${packed.filename}"
  sha256 "${sha}"${pkg.license ? `\n  license "${pkg.license}"` : ''}

  depends_on "node"

  def install
    system "npm", "install", *std_npm_args
    bin.install_symlink libexec.glob("bin/*")
    man1.install libexec/"lib/node_modules/kern/man/kern.1"
  end

  def caveats
    <<~EOS
      Make a page:
        mkdir my-page && cd my-page
        kern init --format explainer      (or essay, report, guide)
      Put your notes in the folder, open it in your AI agent (OpenCode, Claude Code,
      Codex or Cursor) and ask: "Turn notes.md into this page."

        kern serve      watch the page while it is written
        kern check      lint, build and look at it in a browser
        kern build      the finished page, in dist/
        kern doctor     what works on this machine, and what unblocks the rest

      For agents started outside a project to know Kern:
        kern skill --global      (once; upgrades keep it current)

      More: man kern, kern --help, https://github.com/zeyrie/kern
    EOS
  end

  test do
    system bin/"kern", "init", "page", "--title", "Test"
    assert_path_exists testpath/"page/kern.json"
    assert_match "Building pages", shell_output("#{bin}/kern doctor page")
    system bin/"kern", "build", "page"
    assert_path_exists testpath/"page/dist/index.html"
  end
end
`,
  );
  say(`Wrote packaging/${packed.filename} and packaging/kern.rb (sha256 ${sha.slice(0, 12)}…).`);
  say(`To publish v${pkg.version} (not done by this script):`);
  say(`  gh release create v${pkg.version} packaging/${packed.filename} --repo zeyrie/kern --title v${pkg.version}`);
  say('  copy packaging/kern.rb to Formula/kern.rb in zeyrie/homebrew-tap and push');
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}

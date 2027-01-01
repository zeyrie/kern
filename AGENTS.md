# Kern

Kern turns content into elegant, interactive single pages (explainers, reports, guides, stories) from a shared
design kit. AI agents write the pages; Kern supplies the themes, the block catalog, and the checks that keep the
output consistent. See PLAN.md for the design.

## Accounts

- Git identity (local repo config only): **Abilash S <abilash@zeyrie.dev>**
- GitHub: **zeyrie/kern** (this repository, public) and **zeyrie/homebrew-tap** (the formula). Everything pushed
  here is public: no private notes, hosts, credentials or other people's material.

## Releasing

Nothing goes to `main` directly (the owner's rule, Jan 1, 2027): every change, a release included, reaches it
through a pull request the owner merges.

1. **A feature branch** (in a worktree when other work shares the checkout).
2. **In the branch:** bump the version in `package.json` and `npm-shrinkwrap.json` (both places in it), write the
   version's section in `CHANGELOG.md`, and run both test suites. Before a change to the kit, also prove what it
   does to existing pages: `kern check --all --baseline before` with the released Kern, then `./kern check --all`
   and `./kern diff --all before` with the branch; put the counts (same, changed, missing, new) in the pull request,
   with a triptych of each intended change.
3. **A pull request to zeyrie/kern,** pushed and opened only when the owner says so. The owner reviews and merges.
   The merge is the push to `main`, and `test.yml` runs both suites for it.
4. **The tag.** The owner pushes `vX.Y.Z` on the merge commit, or tells an agent to. GitHub Actions
   (`.github/workflows/release.yml`) does the rest: it waits for `test.yml`'s run of that commit (it runs the tests
   itself only when there is none), packs, proves the tarball by installing it into an empty prefix, makes the
   GitHub release and updates `Formula/kern.rb` in zeyrie/homebrew-tap (secret `TAP_TOKEN`, expires Dec 31, 2027;
   without it the formula is printed in the log to copy by hand).

**Every release has release notes** (the user asked for this on Jan 1, 2027; it holds from 0.1.7 on). They are
the version's section in `CHANGELOG.md` (`## X.Y.Z`, newest first), and the release job uses that section as the
text of the GitHub release (`scripts/notes.mjs`); a test and the job both fail when the section is missing. Add to
the section as each change is made, not at release time. Write for people who use Kern and for agents that write
pages: what changed, what it looks like or does now, and anything a page must change; no commit lists.

When a release job fails: if no GitHub release exists for the tag yet (it failed before "Release"), nothing was
published. The fix goes through a pull request like any change; then the same tag is moved to the fixed merge
commit and pushed again (`git tag -f vX.Y.Z`, `git push -f origin vX.Y.Z`), which is the owner's act (or an agent's
the owner tells to). Once a release exists, its tarball is public and the formula pins its checksum: never move
that tag; fix forward as the next patch version, through a pull request, or rerun only the failed step.

Ask before pushing: a push here is a publication.

## Commands

Run from this checkout as `./kern`; an installed Kern is `kern`. Commands work on the project they are run in, or
on a folder given as the argument.

- `npx pnpm install` — dependencies (pnpm is pinned in package.json; don't install it globally).
- `node tokens/build.mjs` — build the theme tokens into `tokens/dist/` (not committed); fails on contrast problems.
- `./kern init [dir] [--format <essay|explainer|report|guide>] [--title "…"]` — start a project: `kern.json`,
  `src/content.mdx`, and what agents read (`AGENTS.md`, `CLAUDE.md`, the skill in `.agents/skills/kern` and
  `.claude/skills/kern`). In a project, it refreshes those to this Kern's.
- `./kern pages [folder | --unset]` — the user's pages folder (kept in `~/.config/kern/config.json`; `KERN_PAGES`
  overrides it). With one set, `kern init <name>` makes the page there and `[dir]` in any command may be the name
  of a page in it; a path (`./x`, `.`) is still taken as written. The tests run without it (`helpers.mjs`).
- `./kern skill [--global | --remove]` — the skill for every folder: `--global` writes `skill/SKILL.md` into the
  user's `~/.agents/skills/kern` and `~/.claude/skills/kern` (`globalSkill` in `project.mjs`); a link or another
  skill of that name is left alone. An installed Kern brings an outdated copy up to date on its next command
  (`refreshGlobalSkill`); a checkout doesn't, so `./kern` never rewrites the user's skill, and there `kern doctor`
  says when it is outdated. `KERN_HOME` moves the home and `KERN_SKILL_REFRESH=1` makes a checkout refresh (the tests).
- `./kern migrate [dir]` — turn a page made on `master` (own `package.json`, route in `src/pages`) into a project.
- `./kern doctor [dir]` — what works here and what unblocks the rest: Node, the build, a browser, the project, its
  copy of the kit, its skill.
- `./kern setup` — download Kern's own browser into the user's cache folder. Only for a machine with no Chrome,
  Chromium, Edge or Brave; `KERN_BROWSERS=<folder>` points at browsers already downloaded.
- `./kern check [dir]` — tokens, lint, build, browser checks and size budget. Exits 1 on errors and writes
  screenshots to the project's `.kern/shots/`; look at them. Without a browser it warns and says "NOT A FULL
  CHECK". It visits every played figure's marks at 1440 and 390 light (the moment sweep, `packages/cli/src/moments.mjs`);
  `--no-moments` skips that (not a full check), `--thorough` adds dark, 1024 and 1800 px. `--baseline [label]`
  saves its pictures as a baseline (the last check's are always kept as `previous`), `--all` checks every page in
  the pages folder. `--kit` also lints the kit, `--json` for scripts.
- `./kern diff [dir] [label] [--to <label>] [--all]` — compare the last check's pictures with a baseline (or two
  baselines), pixel by pixel (`packages/cli/src/diff.mjs`): a report and a before | after | diff PNG per change in
  `.kern/diff/<label>/`; exits 1 if any picture changed beyond tolerance. Without a label, it lists the baselines.
- `./kern shot [dir] --at <selector> [--play] [--click <sel>] [--hover <sel>] [--press <key>] [--type "<sel>=text"]
  [--wait <ms>] [--seek <mark | ms | 50% | all>] [--phone] [--dark]` — one screenshot of one thing in one state, in
  `.kern/shot/`. Steps run in the order written. `--seek` holds a played figure at a moment; `--seek all` writes one
  picture per mark. `--no-build` uses the built page as it is.
- `./kern build [dir]` — the deliverable, `dist/`: static, relative addresses, fonts cut to the page's characters
  and PNGs repacked (`packages/cli/src/slim.mjs`).
- `./kern serve [dir]` — build, then serve `dist/` until Ctrl-C, rebuilding and reloading on every save (from a
  checkout it also watches the kit and the token seeds). `./kern dev [dir]` — live preview (`--background` /
  `--stop` for agents).
- `./kern catalog [block]`, `./kern custom [dir]` — the blocks; the components a page added beyond them.
  `./kern custom --all` does it for every page in the pages folder, the components several pages share first.
- `./kern gallery [--open]` — one overview of the pages in the pages folder (`packages/cli/src/gallery.mjs`), from
  each page's last build and check; written to the cache folder.
- `npx pnpm test` — CLI, project and lint tests (about 11 s). `npx pnpm test:pages` — end to end: starts projects in
  temporary folders outside this repository, builds and checks them in a browser (about 9 min). Run both after
  changing the CLI, kit, starter or skill.
- `node scripts/release.mjs` — the release tarball and its formula, tested by installing it into an empty prefix.

## Conventions

- Plan before building: changes beyond a small fix start from PLAN.md.
- The kit uses theme tokens only, never hard-coded colours, fonts or spacing (`kern check --kit` fails otherwise).
  Pages are free to design: they may add their own components, styles and animations in their `src/`. Token
  variables are still the easy way to follow the theme and dark mode, so literals in a page are warnings, not errors.
- Every animation has a static `prefers-reduced-motion` end state.
- Every played figure in the kit is built on `usePlayClock` (`packages/kit/src/replay.tsx`) and names its marks;
  its picture depends only on its clock (tests check it).
- Values come from `tokens/` (foundation + theme seeds). Run `node tokens/build.mjs` after changing them; it writes
  `tokens/dist/` and fails on contrast problems. Never edit `tokens/dist/` by hand.
- Kit CSS (`packages/kit/src/styles/kit.css`, `scene/scene.css`) uses token variables only. Blocks are `.astro`
  files without client JavaScript unless they must react to the reader; those are React islands.
- Icons come from Lucide only (`lucide-react`; the kit and the page starter depend on it), in the kit and in pages'
  own components: never Unicode glyphs, emoji or another icon set. A custom icon is allowed only when Lucide has
  none for the thing; it is drawn in Lucide's style (24 × 24, 2 px stroke, round caps and joins, `currentColor`)
  and the component's opening comment says so. Diagrams drawn as SVG are figures, not icons.
  Size and stroke are set in the kit CSS from tokens.
- Every page has the top bar (`Bar.astro`, placed by `Page.astro`): language menu, light or dark, sound. Sounds are
  synthesised in `packages/kit/src/sound.ts`; there are no audio files.
- Languages: `src/content.mdx` is the main one, `src/content.<code>.mdx` adds another, built to `dist/<code>/`. The
  page's only route is the kit's `route.astro`, which Kern adds when it builds; a project with its own `src/pages`
  keeps that instead.
- A project holds no packages and no configuration. Before each build `prepare` (`packages/cli/src/project.mjs`)
  copies the kit and tokens into its `.kern/` and links its `node_modules` to Kern's. The Astro configuration is
  `packages/kit/src/astro.config.mjs`, which travels with the kit.
- Nothing is written into the install: Kern's own browser and cut fonts go to the user's cache folder
  (`paths.mjs`, `cacheDir`).
- `./kern serve` (watching) and `check`, `shot`, `build` can run for the same page at once. Serve says it is
  running in the project's `.kern/serve.json` (`packages/cli/src/serving.mjs`); the others find it, wait for the
  build it is doing, and use its `dist` instead of building the same folder. A save during a check makes it look
  again. Two Kerns (an install and a checkout) on one page are refused.
- A page is done when `./kern check` passes as a full check and its screenshots have been looked at.
- The CLI (`packages/cli`) is plain Node ESM without a build step: commands are functions in `src/index.mjs`
  (importable from scripts), `src/cli.mjs` only parses and prints. A new block needs an entry in
  `packages/kit/catalog.json` (a test fails without it).
- The skill for writing pages is `skill/SKILL.md`; `kern init` writes it into each project. It speaks in project
  paths and must not name this repository; keep it in step with the CLI and catalog (a test checks both).
- The example projects in `pages/` (`cache-explainer`, `trace-effects`) are checked by the tests; they are not in
  the package.
- **Promoting a component.** `kern custom --all` lists the components pages have built for themselves (with each one's
  opening comment, size, use, motion and token facts); the same name in several pages is the strongest sign. To
  promote one: move it to `packages/kit/src/`, make it tokens-only with `kern-` class names and a reduced-motion end
  state, give it typed props instead of page-specific content, add a `catalog.json` entry and a row in the skill's
  "Choosing blocks" table, add a test, then switch the page to the kit version and run both test suites.

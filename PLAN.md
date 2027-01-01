# Kern — Design

How Kern is built and why. `README.md` says how to use it, `AGENTS.md` how to work on it, and
`skill/SKILL.md` is what an agent reads to write a page. Dated notes say when something was decided or measured.

## 1. What Kern is

A system that lets an AI (any agent) turn content into a polished single web page: technical explainers, status
reports, guides, stories and plain writing.

- **A template, not a blog.** Each page is its own small project, in a folder of its own, started by `kern init`.
  The build produces a static folder that can be hosted anywhere. Kern doesn't host.
- **Quality comes from a good starting point plus feedback.** Tokens and the block catalog give a page a consistent
  look for free, and `kern check` tells the agent what is wrong, with screenshots. They are not a fence (changed
  Dec 29, 2026): a page may add its own components, styles and as many animated figures as its content needs. The
  check still fails on what is broken for a reader (overflow, contrast, script errors, motion that ignores
  reduced-motion, a slow first view), not on design choices.
  Pages are where new components are tried: `kern custom` lists every component a page has added that the kit
  lacks, so they can be reviewed, tested and promoted (steps in AGENTS.md).

## 2. Three layers

| Layer | What it is | Where it lives |
|---|---|---|
| **Foundation** | One set of rules for every page: grid, spacing, type scale, colour roles, motion | `tokens/foundation.json` |
| **Theme** | The look: fonts, colour seeds, radius, base size | `tokens/themes/*.json` |
| **Format** | Page structure and block set for a content type: Essay, Explainer, Report, Guide | `starter/formats/` |

Any theme works with any format. One theme ships today: Relay.

## 3. Design direction

From the reference study (anoma.ly, PlanetScale, Maggie Appleton, Practical Typography, State of JS, Linear
changelog), measured at 1440 px wide:

| Site | Body | Text column | What Kern takes |
|---|---|---|---|
| anoma.ly | 17/29 mono | 740 | Diagrams as hairline panels with mono caps labels, a play gate, a numbered step strip; figures 64 px wider than the text on each side |
| PlanetScale | 16/24 mono | 752 | Controls above the figure; the prose names a control and is tinted like it; sticky contents on the right |
| Maggie Appleton | 22/44 serif | 792 | Numbered sidenotes in a 240 px right margin; a minimap contents rail on the left |
| Practical Typography | 19/27 serif | 604 | One serif for everything; small caps for cross-references; asides between two hairlines; circled numerals |
| State of JS | 15/27 mono | 1080 | Ranked bar rows: rank, label pill, value inside the bar, count on the right, zebra bands, an average marker |
| Linear changelog | 17/27 sans | 624 | A date rail with a dot timeline on the left; one image and short text per entry |

Principles:

1. **Bookish text, schematic figures.** A serif page that reads like a book; figures drawn as flat, hairline
   schematics. No 3D, no illustration style the AI can't keep consistent.
2. **Mono is the voice of the machine.** Labels, metadata, figure chrome and data use the mono; prose never does.
3. **Hairlines over boxes.** 1 px rules and borders, no shadows, almost no fills. Colour is for meaning.
4. **Colour carries meaning, consistently.** One accent per theme (and at most one signal, for figures; see 5); status and data colours mean the same thing
   through a whole page.
5. **Figures earn their width.** Text stays in the measure; figures may break out to `wide` or `full`.
6. **Motion explains or it is absent.** Scenes play on request (a play gate), step by step, and every step has a
   static end state.
7. **The margin is content space.** Sidenotes, figure labels, dates and contents live there on wide screens and
   fold into the text column on small ones.
8. **One icon set.** Every icon is a Lucide icon, in the kit and in pages' own components. A custom icon is
   drawn only when Lucide has none for the thing, in Lucide's style (24 × 24, 2 px stroke, round caps and
   joins, `currentColor`), and its component says so.

## 4. Foundation

Source: `tokens/foundation.json`. Built by `node tokens/build.mjs` into `tokens/dist/<theme>.css` (CSS variables)
and `tokens/dist/<theme>.json` (resolved values). The build fails if any text colour is under
4.5:1 or any graphic colour under 3:1 on any surface.

- **Type:** a modular scale, `base × ratio^step`. Roles: label −2, small −1, body 0, lead/h3 1, h2 2, h1 4,
  display 5. Line heights snap to a 4 px unit. With base 20 and ratio 1.25: 13/20, 16/24, 20/32, 25/36, 31.5/40,
  49/56, 61/64.
- **Space:** 4, 8, 12, 16, 24, 32, 48, 64, 96, 128.
- **Grid (≥ 1312 px):** margin 232 · gutter 48 · text 680 · gutter 48 · margin 232, the text in the centre. Notes
  hang in the right margin. `wide` is 960 (text + one margin) and is centred on the text, so it reaches 140 to
  each side. Under 1312 the margins fold away; under 720 everything is one column with 20 px padding. The
  contents rail is outside the grid: lines at the window's left edge, on desktop only.
- **Colour:** each theme gives a neutral hue, an accent hue and a canvas per mode. Every other colour is solved
  in OKLCH for a contrast ratio against the least favourable surface: text 13 / 7 / 4.7, rules 1.35, strong lines
  3.1, accent ink 5.5. Also generated: raised, sunken and soft surfaces, four status colours with soft tints, six
  data colours, five syntax colours, highlight, focus ring. 33 roles per mode.
- **Motion:** 120 / 200 / 320 / 600 ms, two easings. Reduced motion shows end states.

## 5. Themes

One theme ships: **Relay**. The system is built for several (a theme is a seed file, a font file and a name), and
two serif themes were made first and set aside while the kit is still changing fast.

| Theme | Text | Display | UI / labels | Canvas | Accent |
|---|---|---|---|---|---|
| Relay | Inter | Inter (bold) | IBM Plex Mono | white / Carbon Gray 100 | Carbon blue, with an orange signal |

Relay (Dec 29, 2026) brought two things to the system:

- **A signal.** A theme may name a second accent (`color.signal`). The accent is for reading (links, the contents
  marker, focus, keywords); the signal is for what is happening in a figure (a verdict, the step being played, a
  packet on a link). The kit applies it in one rule: inside `.kern-figure` and `.kern-trace` the accent variables
  take the signal's values. A theme without a signal has the two the same, so nothing else changes.
- **Fonts per theme.** Each theme's typefaces are in `packages/kit/src/fonts/<theme>.css`, so a page loads only its
  own theme's faces. A new theme needs its seed in `tokens/themes/`, its faces in `fontStacks` (foundation.json),
  and its fonts file.

### Layout review (Dec 30, 2026)

Measured on a finished page, then fixed in the kit for every page:

- **Sections.** The pause before a section is twice the largest gap inside one. The section's rule and heading run
  the full figure width (text + gutter + margin), like the header's. Since Dec 31 a section opens like a chapter:
  a large number in the accent colour on a firm rule, a heading a step larger, and an optional one-line `dek`; the
  small grey number on a hairline got lost after long figures.
- **Nothing in a section outranks its heading.** `h2` moved up a step of the scale (step 3); stat numbers and a
  Gates verdict are set at the `h2` size instead of `h1`.
- **Heading to content.** 16 px to a paragraph, 24 px to a table, figure or list, whose own labels would
  otherwise read as part of the heading.
- **Header.** Kicker 16 px from the title, meta line 32 px from the summary: grouped by distance.
- **Prose alignment is the theme's** (`type.justify`): a serif theme may justify; Relay is ragged right.
- **Trace stands on the page's columns:** transcript on the text column, side panel on the margin column.
- **Figure titles.** A framed figure carries its title in a bar at the top of its frame (Lanes gained `title`);
  only an unframed one (Trace, RankBars, an image) has it above.
- **Callouts** share one label column. **Scene** sets panel text and its log at the code size, above its labels.
- Tried and dropped: tables on fixed thirds (wrapped cells that fitted), a 20 px base for Relay.

## 6. Blocks

- **Shared:** Article, Section, Figure + caption, Sidenote, Callout, Contents, Footnotes, CodeBlock.
- **Scene (the signature block):** an animated schematic for data flow and process. Built from a small set of
  parts: Stage, Panel (mono caps label, status on the right), Node, Connector with travelling packets, Lane, Meter
  (dot grid), Counter, StepStrip, PlayGate, and Controls that the prose can refer to. A scene is written as data
  (nodes, edges, and what changes at each step); the kit animates between steps. This is how an agent makes
  anoma.ly-style explanations without drawing each one from scratch.
- **Explain:** CodeSteps (code that changes between steps), Compare, Stepper.
- **Report:** RankBars, LineChart, Stat row, StatusEntry on a date rail, Table.
- **Guide:** Steps, Checklist, Tabs.
- **Story:** PullQuote, full-width image, Epigraph.

## 7. Code

Decided: **Astro + MDX**, static by default, with React only for interactive blocks (islands). Styling is plain CSS
on the token variables. The bake-off against whole-page React was dropped: the first page ships about 1 MB, most of
it fonts, and loads JavaScript only for the Scene.

```
tokens/                 foundation.json, themes/*.json, build.mjs  →  dist/<theme>.css|json   (@kern/tokens)
packages/kit/           the block library                                                     (@kern/kit)
  src/styles/kit.css    every block's styles; token variables only
  src/*.astro           Page, Header, Contents, Section, Sidenote, Figure, CodeBlock, Stats, RankBars,
                        Callout, Steps, PullQuote, Status, StatusEntry, route.astro (the page's one route)
  src/scene/, trace/, sequence/, …   the played figures, as React islands
packages/cli/           the `kern` command
starter/                what `kern init` writes: a page per format, AGENTS.md
skill/SKILL.md          what an agent reads to write a page
pages/                  example projects, checked by the tests
```

Rules the kit follows:

- One breakpoint, 82rem: below it the margins fold into the text column. Type shrinks under 720 px
  (the tokens' compact scale).
- A block is an `.astro` file with typed props and no client JavaScript, unless it has to react to the reader.
- Tables are plain Markdown tables; right-aligned columns are set in the mono.
- A Scene is data: `panels`, and `steps` giving each panel's state and each link's label and packet. The first
  render is a complete still, so it reads before JavaScript loads and with reduced motion.
  Played, it is one timeline like Trace: it waits under a large play button, each packet travels its whole link,
  the panel it reaches changes when it lands, the current step shows its progress, and packets are audible with
  sound on. Panels reserve room for their longest state so nothing shifts. Captions are a log: each is typed onto its
  own line and stays, and links that carried something stay marked, so the finished figure shows what happened.

### CLI (`packages/cli`)

Plain Node ESM, no build step. Every command is a function in `src/index.mjs`; `src/cli.mjs` only parses arguments
and prints. All commands take `--json`. `kern --help` and `man kern` list them; section 7a says how they find the
project they work on.

`kern check` steps, each producing issues `{ rule, severity, message, where?, file?, line?, fix? }`:

1. **tokens**: rebuild; contrast failures are errors.
2. **lint** (the project's `src`, and the kit with `--kit`): colour literals and font-size / font-family / line-height
   values that bypass the tokens are errors in the kit and warnings in a page; raw px spacing is a warning.
3. **build**: Astro build; failure is one error with the compiler's message.
4. **browser** (Playwright, 1440 and 390 wide, light and dark, plus reduced motion):
   console errors and failed requests; horizontal overflow, naming the elements; margin notes overlapping each
   other or a wide figure; line length; contents links that point nowhere; images without alt or size; text under
   11 px; animations still running under reduced motion; axe (WCAG 2.0–2.2 A and AA); every Scene step button
   clicked and screenshotted.
5. **budget**, sizes as sent (text gzipped): JS 200 KB, CSS 40 KB, HTML 80 KB, and 600 KB loaded before the reader
   scrolls, are errors. The whole page over 2 MB is a warning only. A project may set its own limits in `kern.json`
   (`"budget": { "js": 320 }`): a long, detailed page is allowed to be a heavy one, and cutting content to fit a
   number makes it worse.

Still to build: more Scene shapes (branches, lanes, loops),
CodeSteps, LineChart.

Blind tests (Dec 27): three agents each wrote a page (an explainer, a report, a guide) from the skill, CLI and
catalog alone, without reading the kit or other pages. All three passed
`kern check`; none needed the kit's source. What they tripped over became checks (`scene/fit`, `layout/spill`,
`layout/rail`, `layout/table-wrap`, `layout/code-clipped`, `content/placeholder`), kit fixes (Status dates,
fenced code, code indentation) and catalog text. What the kit could not do, in their words: a Scene that loops or
branches, a stacked or layered diagram, measured-against-limit bars, a line chart.

### Trace (Dec 27)

A second animated block, modelled on session replays: one continuous timeline, not stepped
stills. `packages/kit/src/trace/Trace.tsx` + `trace.css`, a React island.

- Data: `main.steps` (label, `say` or `run`, lines, result) and `side.items`; a line's `to` names the item it
  touches. The timeline is derived from the data: reveal, type, connect, tick, next.
- One clock drives everything; state is a function of the clock, so pause, replay and jumping to a step are the
  same code path. Reduced motion rests the clock at step ends.
- Connectors are measured from the laid-out lines and items. Wires to the same item share a lane.
- The server render and the finished state are the same picture. `kern check` loads pages with `window.kernStill`
  so whole-page screenshots are stills, then clicks each step number.
- Scene stays for messages between parts; Trace is for a sequence of actions by one actor.

### Effects studied from other figures (Dec 30)

Figures on other sites (session replays with a tool panel, two transcripts raced, a REPL panel, a script suspended
across a restart, a link with a preview card) were studied effect by effect. What they do is now in the kit, as
data on the existing blocks where possible:

- **Trace:** thinking dots (`think`), arguments, badge and result tag on a step; lines that bring items into the
  side panel (`adds`) while a meter is scanned and locks one tick per item (`side.meter`); an empty line and a note
  for the panel; loop ticks (`repeat`); a marked word (`mark`); calls without a connector (`call`); prose that
  shows the next words faintly ahead of the caret; a glow where a connector leaves its line.
- **Trace `versus`:** a second transcript on the same clock, with a shared `prompt` and, per transcript, a footer:
  a bar that is thick for a turn and thin for a call, a counter (`count`) and a clock (`seconds`).
- **Rewind:** replay runs the clock back to zero, eased, under an SVG displacement band that sweeps up the figure.
  It is the same state-from-clock path as play, so nothing is animated separately. Reduced motion skips it.
- **Keys and tips:** Space pauses and R replays while the pointer or focus is in the figure; `data-kern-tip` on any
  control shows a tip (kit.css), which the Trace buttons use to name their keys.
- **Scene:** code panels (`wide`, `code`, `focus`, `held`), a panel that steps back (`dim`, by colour, not opacity,
  so contrast holds) and a meter `note`.
- **Preview:** a link with a hover card written at build time; no JavaScript, nothing fetched when it opens.
- The highlighter Trace used is now `packages/kit/src/code.ts`, shared with Scene.
- **Every played figure alike:** rewind and keys live in `packages/kit/src/replay.tsx` (`useRewind`, `useKeys`);
  Trace, Scene, Gates and Cycle all use it, and their play buttons carry a tip naming the keys.
- **Enter:** RankBars, Stats, Lanes and CodeBlock's marked lines draw in once when first scrolled into view. A
  script in the page head sets `data-kern-motion` on `<html>` before the first paint (not in `kern check`, not with
  reduced motion) and `data-kern-seen` on each `[data-kern-enter]` as it comes into view; the start states are
  CSS only, so without the script the figures are simply drawn. Time-based, not tied to scroll position, so it
  plays the same in every browser.
- **Sequence (new block):** a source typed beside a sequence diagram whose messages are
  drawn as their lines are written, checks with verdicts, variants with an iris between them, and findings visited
  by a magnifying glass (Lucide's search icon, with a disc that enlarges what it is over). Same clock-as-state
  pattern and the same `replay.tsx` as the other played figures.
- **Links (new block):** a list where the row pointed at comes forward; CSS only.
- **Tables:** ruled rows under a tinted mono head, across the wide width, cells padded on all sides; the first
  column, which names each row, is tinted and heavier.
- **UnitGrid, two layouts:** filters (groups of tags), search, related items, a link per item (the page address
  with its id, which the figure opens on), a pinned choice, a list switch, shapes per kind, and `layout="map"`:
  groups and marks at the left, the chosen group's items listed at the right, one open. One component, one data
  shape; the layout is chosen by what the reader does (take in, or look up).
  In the map the list holds every match under group headings and follows the open item; kinds and group names
  filter; counts are of matches; marks name themselves on hover; the open item is tinted by kind; the figure can
  fill the window; there is a footer line and a JSON download.
- The page `trace-effects` shows all of it and is the regression page for these effects.

No MCP server is planned. Agents use the CLI: every command takes `--json`, writes screenshots to files the agent
can open, and sets its exit code. The same functions are importable as a library for scripts. An MCP wrapper would
only be added for an AI client that has no shell.

### Smaller to download, and a picture of one state (Dec 31)

- **Measured first.** On a published page a reader downloads about 250 KB: fonts 131 KB, React 57 KB,
  HTML 22 KB, CSS 15 KB (text as a host sends it, with Brotli). Fonts are over half, and
  the only part the build can shrink without changing the page. There are no images in any page yet.
- **Fonts are cut to the page's characters** at the end of every build (`slim.mjs`, with `subset-font`): the
  characters in the built HTML, scripts and styles, in both cases, plus printable ASCII. All layout features and
  variable axes are kept. Proven lossless by comparing full-page screenshots before and after, desktop light and
  phone dark, on two finished pages: identical. Fonts loaded: 131 → 83 KB.
- **Tried and dropped:** narrowing the weight axis to the weights in use saves about 10% more but moved pixels.
- **PNGs are repacked** losslessly. Lossy conversion is left to Astro (Markdown images, `<Image>`).
- **Not done here:** React is the largest script and cannot be made smaller losslessly. How long `_astro` files
  are cached (their names carry a hash, so it can be for ever) is the host's setting, not the page's.
- **`kern shot`** photographs one element in one state after steps given in order (play, click, hover, press, type,
  wait). `check` covers pages at rest and steps of played figures; both bugs found by eye on Dec 30 (a grid that
  froze after a click, a hover that did nothing) were in states only a pointer reaches.

### Page bar, sound, languages (Dec 28)

- **Bar** (`Bar.astro`, in every page through `Page.astro`): sticky at the top, no edges; the page fades out under
  it and again at the foot of the window. Language menu (only with more than one language), light or dark (follows
  the system until chosen, then `data-mode` on the root, remembered), sound (only on a page with `[data-kern-sound]`).
- **Sound** (`sound.ts`): synthesised with Web Audio, no files; off until turned on, remembered. Trace derives its
  cues from the timeline: keys while typing, a note when a connector leaves and lands, a chime on done, rising
  notes on a pass, falling on a failure.
- **Trace** no longer starts by itself: empty under a large play button, then pause and replay under the
  transcript. Pause holds every animation. Hydrated with `client:visible` and an 800px margin: the waiting state is there before
  the reader arrives, and its script stays out of the first view.
- **Languages:** `content.mdx` + `content.<code>.mdx`, one route (`route.astro`), helpers in
  `languages.ts`; a folder per language with relative links both ways. Kern supplies the mechanism; which
  languages, and the translation, belong to the page. `kern check` runs every language.
- **Layout:** the text column is centred on the page and wide elements are centred on it. The contents rail is a
  line for each section at the window's left edge (desktop only), naming a section while the pointer is on its line.
- `kern serve` and `kern check` share `dist`: while serve runs it announces itself in `.kern/serve.json`, and
  check, shot and build use what it built instead of building beside it.
- Not done: fonts for non-Latin scripts.

## 7a. Kern as an installed tool (Dec 31)

Goal: someone installs Kern with Homebrew, makes a folder, runs `kern init`, and their agent writes a page there.
No clone, no per-page install, nothing downloaded up front. Before this, pages lived inside the repository, each
with its own packages; `kern migrate` turns such a page into a project.

**A project is one page, and holds only its content.**

```
my-page/
  kern.json                  { "kern": 1, "theme": "relay", "format": "explainer" }: marks the project
  src/content.mdx            the page; content.<code>.mdx for other languages
  src/scenes.ts, src/*.tsx   figure data and the page's own components
  AGENTS.md, CLAUDE.md       what this folder is, for any agent opened in it
  .agents/skills/kern/, .claude/skills/kern/   the skill (Codex, OpenCode and Cursor read the first, Claude Code the second)
  .gitignore                 dist/, .kern/, .astro/, node_modules
  dist/                      the built page
  .kern/                     Kern's working files: a copy of the kit and tokens, screenshots, the last check
  node_modules               a link to Kern's own packages; nothing is installed per project
```

- **Why a copy of the kit in `.kern/kit`:** Astro cannot compile `.astro` files that live outside the project unless
  both share a folder above them (found by prototype: it prefixes their path with the project's). A project in
  `~/work` and a tool in Homebrew's Cellar share nothing. So each build first brings `.kern/kit` and `.kern/tokens`
  up to date with the installed Kern (a stamp of sizes and dates decides), and `@kern/kit/…` and `@kern/tokens/…`
  resolve there. It also gives the agent the kit's sources and the token variables to read, in the project.
- **Why a `node_modules` link:** the page's own files import `react`, `lucide-react` and Astro's runtime, and Node
  finds packages only in a folder of that name. The link is remade when Kern moves (a Homebrew upgrade). A project
  with a real `node_modules` of its own is refused with a fix (`kern migrate`).
- **The route** (`src/pages/[...lang].astro` in old pages) is `kit/route.astro`, added by Kern's Astro config
  (`packages/kit/src/astro.config.mjs`, which travels into `.kern/kit` with the kit and is passed with `--config`: Astro takes a configuration only from inside the project). A project that has its own `src/pages/` keeps it and
  Kern adds nothing: the way out for a page that needs a different shell.
- **Commands work on the project they are run in** (found by walking up to `kern.json`), or on a folder given as the
  argument: `kern check`, `kern check ../other`.
- **`kern migrate [dir]`** turns a page from the earlier layout into a project in place: reads its theme, removes
  `package.json`, `astro.config.mjs`, `tsconfig.json`, `node_modules` and the starter's route (a route that was
  changed is kept and said), writes `kern.json` and the agent files. A page on another theme becomes Relay, and
  the command says so.

**Capabilities are found, not installed up front (`kern doctor`).** Building needs only what the install brought.
Looking at a page (the browser half of `check`, and `shot`) needs a Chromium-family browser: Kern uses its own if
`kern setup` downloaded one, else Chrome, Edge, Chromium or Brave if installed. Without any, `check` still lints,
builds and weighs the page, warns that nobody looked at it, and says what to install. `doctor` lists each
capability as ready or blocked with the command that unblocks it: Node version, the project, the kit copy, a
browser, the skill (missing, or older than the installed Kern: `kern init` refreshes it), which agents are on the
PATH. Kern's own browser and the cut-font cache live in the user's cache folder, not in the install.

**The skill travels with the tool** (`skill/SKILL.md`) and speaks in project paths: `src/content.mdx`,
`.kern/tokens/relay.css`, `.kern/kit/`. `init` writes it where agents look, in the project, not in anyone's global
configuration: a tool that edits global agent settings surprises people, and a project that carries its own
instructions works for whoever opens it.

**Packaging.** One package, the repository root: `bin` is the CLI, `files` are the CLI, the kit, the built tokens,
the starter and the skill; dependencies are pinned. `npm pack` makes the tarball; a GitHub release holds it; the
formula in `zeyrie/homebrew-tap` installs it with `depends_on "node"`. Not published to npm. A release is a tag:
GitHub Actions run both test suites, pack, install the tarball into an empty prefix and make a page with it in a
folder outside the repository, then publish the release and update the formula.

**Tests** make projects in a temporary folder with `kern init` and check them with the real CLI; the example pages
in `pages/` are projects too and must keep passing.

## 8. What is next

- Commands over a folder of projects: every page side by side (a gallery), and the components several pages have
  each built for themselves, which is the strongest sign of what the kit lacks.
- More Scene shapes (branches, loops), CodeSteps, a line chart.
- The serif themes, once the kit is steadier.
- Homebrew on Linux, and a way to install without Homebrew.

## 9. Open questions

- Dark mode data colours are solved brighter (5.5:1) than light mode (3.2:1); judge on the rank bars.
- On a phone the first table column has a fixed share of the width, which wraps short labels in a two-column table.

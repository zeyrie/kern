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
- **Grid (≥ 1312 px):** text 680 · gutter 48 · margin 232, the three together centred on the page. Text, headings,
  figures and tables share the left edge; notes hang in the margin. `wide` is 960 (text + gutter + margin), so it
  reaches to the right only. Under 1312 the margin folds away; under 720 everything is one column with 20 px
  padding. The contents rail is outside the grid: lines at the window's left edge, on desktop only.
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
  marker, focus, keywords); the signal is for what is happening in a figure (a verdict, the step being played).
  A Scene's links are neutral and its packet is the primary ink, tinted only by a link's `tone` (0.2.3). The kit applies it in one rule: inside `.kern-figure` and `.kern-trace` the accent variables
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
   clicked and screenshotted. Then the **moment sweep** (since 0.2.0, "Moments and baselines" below): at 1440 and
   390 light, every played figure with a clock is moved to each of its marks, and there the figure rules run
   (`scene/fit`, `figure/spill`, `figure/wrap`, `layout/overflow`), axe's contrast check runs on the figure, and a
   picture is taken (`scene-<k>-at-<mark>-…`). A purity probe seeks three marks again in reverse order and compares
   the pictures (`clock/pure`); `clock/missing`, `clock/marks` and `clock/hydrate` say what a figure lacks.
   `--no-moments` skips the sweep (not a full check); `--thorough` adds the moment rules in dark and at 1024 and
   1800 px. Every check keeps the last one's pictures as the baseline `previous`; `--baseline <label>` saves them
   by name, and `kern diff` compares two sets pixel by pixel.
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
  so whole-page screenshots are stills, then clicks each step number. Since 0.2.0 its init script also sets
  `window.kernSeek`, under which every played figure puts its clock on its root (`el.kernClock`), so the check can
  move it to any moment ("Moments and baselines").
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
- **Layout:** one left edge for text, headings, figures and tables; wide elements reach right, into the notes'
  margin, and text plus margin are centred on the page (0.2.2; from 0.1.7 to 0.2.1 wide elements were centred on
  the text, which left the text stepped in on both sides). The contents rail is a
  line for each section at the window's left edge (desktop only), naming a section while the pointer is on its line.
- `kern serve` and `kern check` share `dist`: while serve runs it announces itself in `.kern/serve.json`, and
  check, shot and build use what it built instead of building beside it.
- Not done: fonts for non-Latin scripts.

### Moments and baselines (Jan 1, 2027)

Planned, approved by the owner with all twelve of its decisions as recommended, and built for 0.2.0 on one branch
(the plan travelled with the code and was folded into this section). Three parts: a seek contract for played
figures, a check that visits their moments, and a pixel diff against saved pictures.

**Why.** A long explainer page with nineteen figures, ten of them played with components of its own, was
refactored with a harness built page-side on the same idea. Checking its played figures by playing them in real
time took one builder 92 minutes; seeking reached 516 exact moments in 7 minutes. A full baseline of the page was
2,643 pictures in under 5 minutes, and two runs on one machine differed in none of 715, not by one pixel. Mid-play
it found faults the at-rest check had missed: text 3 px past a figure's edge, step labels wrapping at 1800 px, seven
step tabs overflowing at 1024 px. Until then `kern check` saw a page's own played figures only at rest, and the
kit's once per step, by clicking step buttons; the page also had seven separate play clocks and six looks for play
controls.

**The contract.**

| Name | Where | What |
|---|---|---|
| `window.kernStill` | set by the CLI | Figures hydrate at rest, finished, and never start by themselves. |
| `window.kernSeek` | set by the CLI's init script only | Everything `kernStill` does, and every played figure puts its clock on its root. |
| `data-kern-clock="<name>"` | a played figure's root, rendered on the server | "This figure has a clock"; the value is its name, or empty. |
| `el.kernClock` | on that root, under `kernSeek`, once hydrated | `{ version: 1, name, total, marks, now, seek(ms) }`; `seek` holds the figure at `ms`, paused, with no sound, rewind or autoplay, and resolves two frames after that moment has rendered. |

Nothing in the address switches it on (the proving page used `?seek`, which anyone can type): only a script that
runs before the page's own can set `kernSeek`, which is what Playwright's `addInitScript` is. A reader's page never
runs the handle's code.

- **Marks** are named moments in ms, `[a-z0-9]+(-[a-z0-9]+)*`, at most 40 characters, unique in their figure (they
  become file names). `step-N` is the end of step N, what step button N shows; `step-N-<word>` is a moment inside
  step N; `start` and `end` are reserved (`kern shot --seek` always takes them; the check visits them only when a
  figure declares them). Any other name is the page's own. A good mark is a moment where the figure draws the most,
  the widest or something different; a typical step has two or three.
- **The kit's marks:** Trace `step-N-think`, `-type` (the longest line half typed), `-wire` (a connector half-way),
  in the longer transcript with `versus`; Scene `step-N-send` (the packet half-way) and `-land` (the panel lit,
  300 ms after landing); Sequence `step-N-type`, `-draw`, `-look-K`, `-iris` (per variant); Gates `step-N-hit` (the
  deciding gate lighting); Cycle `step-N-send` (the marker half-way round); and `step-N` on all five. `catalog.json`
  lists them per block (`marks`), and `kern catalog <block>` prints them.
- **Time-purity:** during one page load, a played figure's picture at `t` depends only on `t`, its props, its
  layout and choices the reader made outside the clock, never on how the clock got there. No timers, `Date.now()`,
  per-frame counters or `Math.random()` in what is drawn; sound in cues, never in a render. CSS motion inside a figure
  is decoration: at each moment the check finishes finite animations and transitions and pauses infinite ones at 0.
- **Without a clock:** a page's figure with `[data-kern-play]` or `[data-kern-steps]` and no clock is checked at
  rest and by its step buttons, as before, with the warning `clock/missing`. A clock that never hydrates is the
  error `clock/hydrate` (fix: `client:visible`). No marks beyond `step-N` without step buttons, or over 60 marks:
  `clock/marks`, a warning.

**The kit hook.** `usePlayClock(options)` in `packages/kit/src/replay.tsx` is the clock every played figure
shares. Options: `total`, `name`, `autoplay` (`'press'` by default, the kit's way; `'view'` plays once at 40 % in
view), `initial` (the `t` before hydration and under stills; `total` by default, the finished picture), `stops`
(step ends: they give `steps` and the `step-N` marks, each at its end − 1 and the last at `total`), `reducedPlay`
(`'time'`, `'steps'` or `'end'`), `stopHold`, `speed`, `cues`, `onTick` (sound that follows spans, such as typing;
never for drawing), `marks`, `onSeek`, `onStart` and `keys`. It returns `t`, the state (`playing`, `busy`,
`finished`, `idle`, `ready`, `reduced`), `play`, `pause`, `toggle`, `replay`, `hold`, `steps`, the rewind (`rw`)
and `rootProps` and `stageProps` to spread. It wraps `useRewind` and `useKeys`, which stay exported and unchanged.
Its opening comment states the time-purity rule. What the proving page had besides (its play box, its controls, its
live sentence) stayed out: they are components, not the contract.

The five figures dropped their own clock, play state, frame loop and `kernStill` test (50–70 lines each) for the
hook. Each keeps its own controls and reduced-motion mapping (`keys: false` and its own `useKeys`); Scene,
Sequence, Gates and Cycle keep the still state of their step buttons, which a seek leaves (`onSeek`).

- **Step ends against stills**, measured on a fixture of all five at 1440 with a 0-pixel threshold: Trace equal on
  every step; Gates and Cycle equal once the progress line over the current step is gone at the step's last moment
  (changed on the played side, where a reader can't see one frame of it). Still different: Scene's packet fades as
  it lands while its still shows it resting on the link; Sequence's iris is closed at the end of a variant another
  follows; at `total` the played Scene and Cycle mark the last log line done where the still shows it active.
  **The lead's decision:** these stay as they are in 0.2.0. Making them equal would change what readers see while a
  figure plays (a snap to the still at each step's end, or a restyled finished figure), a design change of its own.
  The tests list them as known exceptions; the `step-N` marks are the moment just before the next step, so the
  check sees the played end, which is what a reader sees.
- **Nothing changed for readers, proven by pixels.** Nine pages in a pages folder, 788 pictures taken with the 0.1.7
  kit. After the five figures moved onto `usePlayClock`: 0 changed (775 the same, 13 within tolerance, the same
  noise two unchanged checks show: at most 0.015 % of a picture). After the moment sweep: still 0 changed and 0
  missing (691 the same, 97 within tolerance, again at most 0.015 % of a picture: with partial raster off, below,
  bytes differ more often while pixels don't), and 536 new pictures, every one a moment picture (`-at-`). No page
  gained an error from the default sweep.

**The CLI.** `packages/cli/src/moments.mjs` holds what `check` and `shot` share: the init script (`kernStill` and
`kernSeek`, now used by every variant of the check), the figure list (outermost `[data-kern-steps]` or
`[data-kern-clock]`, in page order, so `scene-<k>` numbers are unchanged on pages with only kit figures), waiting
for a clock (10 s), reading a moment (`1200`, `1200ms`, `50%`, `start`, `end` or a mark; an unknown one lists the
marks), settling a figure after a seek, and the rules at a moment. Per figure, in the variants that sweep: hydrate;
the step clicks and step pictures exactly as before (a step's still and its played end differ on some figures, and
both are worth seeing); the figure at rest (`seek(total)`); then each mark in time order: seek, the rules, contrast,
and in desktop-light and mobile-light the picture; in desktop-light the purity probe.

| Variant | Default | `--thorough` |
|---|---|---|
| desktop-light 1440, mobile-light 390 | steps and moments: rules, contrast, pictures | the same |
| desktop-dark 1440 | at rest only | and moments: rules, contrast |
| mobile-dark 390, reduced motion | at rest only | at rest only |
| narrow-light 1024 × 1000, wide-light 1800 × 1100 | not run | at rest and moment rules; no slices, pictures or whole-page axe |

- **The rules at a moment:** `scene/fit`; `figure/spill` (an element's visible box, cut by its clipping ancestors,
  more than 1 px past the figure's left or right edge; hidden, closed, SVG and `opacity: 0` elements are skipped);
  `figure/wrap` (a tag, a status, a step label or a `[data-kern-fit]` element broken onto more than one line);
  `layout/overflow`. Two adjustments came from false errors on the repo's pages: `figure/wrap` counts the text's
  line boxes, not the box's height (which counted fixed-size chips and lists), and it reports only what does not
  already wrap at rest (a label wrapping at rest is the page's design), except a step button's label, reported
  either way. `layout/spill` inside the figure was not built: the rules above covered every fault the proving page
  found.
- **Contrast at a moment** leaves out text the figure dims on purpose (an opacity under 1 on it or an ancestor in
  the figure): the kit dims steps not reached yet or already done, and that text is checked at full strength at
  rest. Without it the two example pages fail. **The owner confirmed this exemption (1 Jan 2027).**
- **The purity probe:** after a figure's sweep, the check seeks again, in reverse order, to its first, middle and
  last-but-one marks and compares the pictures byte for byte; a difference is the warning `clock/pure`. For the kit's
  own figures the tests make it an error: every mark of all five, sought straight after a fresh load, equals the
  sweep's picture.
- **Partial raster off** (`--disable-partial-raster` in `chromium.mjs`): with it on, Chromium repaints only what
  changed and rounds anti-aliased edges beside it differently (up to 11/255 on up to 20 pixels), so a mark reached
  twice gave different bytes and the probe fired on the kit's Scene and Cycle. With it off, every mark of the five
  figures is byte-equal forwards and backwards.
- **Entrances are not played in stills** (found while building, Jan 1): a Scene's step still came out a pixel apart
  between two checks of an unchanged page (the resting packet's right edge; 0.048 % of the picture, just under the
  diff's tolerance), in about one check in three on a busy machine and in 5–10 % of fresh page loads. The layout was
  identical every time; the packet's entrance animation fades it in, and whether that left it on a compositor layer
  of its own was decided by timing at load, so its sub-pixel edge snapped one way or the other. Switching off GPU
  raster made no difference, nor did cancelling the finished animation; `--disable-threaded-animation` made it
  worse. Without the entrance it was the same picture in 60 of 60 loads. So the figures' one-shot entrances (those
  that end on the element's own style: `kern-scene-in`, `kern-packet-row`, `kern-cycle-in`, `kern-gates-land`,
  `kern-gates-hit`, `kern-seq-in`, `kern-trace-roll-in`, `kern-trace-tick`, `kern-trace-glow`) now play only under
  `data-kern-motion`, which the page head sets for readers who welcome motion and never in `kern check`'s stills,
  like the Enter effects. Readers see no change. After it, ten checks in a row of the same page gave byte-identical
  pictures, whole-page slices included (they had shown "within tolerance" noise before, from the same cause).
- Messages name the figure and the moment ("Scene (playable figure 2 on the page), at step-3-send (4150 ms) on the
  phone"), and the fix gives the `kern shot … --seek` command that shows it.
- **`kern shot --seek <mark | ms | 50% | all>`** is a step like `--click`, so `--seek step-2 --hover …` runs in
  order; its form is checked before anything is built. The figure is `--at`'s element or its closest clock, or the
  page's only one; `--seek all` writes one PNG per mark, `NN-<mark>.png`, into `.kern/shot/<figure>/`.
- `--json` gains `moments: { figures, visited, ms }`; the human output adds "Moments: 24 visited in 1 played
  figure(s) (6.1 s)."

**The diff.** `kern check --baseline [label]` saves the check's JPEGs and a manifest (`baseline.json`: Kern, the
kit's stamp, the browser, the platform, the variants, page heights, the figures and each picture's sha1) in
`.kern/baselines/<label>/` (or `KERN_BASELINES/<page>/<label>/`). Every check first moves the last check's pictures
to `previous` (a rename), so `kern diff previous` answers "what did my edit change" with no setup. `kern diff [label]
[--to <label>]` compares the last check (or another baseline) with it and builds nothing: the same sha1 is the same
picture; otherwise both are decoded (sharp, through Astro, as `slim.mjs` loads it) and a pixel differs when a
channel differs by more than 16/255, a picture changes when more than 0.05 % of its pixels do, and a size change or
a missing picture always counts. Slices after a page height change are grouped as one "moved" entry. A different
browser version is named at the top of the report. It writes `.kern/diff/<label>/index.html`, a before | after |
diff PNG per change (agents open images, not HTML) and `diff.json`, and exits 1 on any change, so it can gate a
release. `check --all` and `diff --all <label>` run over the pages folder; the second writes one overview in the
gallery's layout. A separate `check --against` was rejected: it would make `check`'s exit code mean two things.

**What it costs** (measured Jan 1, 2027 on one Mac, wall time of a sequential `./kern check`):

| Page | `--no-moments` | default | `--thorough` | marks visited (default / thorough) |
|---|---|---|---|---|
| `cache-explainer` (one Scene, 12 marks) | 15.0 s | 21.2 s (+6.2) | 29.5 s (+14.5) | 24 / 60 |
| `trace-effects` (three Traces, a Scene, a Sequence, 59 marks) | 41.0 s | 75.8 s (+34.8) | 108.3 s (+67.3) | 118 / 295 |
| five-figure test fixture (33 marks) | 19.6 s | 39.0 s (+19.4) | 57.8 s (+38.2) | 66 / 165 |

On the nine pages in the pages folder (measured while other work shared the machine, so a little high): from 0 s
on pages without played figures, through 6 s to 35 s on most, to about 51 s on the heaviest, a page with seven
played kit figures and 87 marks (174 moments at two widths; 60 s → 111 s). About 0.29 s per moment. **Decision:**
the sweep stays on by default, and the check stays sequential: no page adds more than the 60 s that would have
called for parallel browser contexts. They are the next step if pages grow heavier (§8).

**What `--thorough` found** in the kit's Scene at 1024 px, on both example pages: panel text wider than its panel
(`cache-control: 60 s`, `Receiving`), code lines wider than their code panel, a status running into a panel's
title, and step labels wrapping (as they do at rest at that width). The default check passes on both pages. These are faults in the kit,
still to fix (§8); nothing in this work changed the kit's layout.

**Not in this work:** promoting the proving page's time helpers and other components (a figure frame for page
figures is in §8, for when a second page needs one); `kern custom` following imports; figures' switch and tap
states, which `kern shot --click` covers by hand; a video of a play (moments replace watching; one real-time look
at the end stays a human's job); WebKit in `kern check`.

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
- Fix what `kern check --thorough` finds in the kit Scene at 1024 px ("Moments and baselines").
- A figure frame for page figures (the controls a page's clock needs), when a second page needs it.
- Parallel browser contexts for the moment sweep, if pages grow heavier: today no page adds more than the 60 s
  that would call for them.

## 9. Open questions

- Dark mode data colours are solved brighter (5.5:1) than light mode (3.2:1); judge on the rank bars.
- On a phone the first table column has a fixed share of the width, which wraps short labels in a two-column table.

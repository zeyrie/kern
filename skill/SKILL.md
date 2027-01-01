---
name: kern
description: Turn content (notes, a doc, data, a draft, a topic) into a designed single web page with the Kern kit — explainers, reports, guides and essays with sidenotes, figures, animated data-flow scenes, stats and status. Use when asked to make, write, build or revise a Kern page, or to present content as a designed web page, and whenever you work in a folder that has a kern.json.
---

# Writing a Kern page

Kern pages are written in MDX with a kit of blocks. The kit gives you a designed page for free: type, colour,
spacing and layout come from theme tokens, in light and dark. Start there, and do not stop there. The kit is a
starting point, not a fence: when the content calls for a figure, an animation, a layout or an interaction the kit
does not have, design and build it in the page (see "Beyond the kit"). Aim for the page that explains the content
best, not the one that is easiest to assemble.

A Kern project is one page in a folder of its own, marked by `kern.json`. The paths in this skill are relative to
that folder, and `kern` commands run in it work on that page. To make another page, start another project in a
folder of its own: `kern init <folder>`. If the user keeps their pages in one place (`kern pages` shows the pages
folder, when one is set), `kern init <name>` makes the new page there, and a page in it can be named from any
folder: `kern check <name>`, `kern serve <name>`. Each command takes `--json` if you want to parse the result.

If you are reading this outside a project (the user ran `kern skill --global`, which puts this skill where agents
find it in every folder), start one first as step 2 of the workflow says, and work in the folder it names; that
project then has its own copy of this skill.

```
kern.json          marks the project: its theme and format
src/content.mdx    the page
src/scenes.ts      the data of its figures; your own components sit beside it in src/
dist/              the built page, the deliverable
.kern/             Kern's working files: screenshots (.kern/shots), and a copy of the kit (.kern/kit) and of the
                   theme tokens (.kern/tokens) to read, never to edit: Kern replaces them
```

`kern doctor` says what Kern can do on this machine and in this folder. Run it when a command says something is
missing; each blocked line names the command that unblocks it. Tell the user what it says rather than installing
things for them.

Kern itself is installed with Homebrew, on macOS: `brew install zeyrie/tap/kern` (Node comes with it). If the
`kern` command is not found, say so and give the user that command; do not install it without being asked. After
`brew upgrade kern`, run `kern init` in the project once: it refreshes this skill and the project's `AGENTS.md` to
the installed Kern's, and leaves the page alone. For the user to watch the page while you work, tell them to run
`kern serve` in the folder: it prints an address and reloads the page on every save, until Ctrl-C. `kern check`
and `kern shot` can run while it does: they use the page as it built it.

## The loop

1. **Read the source** and decide what the page is for: who reads it and what they should know or do afterwards.
2. **Pick a format** (below). If the folder is not a project yet, start one:
   `kern init --format <f> --title "…"` (or `kern init <folder> …` for a new folder). If it already is one and still
   holds the starter page, you may replace the starter's content with another format's shape by hand.
3. **Look up blocks** before using them: `kern catalog` lists them; `kern catalog <Block>` gives the props, when
   to use it, what to avoid, and an example. Don't guess props.
4. **Write** `src/content.mdx` (and `src/scenes.ts` if the page has a Scene; create that file if the starter
   didn't). Replace every piece of starter text; delete starter blocks the content doesn't need.
5. **Check:** `kern check`. It lints, builds, opens the page in a browser at desktop and phone widths in
   light and dark, and writes screenshots. Each issue names the rule, the place and a fix. Fix all errors and
   decide on each warning.
6. **Look at the screenshots** it lists in `.kern/shots/` — at least `desktop-light-*`, one
   `mobile-*`, and every `scene-*` still. The `scene-*` pictures include moments inside steps as well
   (`scene-<k>-at-<mark>-…`, a played figure paused mid-step): look at the ones the check names in an issue, and at
   a few `-at-` ones of each played figure. The checks catch broken things, not dull or confusing ones. See "What
   to look for".
7. Repeat 4 to 6 until the check passes and the page reads well. Then report: where the built page is (`dist/`), what you chose and
   why, and anything the content needed that the kit could not do.

`check` photographs the page at rest, each step of a played figure, and the moments it names inside its steps
(its marks). For anything that needs a pointer or another moment (a hovered row, a clicked mark, an open menu, a
figure at a time of your choosing), take the picture yourself and look at it:

```
kern shot --at '.kern-links' --hover '.kern-links li >> nth=1'
kern shot --at '.kern-scene' --seek step-2-send
kern shot --at '.my-figure' --seek all
kern shot --at '.kern-seq' --play --wait 5000 --dark
kern shot --at '.my-figure' --click 'text=Expand' --type 'input=cache' --phone
```

`--at` is the element to photograph (the window without it, the whole page with `--full`). Steps run in the order
written: `--play`, `--click`, `--hover`, `--press <key>`, `--type "<selector>=text"`, `--wait <ms>`, `--seek`. It
prints the file it saved in `.kern/shot/`. `--seek` moves a played figure to a moment and holds it there, paused,
exactly as a play would show it: a mark name (`step-2-send`), a time in ms (`1200`), a share of its timeline
(`50%`), or `all` for one picture per mark; an unknown mark name lists the figure's marks. Do this for every
interactive state of a component you add: the checks cannot see a hover that does nothing or a click that freezes
the figure.

If `check` says there is no browser, it has linted, built and weighed the page but nobody has looked at it, and it
says so: "NOT A FULL CHECK". Tell the user what `kern doctor` says would unblock it (an installed Chrome, Chromium,
Edge or Brave is enough; `kern setup` downloads Kern's own). Do not call the page done on such a check. While
drafting, `kern check --no-browser` is a fast lint-and-build pass; the final check must be the full one.

Other switches: `--draft` allows leftover starter text, `--no-shots` skips writing screenshots, `--json` gives every
issue with its rule, message, fix and, where it can be found, the file and line in your page. `--no-moments` skips
the moments inside played figures: faster while drafting, but not a full check. `--thorough` also visits every
moment at 1024 and 1800 px wide and in dark mode; run it once before you finish a page with played figures. To see
the page live, `kern dev --background` prints its address; stop it with `kern dev --stop`.

**What did my edit change?** Each `kern check` keeps the pictures of the check before it as the baseline
`previous`, so `kern diff previous` compares the two, pixel by pixel. It writes a report and one before | after |
diff picture per change (`.kern/diff/previous/*.png`: open them), and exits 1 if any picture changed. To keep a set
for longer, save it by name: `kern check --baseline before`, then later `kern diff before`. Use it when you change
something other parts of the page share (a style, a component used in several places): the report should show only
the changes you meant.

## Format

| Format | Use it when the content… | Shape |
|---|---|---|
| `explainer` | explains how something works | words, then a figure or Scene, then code, then evidence |
| `report` | presents results, findings or progress | headline numbers first, breakdown, then status |
| `guide` | is followed step by step | what you need, numbered steps with commands, how to confirm |
| `essay` | argues or reflects | continuous prose, sidenotes, pull quotes; no contents rail |

The format is a starting skeleton, not a rule. Add, drop and reorder sections to fit the content. A page may use
any block from the catalog.

## Theme

There is one theme, Relay: white or near-black, sans text and bold sans headings, monospaced labels, and two
accents: blue for reading (links, the contents marker), orange as the signal inside figures (a verdict, the step
being played). Its prose is set ragged right. You do not choose or configure it; build with its tokens and the
page follows it in light and dark.

## Choosing blocks

Start from the prose. Add a block only where it carries something prose can't:

| The content has… | Use |
|---|---|
| a process as it happens: someone asks, commands or code run, files or tools get touched | `Trace` in a `Figure wide` |
| two ways of doing the same job, compared as they run (turns, calls, time) | `Trace` with `versus` and `count` |
| something found, loaded or defined along the way, out of a larger set | `Trace` with `adds`, `side.empty` and `side.meter` |
| messages passing between two to four parts that talk to each other | `Scene` in a `Figure wide` |
| a protocol, handshake or API exchange: who sends what to whom, from a spec or code, and whether it holds | `Sequence` in a `Figure wide` |
| the flaw and the fix of the same exchange, or a review that points at what is wrong | `Sequence` with `variants`, `mark` and `findings` |
| a program paused, saved, restarted or resumed; code whose current line matters | `Scene` with a `wide` code panel (`code`, `focus`, `held`, `dim`) |
| several actors working at once on one time axis: who ran in parallel, who waited | `Lanes` in a `Figure wide` (real timings only) |
| a decision made by scores against limits, shown case by case | `Gates` in a `Figure wide` |
| a loop that comes back to its start (feedback, release, retry) | `Cycle` in a `Figure wide` |
| every item of a record, where each one matters, not only the totals | `UnitGrid` in a `Figure wide` |
| a catalogue the reader will look things up in: many items with kinds, tags, sources and cross-references | `UnitGrid` with `layout="map"`, `filters`, `search` and `related` |
| two to four numbers that are the point | `Stats` |
| a ranking or share of a whole | `RankBars` |
| exact values across several attributes | a Markdown table; its first column names each row and is set apart |
| code where one line matters | `CodeBlock` with `mark` and a `note` |
| code with nothing to point at | a fenced code block |
| a procedure or plan | `Steps` around an ordered list |
| what shipped, what's under way, what's planned | `Status` with `StatusEntry` |
| an aside that would interrupt the sentence | `Sidenote`, inline at that point |
| sources, further reading, related projects, at the end of a page or section | `Links` |
| a link the reader may want to judge before following: the source, the repository, the paper | `Preview`, inline in the sentence |
| something the reader must not miss | `Callout` (tone `caution` or `negative` for risks) |
| one sentence worth remembering | `PullQuote` |
| anything else: a chart, a branching diagram, a custom animation, a gallery | your own component ("Beyond the kit") |

Rules of thumb:

- Use as many figures and animations as the content has ideas worth showing; there is no limit. Each one should
  show something the prose around it can't, and a complex subject usually deserves several.
- A figure, stat or table reads best when the sentence before it says what to look for.
- Colour means something: `positive` done or good, `caution` in progress or take care, `negative` failed or
  danger, `info` planned or neutral. Don't use a tone for decoration.
- If the content needs something the kit lacks (a line chart, a branching diagram, an image gallery, a different
  kind of animation), build it. Don't flatten the idea into the nearest block.

## Beyond the kit

Before reaching for a block, ask what would make this idea clearest to someone meeting it for the first time, as
if no kit existed. Think it through: what is hard about the concept, what a reader would need to *see* (a thing
changing over time, two states side by side, a quantity growing, a structure they can poke at), and whether a kit
block shows that or only something near it. If a new figure, a new kind of animation, an interaction or a change
to the layout would explain it better, make that. Be exploratory: try an idea the kit has never had, look at it in
the screenshots, and keep it if it earns its place. New components are how the kit grows; each one you make is
reviewed later and the good ones are promoted into the kit for every page.

A project can hold anything the content needs:

- **Your own components** go in `src/components/`: `.astro` for static pieces, `.tsx` (React) for
  ones that move or react to the reader. Import them in the MDX like kit blocks. Wrap a figure in the kit's
  `<Figure>` (`wide` for a large one) to get a caption and the page's rhythm.
- **Your own styles** go in the component (`<style>` in `.astro`, a `.css` file imported by a `.tsx`). Prefix
  class names with the page or component name so they don't meet the kit's `kern-` classes.
- **Use the token variables** for colour, type and spacing where you can (`var(--color-accent-ink)`,
  `var(--text-small)`, `var(--space-4)`; all of them are in `.kern/tokens/relay.css`). That is
  what makes your component follow the theme and switch with dark mode. A literal value is allowed: `kern check`
  reports it as a warning, and it is yours to keep if it is intended and you have looked at it in dark mode.
- **Animation is welcome**, any number of them. Hydrate an interactive component with `client:visible` so it loads
  when the reader reaches it. Two things the check enforces, because they break the page for some readers: under
  `prefers-reduced-motion` a figure must rest in a complete, readable state, and nothing may overflow the page.

  A figure that **plays over time** is built on the kit's clock: `const play = usePlayClock({ total, marks, stops,
  cues })` from `@kern/kit/replay.tsx`. Spread `play.rootProps` on its root and `play.stageProps` on what moves, put
  `play.rw.warp` inside the root, and draw everything from `play.t` (ms). Then play and pause, Space and R, the
  rewind on replay, reduced motion and sound work as in the kit's figures, and `kern check` can visit its moments.
  Two rules:

  - **The picture depends only on `play.t`** (and the props, the layout and choices the reader made outside the
    clock, such as a tab). No `setTimeout`, `Date.now()`, counters moved on each frame or `Math.random()` in what is
    drawn: a thing's place is `(t - start) / (end - start)`, not a value nudged a little per frame. A CSS transition
    inside the figure is seen finished; anything that carries meaning mid-way is driven from `t`. Sound goes in
    `cues`, never in a render. The check seeks some moments twice, from different directions, and warns
    (`clock/pure`) when the two pictures differ.
  - **Name the moments worth checking in `marks`**: the moments where the figure draws the most, the widest, or
    something different (a thing half-way along, the longest label shown, a verdict arriving), usually two or three
    per step. A mark name is lower-case words joined by dashes, at most 40 characters: `step-2-send` is a moment
    inside step 2; `step-N` (the end of step N) comes from `stops`; `start` and `end` are reserved. `kern check`
    visits every mark, runs its overflow, fit and contrast checks there and photographs it.

  A short example, a dot that goes to a server and back:

  ```tsx
  // A request's round trip as one dot on one line: the kit's Scene needs panels, this page needs only the trip.
  import { usePlayClock } from '@kern/kit/replay.tsx';
  import './trip.css';

  const TOTAL = 3000;
  const seg = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

  export default function Trip() {
    const play = usePlayClock({
      total: TOTAL,
      name: 'trip',
      stops: [1500, TOTAL], // two steps: there, and back
      marks: { 'step-1-send': 750, 'step-2-back': 2250 },
      reducedPlay: 'steps', // with reduced motion, Play moves from step end to step end
    });
    const x = seg(play.t, 0, 1500) - seg(play.t, 1500, TOTAL); // 0 at the client, 1 at the server
    return (
      <div className="trip" {...play.rootProps}>
        <div className="trip-stage" {...play.stageProps}>
          <div className="trip-line" />
          <div className="trip-dot" style={{ left: `calc(${x} * (100% - 12px))` }} />
          <p className="trip-label">{play.t < 1500 ? 'Request' : 'Response'}</p>
        </div>
        {play.rw.warp}
        <button type="button" data-kern-play onClick={play.toggle}>
          {play.playing ? 'Pause' : play.finished && !play.idle ? 'Replay' : 'Play'}
        </button>
      </div>
    );
  }
  ```

  `trip.css` sets `.trip-stage { position: relative }` and a 12 px `.trip-dot { position: absolute }`, in tokens.
  The first render is the finished picture (the clock starts at `total`), so the page reads before the script runs;
  once hydrated the figure waits at 0 under its button. `play` also gives `pause`, `replay`, `hold(ms)`, `idle`,
  `playing`, `finished` and, with `stops`, `steps.go(k)` for step buttons. The kit's figures are good models to read:
  `.kern/kit/replay.tsx` (every option is described there), then `.kern/kit/scene/Scene.tsx`.
- **Icons are Lucide icons, and only those.** Import them from `lucide-react` (`import { Check } from
  'lucide-react'`; search the set at lucide.dev), in `.astro` and `.tsx` alike, and size and colour them with
  tokens. Never a Unicode glyph (✓, →, ⚠), an emoji, another icon set, or a drawn SVG standing in for an icon
  Lucide has. Only when Lucide has no icon for the thing may you draw your own: match Lucide's style (24 × 24
  box, 2 px stroke, round caps and joins, no fill, `currentColor`) and say in the component's opening comment
  which icon is yours and that Lucide lacks it. This is about icons; a diagram or chart drawn as SVG is a figure.
- **Other packages:** a project uses the packages Kern comes with (React, `lucide-react`, Astro); it cannot
  install its own. Build what you need from those, or say in your report what the page had to do without.
- **Sound:** a figure that should be audible calls `play(cue)` from `@kern/kit/sound.ts` and carries the
  `data-kern-sound` attribute on its root, which makes the bar show the sound switch.
- The kit's own figures are good models to read before writing one:
  `.kern/kit/trace/Trace.tsx` and `.kern/kit/scene/Scene.tsx`.

**Open every component of your own with a comment** of one to three lines: what it shows, and why the kit's
blocks did not fit. That comment is what a reviewer reads when deciding whether to promote it.

`kern check` lists a page's own components under "Beyond the kit", and `kern custom` shows each with its
comment, size, whether it animates and handles reduced motion, and how many values bypass the tokens. Run
`kern custom` before you finish and fix what it flags. In your report, name each component you built and
say what it explains better than a kit block would.

## What the check enforces

Design is yours; these are not. Each one breaks the page for some reader, so `kern check` fails on it, for kit
blocks and your own components alike. Build with them in mind instead of meeting them at the end:

- **Nothing overflows.** No sideways scroll at 1440 or 390 px; no text spilling out of or clipped by its box; no
  blocks overlapping. This holds at rest and at every named moment of a played figure, and labels in a figure (a
  tag, a status, a step's label) stay on one line. Test your component with its longest real content at phone
  width.
- **No script errors,** no failed requests, nothing logged to the console as an error.
- **Reduced motion.** With `prefers-reduced-motion` set, every animation and transition is off and the figure
  rests in a complete, readable state: the end of the story, not an empty stage.
- **Contrast.** Text meets 4.5:1 and meaningful graphics 3:1, in light **and** dark. A literal colour usually
  fails one of the two; a token does not.
- **Images** have `alt` text and a set size; links to `#ids` point at something.
- **A fast first view:** what loads before the reader scrolls stays under 600 KB. Load heavy things when they
  come into view (`client:visible`, `loading="lazy"`).

**Size limits fit the page, not the other way round.** The size budgets (JavaScript 200 KB, CSS 40 KB, HTML 80 KB,
600 KB before scrolling; all as sent) suit most pages, and a page over one is usually carrying something it does not
need, so first look for that. But a long, detailed page (a full technical reference with dozens of figures and its
own components) may honestly need more, and cutting content or figures to fit a number makes it worse. Then raise
the limit for this project in `kern.json`, only as far as the page needs, and say in your report which limit you
raised and why:

```json
{ "kern": 1, "theme": "relay", "format": "explainer", "budget": { "js": 320, "html": 140 } }
```

The keys are `js`, `css`, `html`, `firstView` and `page`, in KB. The same goes for the advice in this skill that is
given as a number (how many figures, columns, sections or words): it describes a typical page; a detailed one may
go past it when the content needs it. What does not bend is the list above it: overflow, script errors, reduced
motion, contrast and `alt` text break the page for a reader however long it is.

Warnings are advice (a value outside the tokens, a long line, small text, a heavy page): read each one and decide.
Three are about played figures of your own. `clock/missing`: a figure has a play button but no clock, so the check
sees it only at rest; build it on `usePlayClock`. `clock/marks`: a figure has a clock but names no moments (or over
60 of them); give it the two or three per step worth checking. `clock/pure`: a figure drew the same moment
differently when the check reached it from another direction, so its picture depends on something besides its
clock (a timer, a counter, a CSS animation carrying meaning); draw it from `play.t` only.

One thing the check cannot see, so look for it yourself: what the server renders should already make sense, since
a reader may see it before the script loads.

## Writing

- The title says what the page is about in under about 60 characters. The `dek` is one or two sentences saying
  what the reader gets. The `kicker` is the kind of page, optionally with a reading time; `meta` is date and source.
- Lead with the point. Short paragraphs (two to five sentences). Plain words; define a term the first time.
- Section titles are statements or plain labels ("The edge answers first"), not teasers.
- On a long page give each section a `dek`: one line under its heading saying what it covers
  (`<Section … dek="Where a request goes before it reaches the origin.">`).
- Keep `contents` in the front matter in step with the sections: every entry's `id` is a `<Section id>`. Leave
  `contents: []` for a page without a rail. The rail is a line for each section at the window's left edge, on
  desktop only; a line shows its label while the pointer is on it, so keep labels short.
- Text, headings, figures and tables share one left edge. A wide element (`<Figure wide>`, a table) is the text
  column plus the margin beside it, so it reaches to the right only. For a component of your own at that width,
  give its outer element the class `kern-wide`, or set `width: var(--kern-wide);`. Nothing may reach left of the
  text's edge.
- Keep facts from the source exact: numbers, names, dates, code. Don't invent data to fill a block; drop the block.
- Use real typography in prose: curly quotes and apostrophes (’ “ ”), an en dash for ranges, × for "by".

## MDX rules that bite

- Leave a blank line after an opening block tag and before its closing tag when the inside is Markdown
  (`<Section>`, `<Steps>`). Without it the Markdown is not parsed.
- `{` and `<` in prose are read as code. Write `&#123;` and `&lt;`, or put the text in backticks.
- Code goes in `code={`…`}` template literals; escape backticks and `${` inside them with a backslash. Indent the
  whole sample as far as the `code=` line itself (see `kern catalog CodeBlock`); MDX eats that much indentation,
  and a sample written flush left loses its nesting.
- Inline code that itself contains a backtick needs a double-backtick span: ``` `` \` `` ```.
- A `Sidenote` goes inside the paragraph, straight after the word it belongs to, with no space before it. Number
  them 1, 2, 3 down the page.
- Of the kit's blocks, only `Trace` and `Scene` take a `client:` directive. Scene: `client:visible`. Trace:
  `client:visible={{ rootMargin: '800px' }}`, which loads it shortly before it scrolls into view. Your own
  interactive components take `client:visible` too.

## Writing a Trace

A Trace is data in `src/scenes.ts`; read `kern catalog Trace` first. It replays a process: a transcript of steps
on the left, the things those steps touch on the right. To plan one:

1. Write the process as four to seven steps. Each has a `label` for who acts ("You", "Run", "Agent"). A step that
   says something is `say`; a step that does something is `run`, and its `lines` are the real commands or code.
2. List what the steps touch, in the order first touched: files, tools, services. Those are the side `items`. Mark
   the ones that exist beforehand `present: true`; the rest appear when a line first points at them.
3. On each line that reads, writes or creates an item, set `to` to that item's id. Not every line needs one; the
   connectors are the point of the figure, so aim for one or two per `run` step.
4. Give a `run` step a `result` when its output matters, with `tone` if it failed or passed.

### What a Trace can show

A bare trace types text and draws connectors. It can show a good deal more, and a trace that uses what its story
has is the better figure: use these wherever they are true of the process, and leave out the ones that are not.
All of them are data; `kern catalog Trace` has the props.

| The process has… | Give the trace… | The reader sees… |
|---|---|---|
| a model or person deciding before acting | `think: true` on the step | three dots, then the step; one turn in the footer |
| a tool call with arguments | `args` on the step | the arguments, quiet, after the label |
| a script or payload of a size worth knowing | `badge` ("4 lines") | small text at the right of the step's head |
| output that goes somewhere particular | `resultTag` ("in context") | a tag at the right of the result |
| a search or load that brings things in | `adds: [ids]` on the line, `side.meter` | the meter is scanned, found ticks lock in, the items slide in, the count rolls |
| a panel that starts empty | `side.empty` | "nothing else loaded" where the first item will stand |
| a panel that needs one line of explanation | `side.note` | a quiet line under the panel |
| a loop | `repeat: n` on the line | ticks at the line's end fill as it runs |
| a name that refers to something in the panel | `mark: 'name'` with `to` | the word is marked and wired to the item |
| a call with nothing to wire it to | `call: true` on the line | the line is banded while it is out; tallied in the step's head and the footer bar |
| two ways of doing the job | `versus`, with `prompt` and `count` | two transcripts on one clock, each with a bar of turns and calls, a counter and a clock |

Every trace also has, without being asked: a rewind on replay (it un-plays under a band of distortion), Space to
pause and R to replay while the pointer is over it, tips on its buttons, the step at work in full ink while earlier
ones step back, a spinner then a tick on each `run` step, and a glow where a connector leaves its line.

Scene, Gates and Cycle share the rewind, the keys and the tip on the play button. The figures that do not play
(`RankBars`, `Stats`, `Lanes`, the marked lines of a `CodeBlock`) draw themselves in once, the first time they
scroll into view. None of this needs anything from the page; a component of your own can join in by putting
`data-kern-enter` on its root and styling `[data-kern-motion] .yours:not([data-kern-seen])` as its start state
(and `usePlayClock` from `@kern/kit/replay.tsx` for one that plays: see "Beyond the kit").

Keep lines under about 56 characters (about 44 with `versus`). Use real commands, paths and output from the source;
when an example is an illustration, say so in the text. Then look at the
`scene-*-step-*` screenshots: each shows the trace paused at the end of one step, desktop and phone. The last one is
the finished figure, which is also what a reader sees without motion.

## The page bar, and more than one language

Every page has a bar at the top: light or dark, sound (only when the page has a figure that plays: a Trace, Scene, Sequence or Cycle), and a language menu (only
when the page is in more than one language). You do not write it.

A page is in one language unless asked otherwise. To add one:

1. Copy `src/content.mdx` to `src/content.<code>.mdx` (`content.de.mdx`, `content.ta.mdx`) and translate it: the
   frontmatter (title, dek, meta, contents labels) and the prose. Keep ids, imports and block tags as they are.
2. Figures are data, so they are translated as data: export a second object from `src/scenes.ts` (`sessionDe`) and
   use that one in the translated file. Commands, paths and code stay as they are; translate labels, prose lines
   and titles, and pass `labels` for a Trace's controls.
3. In the translated frontmatter, `ui:` gives the page's own fixed words: `ui: { contents: "Inhalt", footer: "…",
   language: "Sprache", mode: "Dunkler Modus", sound: "Ton" }`.
4. If the main language is not English, say so in `content.mdx`: `lang: fr`.

Each language builds to its own folder (`dist/index.html`, `dist/de/index.html`), and `kern check` looks at every
one: screenshots and issues for the others carry the code (`de-desktop-light-01.jpg`). Translations run longer than
English; expect `scene/fit` and `layout/*` issues there and shorten the wording.

## Writing a Scene

A Scene is data in `src/scenes.ts`, read `kern catalog Scene` first. It is a row of panels, the links between
neighbours, and a list of steps. To plan one:

1. Name the two to four parts that take part. Those are the panels, left to right in the order things flow.
2. Write the story as three to six steps, each a one- or two-word `label` and a one-sentence `caption`.
3. For every step, give **every** panel its state: a short `status` with a `tone`, and one or two `lines` of real
   detail (the request, the key, the timing). Carry unchanged panels forward; a panel left out goes blank.
4. For every step, give the links: which one is `active`, the `packet` travelling on it ("GET", "200", "event"),
   `reverse: true` when it travels right to left, `tone: 'positive'` or `'negative'` on a reply whose outcome
   matters, and a `label` for timing or what's happening. Links are neutral; only the packet carries colour.
5. Set `initialStep` to the most telling still: it is what shows where the figure cannot play (no JavaScript,
   reduced motion) and in `kern check`'s screenshots. A reader who can play it sees the start, before anything
   has happened, under the play button.

A panel can hold code, for stories where a program is held, saved, restarted or resumed: mark the panel `wide`,
give its lines `code: true`, and in each step say which line is at work (`focus`) or which it stopped on (`held`,
with a pause mark). `dim: true` makes a panel step back while it is suspended or stopped, and a meter's `note`
says what its cells hold ("script.snapshot"). Keep the code the same in every step and move only the marks.

Keep panel lines under about 22 characters (about 44 in a `wide` panel); they are monospaced and do not wrap. Then look at every
`scene-*-step-*` screenshot, desktop and mobile: each must make sense alone.

## Figures on a phone, and labels

Two things the catalog's examples do not show, and that cost a round of fixes when missed:

- **A Sequence gets narrow.** With four actors on a phone, an actor name has room for about 8 characters and a
  message label for about 10. Name actors shortly ("R", "root", ".com", "ns1") and put the full wording in the
  source lines on the left, which have the room. Three actors or fewer are comfortable.
- **A Scene's link label is a tag, not a sentence.** Keep the `label` on a link to about 5 characters ("GET",
  "304", "4 ms"). A longer one runs over the panels beside it on a desktop, and the check does not always catch
  it: look at the scene screenshots. Timings and explanations go in the panel lines or the step's caption.

`kern check` writes its screenshots as `.jpg` in `.kern/shots/`; `kern shot` writes one `.png` in `.kern/shot/`.
`kern check --no-shots` still prints every issue, without rewriting the screenshots.

## What to look for in the screenshots

- **Top of the page:** title on one or two lines; dek not longer than the title block deserves.
- **Rhythm:** figures and prose take turns; a reader should always know why the next figure is there.
- **Margin:** sidenotes and code notes sit beside their line and don't crowd each other.
- **Numbers:** stat values fit their cell on the phone; bars are sorted and the largest isn't cut off.
- **Tables on the phone:** nothing wraps into three lines; if it does, drop a column or shorten the first one.
- **Code:** indentation is what you wrote; on the phone the lines that matter aren't cut off.
- **Inline code** in prose stays short (a name, a flag); long commands go in a code block.
- **Trace:** no clipped lines; every connector ends on the item its line is about; the finished figure reads top
  to bottom as a story.
- **Scene:** no clipped text in panels; the packet sits on the active link; captions are one or two lines.
- **Dark mode:** look at one dark screenshot; nothing should vanish.

## Delivering

`kern build` (also run by `check`) writes the finished page to `dist/`: `index.html` and an
`_astro` folder of styles, fonts and scripts. That folder is the whole deliverable. It is static and uses relative
addresses, so it can be uploaded as it is to any host, at a domain root or in a sub-folder. Tell the user that path.

The build makes the page smaller to download without changing a pixel: each font file is cut down to the
characters the page shows (and all of ASCII), and PNGs are repacked losslessly. Text files are left for the host to
compress. For pictures, write them in Markdown (`![alt](./pic.png)`) or use Astro's `<Image>`: the build then
resizes and converts them. An `<img src>` of an imported file ships the file as you gave it, so give it one no
larger than twice its shown width.

## Done

- `kern check` exits 0 on a full run: not `--no-browser`, not `--draft`, and not "NOT A FULL CHECK".
- You have looked at the screenshots and fixed what read badly.
- Played figures of your own are built on `usePlayClock` with marks, and `kern check --thorough` has run once; fix
  what it finds in your own figures (report anything it finds in a kit figure).
- If you changed something other parts of the page use, `kern diff previous` shows only the changes you meant.
- No starter text remains; nothing in the page is invented.

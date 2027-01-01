# Release notes

What changed in each version of Kern, newest first, written for the people who use it and the agents that write
pages with it. Versions before 0.1.7 are on the [releases page](https://github.com/zeyrie/kern/releases).

After upgrading (`brew upgrade kern`), run `kern init` once in each project to refresh its skill and instructions.

## 0.2.3

### Figures

- **Scene's links are neutral.** A live link, a link already travelled, the stretch a packet has covered and the dots
  at its ends are drawn in the muted ink instead of the signal orange. The packet is the one bright thing on a link:
  the primary ink in a faint glow, so the eye follows what moves.
- **A packet can show its outcome:** `tone: 'positive'` or `'negative'` on a link tints its packet (a 200 green, an
  error red). The link itself stays neutral, since the same link carries the request out and the reply back.
- Nothing to change in a page: scenes look neutral after upgrading, and `tone` is optional. Pictures saved as a
  baseline before 0.2.3 show every Scene's links and packets as changed once.

### Commands

- **The skill for every folder keeps itself current.** After `brew upgrade kern`, the first `kern` command you run
  brings a skill installed with `kern skill --global` up to the new version and says so in one line. Until now it
  stayed at the old version until you ran `kern skill --global` again. Only a copy you installed is updated: Kern
  adds none, and a link or another skill of that name is still left alone.
- Projects are as before: each keeps its own copy of the skill, which `kern init` refreshes.

## 0.2.2

### The page

- **One left edge.** Text, headings, tables, figures and code now start at the same line. Wide figures and tables
  reach to the right only, into the margin where notes hang, and the text with that margin is centred on the page.
  Since 0.1.7 wide elements were centred on the text, which left every paragraph stepped in on both sides of the
  table or figure next to it. Nothing changes size: text is 680 px wide and wide elements 960 px, as before.
- **For a page's own components at the wide width:** nothing to do. `margin-left: var(--kern-wide-shift);` may stay
  or go; the variable is now always zero.

## 0.2.1

### Commands

- **`kern skill --global`** puts Kern's skill where agents look for your own skills (`~/.agents/skills/kern` and
  `~/.claude/skills/kern`), so an agent started in any folder (OpenCode, Claude Code, Codex, Cursor) knows Kern
  and can start a page without being pointed at a guide first. It is the same skill a project gets. Run it again
  after `brew upgrade kern`; `kern doctor` says when the copy is from another version. `kern skill --remove`
  takes it away, and `kern skill` says where it is. A folder that is a link, or a skill of that name that is not
  Kern's, is never touched.
- Nothing changes for projects: each keeps its own copy of the skill, which `kern init` refreshes.

## 0.2.0

### Played figures

- **Every played figure has a clock you can check.** The kit's Trace, Scene, Sequence, Gates and Cycle now share
  one play clock, and each names its moments worth checking (its marks: `step-2-send`, a packet half-way along its
  link). `kern catalog <block>` lists them. Nothing changes for readers: the figures play, pause, rewind and sound
  as before.
- **For a page's own figures:** `usePlayClock({ total, marks, stops, cues })` from `@kern/kit/replay.tsx` gives play
  and pause, Space and R, the rewind, reduced motion and sound, the same as the kit's figures. Draw everything from
  `play.t` and name its marks, and `kern check` visits its moments too. The skill shows how ("Beyond the kit").

### Commands

- **`kern check` checks figures mid-play.** At every mark of every played figure, at desktop and phone width, it
  runs the overflow, fit and contrast checks and saves a picture (`scene-<k>-at-<mark>-…`). New problems can appear
  in figures that were fine at rest: text that doesn't fit half-way through a step, a label that wraps while a step
  runs. They were there for readers all along. `--no-moments` skips this while drafting (not a full check);
  `--thorough` also checks at 1024 and 1800 px and in dark mode. A check takes longer: a few seconds for a page with
  one played figure, up to about a minute for one with many.
- **`kern shot --seek <mark | ms | 50% | all>`** photographs a played figure paused at a moment, exactly as a play
  would show it; `all` takes one picture per mark.
- **`kern diff`** compares the pictures of the last check with a saved set, pixel by pixel, and writes a report
  with a before | after | diff picture for each change. Save a set with `kern check --baseline <name>`. The
  previous check is always kept as `previous`, so `kern diff previous` shows what your last edit changed.
  Baselines are kept in the project's `.kern/` (or in `KERN_BASELINES`) and never committed. Two checks of an
  unchanged page now give the same pictures byte for byte, so a change `kern diff` reports is a real one: in
  `kern check`'s stills the figures' entrance animations are no longer played (readers still see them).
- **`kern check --all`** and **`kern diff --all <name>`** work on every page in the pages folder; the second
  writes one overview of all of them. `kern check --all` prints one line per page and exits 1 if any page has an
  error.

### For pages

- Nothing to change. A page's own played figure without a clock gets the warning `clock/missing` and is checked at
  rest, as before.

## 0.1.7

### The page

- **Contents rail.** The list of sections beside the text is now a short line for each section at the window's
  left edge, the current one longer and in the accent colour. A line turns into its section's name while the
  pointer or the keyboard is on it. It shows on desktop only: a window at least 1024 px wide with a pointer that
  hovers. Tablets and phones have no contents.
- **Wide figures and tables are centred.** They used to start at the text's left edge and reach into the right
  margin only; now they reach equally to both sides of the text.
- **Section rules and the title block keep to the text column**, so nothing leans right.
- **A table or wide figure after a margin note** starts below the note instead of running under it.
- **Table heads wrap on narrow screens.** Long column heads used to stay on one line and could push a table off a
  phone's screen.
- **For a page's own components at the wide width:** give the outer element the class `kern-wide`, or add
  `margin-left: var(--kern-wide-shift);` next to `width: var(--kern-wide);`. Without it they keep their width but
  are not centred.

### Commands

- **`kern gallery [--open]`**: one overview of the pages in the pages folder, each with its cover, title, format
  and when it was last edited and checked, linked to the built page. It uses each page's last build and check and
  builds nothing.
- **`kern custom --all`**: the components every page in the pages folder has added beyond the kit. Those that
  several pages share come first: they are the candidates for the kit.
- **`kern serve` and `kern check` at the same time.** While `kern serve` runs for a page, `kern check`,
  `kern shot` and `kern build` use the page as it built it instead of building the same folder beside it. They
  wait for a rebuild in progress, and a check looks again if the page is saved while it runs.

### Releases

- A release no longer runs the tests a second time: it waits for the test run of the same commit.
- Every release has release notes: this file, which is also the text of the GitHub release.

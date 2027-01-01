# Plan: moments and baselines (seek contract, moment checks, baseline diff)

Written Jan 1, 2027. **Approved by the owner on Jan 1, 2027 with all twelve decisions (O1–O12, §9) as
recommended**, and built on branch `feat/moments-and-baselines` (O12: the plan travels with the code). When the
build is done, its outcome goes into PLAN.md as a dated section ("Moments and baselines") and this file is removed
in the same pull request.

Three things, in the order they are built:

1. **A seek contract for played figures.** Every played figure, the kit's and a page's own, can be moved to any
   moment of its timeline and draws exactly what a play would show there. It also names the moments worth looking at
   (its *marks*). The CLI switches this on with an init script, as it does `kernStill`, so readers never reach it.
   A shared play clock, `usePlayClock` in `packages/kit/src/replay.tsx`, gives pages the whole thing for free.
2. **The CLI photographs and checks moments.** `kern shot --seek <ms|mark>`. `kern check` visits every figure's
   marks and runs its figure rules at each one, not only at rest.
3. **A baseline diff.** `kern check --baseline <label>` saves a check's pictures, and `kern diff` compares them
   pixel by pixel. It writes a before | after | diff report. Used across the pages folder before a release that
   changes the kit.

## 0. Why: what a proving page measured

A long explainer page with nineteen figures (ten of them played, with their own components) was refactored with a
harness built page-side on the same idea: a `?seek` hook, `el.kernSeek(ms)`, `kernMarks`, `kernTotal`. What it
measured, in general terms:

| | |
|---|---|
| Checking played figures by playing them in real time | 92 minutes of one builder's time |
| The same by seeking | 516 exact moments in 7 minutes |
| A full baseline of the page | 2,643 shots in 4 min 43 s, 330 MB of PNG |
| One figure, all its moments, one context | 10–40 s |
| Determinism | two runs on one machine: 0 of 715 shots differed, not even one pixel |
| Faults the at-rest check missed, found mid-play | text 3 px past a figure's edge; step labels wrapping at 1800 px; seven step tabs overflowing at 1024 px |
| Before the refactor | seven separate play clocks and six looks for play controls on one page |

`kern check` today sees a page's own played figures only at rest: whole-page slices under `window.kernStill`
(`packages/cli/src/browser.mjs:234`). It sees the kit's figures once per step, by clicking step buttons
(`browser.mjs:303-335`). Mid-play is where the faults were.

The kit's five played figures (Trace, Scene, Sequence, Gates, Cycle) already draw themselves from a clock
(PLAN.md §7, Trace: "state is a function of the clock"). Each holds a copy of the same skeleton, about 60 lines:
`clock`, `playing`, `idle`, `reduced`, a `now` ref, `seek`, a requestAnimationFrame loop that fires sound cues, the
`kernStill` test, `useRewind` and `useKeys`. This plan moves that skeleton into one hook and makes the hook
seekable.

---

## 1. The contract

### 1.1 Names

| Name | Where | What |
|---|---|---|
| `window.kernStill` | set by the CLI (exists) | Figures hydrate at rest, in their finished state, and never start by themselves. Unchanged. |
| `window.kernSeek` | set by the CLI (new) | Everything `kernStill` does, and every played figure puts its clock on its root element. Only an init script sets it. |
| `data-kern-clock="<name>"` | the root element of a played figure, rendered on the server | Says "this is a played figure with a clock". The value is its name, or empty. |
| `el.kernClock` | on that element, only under `kernSeek`, once hydrated | The handle: `{ version, name, total, marks, now, seek() }`. |
| marks | `kernClock.marks` | The figure's named moments, in ms. |

No address parameter. The proving page used `?seek`, but anyone can type that into an address. `window.kernSeek`
can only be set by a script that runs before the page's own, which is what Playwright's `addInitScript` is. The
hook's code does ship in the bundle, about 30 lines, but a reader's page never runs it.

### 1.2 Types (kit)

In `packages/kit/src/replay.tsx`:

```ts
/** A played figure's clock as a test sees it. Present only under window.kernSeek. */
export interface KernClock {
  readonly version: 1;
  /** The figure's name (data-kern-clock), or '' for an unnamed one. */
  readonly name: string;
  /** The whole timeline, ms. */
  readonly total: number;
  /** Named moments, ms, each within [0, total]. Insertion order is not meaningful; callers sort by time. */
  readonly marks: Readonly<Record<string, number>>;
  /** Where the clock is now, ms. */
  readonly now: number;
  /**
   * Move to `ms` (clamped to [0, total]) and stay there, paused: no sound, no rewind, no autoplay afterwards, and any
   * still (a step shown by its button) is left. Resolves once the frame at `ms` has been committed and two animation
   * frames have passed, so layout effects (measured connectors) have run.
   */
  seek(ms: number): Promise<void>;
}

declare global {
  interface Window { kernStill?: boolean; kernSeek?: boolean }
  interface HTMLElement { kernClock?: KernClock }
}

/** kern check's stills, or reduced motion: show the finished state. */
export const still: () => boolean;
/** Under window.kernSeek (the CLI's init script only). */
export const seeking: () => boolean;
```

### 1.3 Types (CLI)

In `packages/cli/src/moments.mjs` (new), as JSDoc:

```js
/** @typedef {{ index: number, kind: 'Trace'|'Scene'|'Sequence'|'Gates'|'Cycle'|'Figure', name: string,
 *   total: number, marks: { name: string, at: number }[] }} Clocked  one played figure, marks sorted by time */
/** @typedef {{ figure: number, mark: string, at: number, variant: string, shot?: string }} Moment */
```

`kern check --json` gains `moments: { figures: Clocked[], visited: number, ms: number }`. `ms` is the time the sweep
took.

### 1.4 Marks: how they are named

- A mark name is `[a-z0-9]+(-[a-z0-9]+)*`, at most 40 characters, and unique within its figure. Names become file
  names.
- **`step-N`** (1-based) is the end of step N: what pressing step button N shows. The kit's figures always have these.
  A page's figure gets them from `stops` (below). The check's shot names stay `scene-<k>-step-<N>-<desktop|mobile>.jpg`,
  as today.
- **`step-N-<word>`** is a moment inside step N, such as `step-2-send` for a packet half-way along its link.
- **`start`** (0) and **`end`** (`total`) are reserved. `kern shot --seek` always accepts them. They are swept only
  when a figure declares them. At rest, `end` is what the whole-page slices already show.
- Any other name is the page's own. Kern gives it no meaning. The proving page's `*-dot` and `*-decode` suffixes,
  which drive its own assertions, stay page-side.
- **Choosing marks** (for the skill): the moments where the figure draws the most, or the widest, or something
  different: a packet half-way along, a line half typed, the longest label shown, a verdict arriving, the moment
  before a step ends. Leave out the moments in between. A typical step has two or three.

What the kit's figures mark, derived from their own timelines (each figure's plan already has the times):

| Figure | Marks per step (variant, case) | From |
|---|---|---|
| Trace | `step-N-think` (the dots, when the step has `think`); `step-N-type` (the longest line half typed); `step-N-wire` (a connector half-way, when the step has one); `step-N` (`span.end - 1`, as `jump` does today) | `plan()` in `trace/Trace.tsx` |
| Scene | `step-N-send` (the packet half-way: `leave + (land - leave) / 2`); `step-N-land` (`land + 300`, the receiving panel lit); `step-N` (the end of the step) | `leave`, `land`, `dwell` in `scene/Scene.tsx` |
| Sequence | `step-N-type` (the source half typed); `step-N-draw` (the last message half drawn); `step-N-look-K` (the glass over finding K); `step-N-iris` (the iris half closed, when another variant follows); `step-N` | `plan()`'s `types`, `draws`, `looks` and `offset` in `sequence/Sequence.tsx` |
| Gates | `step-N-hit` (the case meeting its gate); `step-N` | the case timeline in `gates/Gates.tsx` |
| Cycle | `step-N-send` (half-way round); `step-N` | `leave` and `land` in `cycle/Cycle.tsx` |

Versus Trace (two transcripts on one clock) marks the longer one. Its steps, the ones the step buttons show, are the
main transcript's.

### 1.5 Time-purity

**The rule:** during one page load, a played figure's picture at time `t` depends only on `t`, its props, its
layout (measured sizes), and choices the reader made outside the clock (a tab, a mode). It does not depend on how the
clock got to `t`: loaded there, sought there after other moments, played there, or rewound there.

Sources that break it, and what to do instead:

| Breaks it | Instead |
|---|---|
| `setTimeout`, `setInterval`, `Date.now()`, `performance.now()` inside drawing | a time on the clock: `seg(t, a, b)` |
| State that changes per frame (a counter incremented on each tick, the "last step seen") | compute it from `t` |
| `Math.random()` in what is drawn | a fixed seed, or a value derived from the data |
| A CSS transition or keyframe that carries meaning mid-flight | drive it from `t`. CSS motion inside a figure is treated as decoration: at each moment the check *finishes* finite CSS animations and transitions, and pauses infinite ones at 0 (§3.3). So a CSS fade is always seen as arrived. |
| Sound fired from a render | the clock's `cues`. They fire only while it plays, never on seek. |

**How it is documented:** in the skill ("Beyond the kit", §4), in `usePlayClock`'s opening comment, and in PLAN.md.

**How it is tested:**

- **In every check (cheap):** the purity probe. After a figure's sweep, the check seeks again, in reverse order, to
  three of its marks: the first, the middle one, and the last but one. It compares each element picture with the
  sweep's in memory (PNG buffers, threshold 0). A difference gives the `clock/pure` warning: "Figure 3 draws
  `step-2-send` differently when reached from a later moment: its picture depends on something other than its clock
  (a timer, a counter, a CSS animation carrying meaning)". The cost is three more pictures per figure, at 1440 only.
- **In Kern's tests:** every kit figure, every mark, against a fresh load seeking straight to it: identical
  (`pages.test.mjs`, §5). It is an error for the kit, so kit figures never raise `clock/pure`.
- **Step ends equal stills:** for each kit figure, the `step-N` mark's picture equals the picture from pressing step
  button N. This already holds for Trace (`jump` seeks to `span.end - 1`). Scene, Gates, Cycle and Sequence keep a
  separate `still` state for their buttons and their first render. Where the two pictures differ, the figure is
  changed so that a played step ends on its still. A reader would also see the jump at the end of a played step.

### 1.6 Figures without a clock

- **The kit's own:** all five have one after this plan. A test fails if a `[data-kern-steps]` kit figure lacks
  `data-kern-clock`.
- **A page's played figure without a clock** (an element with `[data-kern-play]` or `[data-kern-steps]` that has no
  `[data-kern-clock]` around it): checked as today, at rest plus step clicks. It gets one warning, `clock/missing`:
  "Figure 4 plays, but has no clock, so kern check sees it only at rest. Build it on usePlayClock from
  @kern/kit/replay.tsx (see the skill, 'Beyond the kit')." A warning, not an error: such a figure works for readers.
- **A figure with a clock that never hydrates** (`data-kern-clock` is in the server HTML, but no `kernClock` appears
  within 10 s of scrolling to it): the error `clock/hydrate`, with the fix `client:visible`, like today's
  `scene/steps`.
- **A clock with no marks** beyond the reserved ones: swept at `step-N` when it has stops. Otherwise it gets
  `clock/marks`, a warning: "Figure 5 has a clock but no marks: name the moments worth checking (marks)".
- **Too many marks** (over 60): the warning `clock/marks` ("the check visits every one; 60 marks take about 20 s per
  width"). No cap: the page decides.

---

## 2. Kit changes, file by file

### 2.1 `packages/kit/src/replay.tsx`: `usePlayClock`

**It wraps `useRewind` and `useKeys`; it does not replace them.** Both stay exported and unchanged, so a figure
that wants only rewind keeps working. `usePlayClock` calls them.

It is built from the proving page's `usePlayClock` (clock, hydrate-to-start, autoplay on view, `hold`, `stops`
with reduced-motion stepping, cues, the seek hook), generalised for the kit's figures. As built (U2):

```ts
export const still: () => boolean;    // window.kernStill, or prefers-reduced-motion
export const seeking: () => boolean;  // window.kernSeek
export interface KernClock { /* §1.2 */ }

export type PlayOptions = {
  total: number;
  /** data-kern-clock's value: the figure's name in kern check's messages. */
  name?: string;
  /** 'press' (default): waits under its play button, as the kit's figures do (PLAN §3, principle 6).
   *  'view': plays once when 40 % of it is on screen or it fills 40 % of the window, unless the reader touched it. */
  autoplay?: 'press' | 'view';
  /** t before hydration, under still() and under kernSeek until a seek. Default total: the finished picture. */
  initial?: number;
  /** Step ends, ms, ascending. Gives `steps` and the marks step-1 … step-N (each at its end - 1; the last at total). */
  stops?: number[];
  /** What Play does under reduced motion. 'time' (default): plays in time, and the figure maps t itself (the kit's
   *  figures show each step as a still). 'steps': moves from stop to stop, holding each `stopHold`. 'end': shows only
   *  the finished picture. */
  reducedPlay?: 'time' | 'steps' | 'end';
  stopHold?: number;               // default 1600
  /** Playback speed (Trace's `speed`). */
  speed?: number;
  /** Sounds at points on the timeline, played while the clock plays through them (never on a seek or a rewind). */
  cues?: { at: number; cue: Cue }[];
  /** Called on every frame while playing (never on a seek or a rewind), for sound that follows spans rather than
   *  points (Trace's and Sequence's typing). Never for drawing. */
  onTick?: (from: number, to: number) => void;
  /** Named moments (§1.4). Merged with the step-N marks from stops; a name given here wins. Rounded to whole ms. */
  marks?: Record<string, number>;
  /** What a seek does, when the figure has more than a clock (a still step to leave). Default: hold(ms). */
  onSeek?: (ms: number) => void;
  /** Called each time it starts playing. */
  onStart?: () => void;
  /** false: the figure wires Space and R itself with useKeys, around its own toggle and replay. Default true. */
  keys?: boolean;
};

export type Play = {
  t: number; now: MutableRefObject<number>;
  playing: boolean; busy: boolean; finished: boolean; idle: boolean; ready: boolean; reduced: boolean;
  touched: MutableRefObject<boolean>; started: MutableRefObject<boolean>;
  rw: ReturnType<typeof useRewind>;
  play(from?: number): void; pause(): void; toggle(): void; replay(): void;
  hold(at?: number): void;
  /** go(k) is 0-based: rests at the end of step k (step-(k+1)). */
  steps: { done: number; count: number; go(k: number): void } | null;
  /** Spread on the figure's root: ref, data-kern-clock, data-kern-rewind, data-idle. */
  rootProps: { ref: RefObject<HTMLDivElement | null>; 'data-kern-clock': string; 'data-kern-rewind'?: true; 'data-idle'?: true };
  /** Spread on the stage: ref and the rewind's style. Put rw.warp anywhere inside the root. */
  stageProps: { ref: RefObject<HTMLDivElement | null>; style?: CSSProperties };
};

export function usePlayClock(o: PlayOptions): Play;
```

What it does, in the order of the code:

1. **State:** `t`, `playing`, `idle`, `ready`, `reduced` (following the media query as it changes), plus a `now` ref,
   `touched` and `started`. It starts at `initial` (default `total`), so the server render and the first client
   render are the finished picture.
2. **Hydrated:** under `still()` (kernStill or reduced motion), or `seeking()`, it stays at `initial` and never
   autoplays. Otherwise it goes back to 0 and sets `idle`. `ready` is set after two frames. With `autoplay: 'view'`
   an IntersectionObserver (40 %, or 40 % of the window) starts it once, unless the reader touched the figure.
3. **The frame loop:** while `playing`, `t += clamp(dt, 0, 64) × speed`. Cues between the last `t` and the new one
   are played, then `onTick(from, to)`. Under reduced motion `reducedPlay` decides: `'time'` as with motion,
   `'steps'` from stop to stop, `'end'` straight to `total`. It ends at `total`.
4. **Rewind and keys:** `useRewind(stage, now, total, set, () => setPlaying(true))`, and, unless `keys: false`,
   `useKeys(root, toggle, replay)`. `replay()` plays from 0 when waiting, at 0 or under reduced motion; otherwise it
   rewinds, then plays. `hold(at)` stops play and any rewind and rests at `at`.
5. **The handle:** under `seeking()`, a `useEffect` with no dependency list puts a fresh `kernClock` on
   `root.current` after every render. `seek(ms)` stores a resolver, calls `onSeek ?? hold` with the clamped ms, forces
   a render (so a seek to where it already is resolves too), and resolves from that effect once `t === ms` has
   rendered, after two `requestAnimationFrame`s. `seek` never plays a cue, never calls `onTick` and never starts a
   rewind; it sets `touched`, so nothing autoplays afterwards.
6. **Reduced motion and seek:** a figure that maps `t` to stop ends under reduced motion (Trace does) does the same
   when sought. The check sweeps only its motion variants (§3.3).

What is deliberately *not* in the kit hook: the proving page's `PlayBox`, `PlayControls` (its control look) and
`useSaid` (its live sentence). They are components, not the contract. They can be promoted later as a figure frame,
in a plan of their own (decision O8).

Its opening comment states the time-purity rule (§1.5) in four lines, with an example.

### 2.2 The five kit figures

Each one drops its own `clock`, `playing`, `idle`, `reduced`, `now`, `seek`, frame loop and `kernStill` test (about
50–70 lines each) and calls `usePlayClock`. Each keeps its own reduced mapping (reading `play.reduced`) and, except
Trace, its `still` step state, cleared on hydration unless `still()`. Each spreads `{...play.rootProps}` on its root
(which gives it `data-kern-clock`) and `{...play.stageProps}` on its stage, and passes its marks (§1.4). Each keeps its
own controls: it passes `keys: false` and calls `useKeys` with its own `toggle` and `replay`, built from the hook's
`play`, `pause`, `hold` and `replay` (Scene's replay from a still holds at the end of that step first, then
`play.replay()`).

| File | Clock options | Seek | Notes |
|---|---|---|---|
| `trace/Trace.tsx` | `total`, `speed`, `cues`, `stops` = the main transcript's step ends, `onTick` for the typing sound (kept as a span, so it sounds as before) | default `hold` | `jump()` is `play.hold(stepEnd)`; the last step's mark is what `jump` seeks (the main transcript's total with `versus`). Its `held` (paused) state stays its own. No still state. |
| `scene/Scene.tsx` | `total = steps.length × dwell`, `initial: 0`, `stops`, `cues` | `onSeek: ms => { setStill(null); play.hold(ms) }` | `initialStep` still stays for the first render and no-JS. |
| `sequence/Sequence.tsx` | `total`, `initial: 0`, `stops` = each variant's end, `cues`, `onTick` (typing, as Trace) | as Scene | The glass positions are measured in a layout effect. `seek` resolves after two frames, so they are in place. |
| `gates/Gates.tsx` | `total = cases × dwell`, `initial: 0`, `stops`, `cues` | as Scene | `step-N-hit` is the first deciding gate (a risk that fires, a fit that falls short) lighting; none when no gate decides. |
| `cycle/Cycle.tsx` | `total = steps × dwell`, `initial: 0`, `stops`, `cues` | as Scene | `step-N-send` only for a step whose marker travels. |

**Step ends against stills (measured in U2, fixture of all five at 1440, 0-pixel threshold):** Trace: every step
equal. Gates and Cycle: equal once the progress line over the current step is gone at the step's last moment (the
played side; done in U2, a reader can't see one frame of it). Still different: Scene's packet fades out as it lands while
its still shows it resting on the link (every step); Sequence's iris is closed at the end of a variant that another
follows; and at `total` the played Scene and Cycle mark the last log line done while the last step's still shows it
active. **Lead's decision (Jan 1, 2027):** these stay as they are in 0.2.0. Making them equal would change what
readers see while a figure plays (a snap to the still at each step's end, or a restyled finished figure), which is a
design change of its own, not part of this work. The tests assert "a played step ends on its still" for the steps
where it holds and list these as known exceptions; the `step-N` marks are still the moment just before the next
step, so the check sees the played end, which is what a reader sees.

**No change a reader can see.** This is proven with the baseline diff, not by eye. U1 (§7.1) lands first. Then
baselines of `pages/` and the owner's pages folder are taken with the 0.1.7 kit. After U2, `kern diff` has to
show 0 changed pictures, except where a step's played end is made equal to its still (§1.5). Those are listed
in the pull request.

### 2.3 `kernStill` and seek

- `kernStill` keeps its meaning: rest in the finished picture and do not start. `Page.astro:39` (the enter effects)
  and every clock read it through `still()`.
- `kernSeek` is a superset: the check and `kern shot --seek` set both, so whole-page pictures stay exactly as today,
  and every clocked figure also gets its handle.
- A figure without a clock reads only `kernStill`, as today.

### 2.4 `packages/kit/catalog.json`

There is no new block: `usePlayClock` is a hook, not a block. Each of the five played blocks gains
`"marks": "step-N (the end of step N), step-N-send (…), …"`. Agents can then name marks for `kern shot --seek`
without reading the source. The top-level `note` gains one sentence: "A played figure of the page's own is built on
usePlayClock from @kern/kit/replay.tsx (see the skill)." The builder checks whether `cli.test.mjs` validates block
fields; if it does, the test is extended to require `marks` on blocks that have `data-kern-steps`.

---

## 3. CLI changes, file by file

### 3.1 `packages/cli/src/moments.mjs` (new): the code shared by shot and check (as built, U3)

- `SEEK_INIT`: the init script, `window.kernStill = true; window.kernSeek = true`. Every variant of the check
  loads with it (it replaced the `kernStill` script); `kern shot` loads with it when a step is `--seek`.
- `FIGURES`: `[data-kern-steps], [data-kern-clock]` that are not inside another match, in page order. `k` in
  `scene-<k>-…` numbers these; for pages with only kit figures it is the old numbering.
- `kindOf(el)`: Trace, Scene, Sequence, Gates, Cycle from the kit's class names, else Figure.
- `figureList(page)`: `[{ index, kind, name, clock, stepped, hasSteps, clockIndex }]` (`clockIndex`: the place
  among every `[data-kern-clock]`, for the `--at '[data-kern-clock] >> nth=<i>'` in fixes).
- `waitForClock(locator, 10_000)` → `{ name, total, marks: [{ name, at }] }` in time order, or null.
- `resolveMoment(clock, value)`: `1200`, `1200ms`, `50%`, `start`, `end`, a mark name; an unknown name throws a
  `KernError` listing the marks with their ms.
- `settleFigure(locator)`: up to five rounds of two frames, then every finite animation under the figure
  `finish()`ed, infinite ones paused at 0, SVG `pauseAnimations()` and `setCurrentTime(0)`; it stops when a round
  finished nothing, then two frames. Whole-page slices keep `settle()`.
- `seekTo(locator, ms)`: `kernClock.seek(ms)` raced against 5 s (a `clock/seek` error instead of a hung check), then
  `settleFigure`.
- `sceneFit(scene)`: moved here unchanged; `browser.mjs` imports it for the step clicks.
- `figureRules(el)`, in the page, at each moment (`rulesAt` puts `sceneFit` into the page first, as source over
  the debugging protocol, so a page's script policy cannot stop it):
  - everything `sceneFit` returns, as `scene/fit`;
  - **`figure/spill`**: an element's visible box (its rect cut by every ancestor up to the figure whose `overflow-x`
    is not `visible`) reaching more than 1 px past the figure's left or right edge. It skips `.kern-sr`,
    `.kern-warp`, elements without client rects, `display: none`, `visibility: hidden`, anything in a closed
    `<details>`, SVG descendants, and (added in U3) anything at `opacity: 0` inside the figure. Outermost offenders
    only, at most three.
  - **`figure/wrap`**: a `.kern-tag`, `.kern-scene-status`, `[data-kern-step]` or `[data-kern-fit]` element that
    contains no other of them, whose text is broken onto more than one line (counted from each text node's line
    boxes). U3 changed two things from the first form (box height over 1.6 line heights), both after the repo's
    pages raised false errors: the height also counted fixed-size chips (Trace's step numerals) and lists of items;
    and labels that wrap at rest are the page's design, not a moment's fault (a figure's title on a phone, a Trace
    code line wrapping in a narrow transcript). So each figure is first seen at rest (`seek(total)`), and a wrap is
    reported only where rest does not have it, except a step button's label, which is reported even when it wraps
    at rest too (the "step labels wrapping" fault).
  - **`layout/overflow`**: `document.documentElement.scrollWidth > innerWidth + 1` at this moment.
  - (`layout/spill` inside the figure, §3.1 of the first plan, was not built: the rules above covered every fault the
    proving page found, and it fired on nothing the others did not.)
- `contrastAt(page, locator)`: axe `color-contrast` on the figure element. U3 leaves out text the figure dims at that
  moment (an opacity under 1 on it or an ancestor inside the figure): the kit dims a step not reached yet or one
  already done (Trace on the phone at 2.0:1, Gates' unlit rows at 1.9:1), and the same text is checked at full
  strength at rest. This is a judgement call, listed for the owner; without it the two example pages fail.
- `figurePng`, `capturing(page, on)`: the probe's in-memory PNG, and `data-kern-capture` on or off. The sweep hides
  the page bar once per figure rather than around each picture.
- `probeMarks(marks)`, `purityProbe(locator, marks, pictures)`: §1.5, byte for byte (`Buffer.equals`).
- **Partial raster off** (`chromium.mjs: launch`, `--disable-partial-raster`): found in U3. With it on, Chromium
  repaints only what changed and rounds anti-aliased edges next to it differently, by up to 11/255 on up to 20
  pixels, so a mark reached twice gave different bytes and the probe fired on the kit's own Scene and Cycle. With it
  off, every mark of all five figures and the example page's Scene is byte-equal forwards and backwards. Whole-page
  pictures against a baseline made without it: 0 changed; some bytes differ within tolerance ("under": slices 0.007 %
  at most, step pictures 0 %).

Messages name the figure and the moment, and the fix gives the command that shows it:
`Scene (playable figure 2 on the page), at step-3-send (4150 ms) on the phone: "queued for retry" is wider than its
panel.`, fix `… See it: kern shot --at '[data-kern-clock] >> nth=1' --seek step-3-send --phone`.

### 3.2 `packages/cli/src/shot.mjs` and `cli.mjs: shot` (as built)

- A new ordered step `{ do: 'seek', value }` (`--seek`, multiple), so `--seek step-2 --hover '.x'` works.
  `cli.mjs` checks its form before anything is built: `/^(\d+(ms)?|\d+(\.\d+)?%|all|[a-z0-9]+(-[a-z0-9]+)*)$/`, at
  most 40 characters, else exit 2 with `--seek needs a mark name, a time (1200, 1200ms) or a share (50%), got "…".`
- Any seek step: the page loads with `SEEK_INIT` (so `--still` is implied). The clock: `--at`'s element if it has
  `data-kern-clock`, else its closest one, else the first inside it; without `--at`, the page's only clock, and the
  picture is of that figure. None or several: a `KernError` listing `[data-kern-clock] >> nth=<i> (<kind> "<name>")`.
  Then scroll, wait for the handle (10 s, else "never woke up" with the `client:visible` fix), `resolveMoment`,
  `seekTo`. No 350 ms wait after a seek: it is settled.
- `--seek all` (the only seek): one PNG per mark in time order into `.kern/shot/<name or figure-<i+1>>/<NN>-<mark>.png`;
  with `--out`, an error. Returns `{ files, file: files[0], width, height, errors }`.

### 3.3 `packages/cli/src/browser.mjs` and `index.mjs: check`: the moment sweep (as built)

Every variant loads with `SEEK_INIT`. In the variants that click steps or sweep, a loop over `figureList(page)`, per
figure:

1. **Hydrate:** scroll it into view; with `data-kern-clock` and moments on, wait for the handle (`clock/hydrate`
   error after 10 s; its sweep is skipped).
2. **Steps**, exactly as before, in the `scenes` variants: click each step button, `scene/steps`, `scene/fit`, and the
   picture `scene-<k>-step-<N>-<desktop|mobile>.jpg`. Step pictures stay for every figure, clock or not, so every
   picture made before keeps its name and content (a step's still and its played end differ on some figures, §2.2,
   and both are worth seeing).
3. **Moments** (the variant sweeps and the figure has a clock): the page bar hidden; the figure seen at rest
   (`seek(total)`, for `figure/wrap`); then for each mark in time order `seekTo`, `figureRules`, `contrastAt` (not in
   the 1024 and 1800 variants), and in the `scenes` variants the picture
   `scene-<k>-at-<mark>-<desktop|mobile>.jpg` (language prefix as before), for every mark including `step-N`.
4. **Purity probe** in desktop-light: PNGs at the first, middle and last-but-one marks during the sweep, then again in
   reverse order; any difference is the `clock/pure` warning. Finally `seek(total)`.

Once per page in desktop-light: `clock/missing` (a `[data-kern-play]` with no `[data-kern-clock]` around it, named
by its figure or "A figure"), `clock/marks` (no marks, or only `step-N` ones and no step buttons; or more than 60).

**Which variants sweep:**

| Variant | Default | `--thorough` |
|---|---|---|
| desktop-light 1440, mobile-light 390 | steps + moments: rules, contrast, pictures | same |
| desktop-dark 1440 | rest only | + moments: rules, contrast |
| mobile-dark 390, reduced motion | rest only | rest only |
| narrow-light 1024 × 1000, wide-light 1800 × 1100 (`sweepOnly`) | not run | at-rest `inspect()` + moment rules; no slices, whole-page axe, steps or pictures, and no `heights` |

`--no-moments`: no sweep anywhere (step clicks and step pictures still happen), `moments: null` in the result,
`check.json` `full: false`, and the line "Moments inside played figures were not checked (--no-moments): not a
full check." The human output adds "Moments: <visited> visited in <n> played figure(s) (<s> s)."

`--json` gains `moments: { figures: [{ index, kind, name, total, marks, ms }], visited, ms }`: `figures` and each
figure's `ms` (its sweep and probe) from desktop-light; `visited` counts the marks visited in every variant (the
probe's and the at-rest seeks are not counted); `ms` is all sweeping in all variants.

**What it costs (measured in U3, Jan 1, 2027, one Mac, a sequential check, wall time of `./kern check`):**

| Page | `--no-moments` | default | `--thorough` | marks visited (default / thorough) | sweep time (default / thorough) |
|---|---|---|---|---|---|
| `cache-explainer` (one Scene, 12 marks) | 15.0 s | 21.2 s (+6.2) | 29.5 s (+14.5) | 24 / 60 | 6.1 s / 11.7 s |
| `trace-effects` (three Traces, a Scene, a Sequence, 59 marks) | 41.0 s | 75.8 s (+34.8) | 108.3 s (+67.3) | 118 / 295 | 34.6 s / 63.3 s |
| five-figure fixture (33 marks) | 19.6 s | 39.0 s (+19.4) | 57.8 s (+38.2) | 66 / 165 | 19.4 s / 35.8 s |

About 0.2–0.3 s per moment per variant, as estimated. The sweep adds 35 s on `trace-effects`, under the 60 s that
would have called for parallel variants, so the check stays sequential.

**What the sweep found on the repo's pages:** the default check passes on both. `--thorough` finds real faults in
the kit's Scene at 1024 px on both pages: panel text wider than its panel (`cache-control: 60 s`, `Receiving`, code
lines in trace-effects' Scene) and the step labels "Origin renders" and "Stored at edge" wrapping (which they do
at rest at that width too). They are left for a kit change; nothing in U3 changes the kit.

### 3.4 `packages/cli/src/diff.mjs` (new), `index.mjs: diff`, `check --baseline`

**Shape (the plan's pick, decision O4):**

- `kern check [dir] --baseline [label]`: after the check, its pictures and a manifest are saved as the baseline
  `label` (default `baseline`). A label that is already there is replaced, and the output says so.
- `kern diff [dir] [label] [--to <label>] [--threshold 16] [--tolerance 0.05] [--open]`: compares the last check's
  pictures with the baseline `label`, or baseline `label` with baseline `--to`. It builds and checks nothing. It
  writes the report and **exits 1 when any picture changed beyond tolerance**, so it can gate a release script.
- `kern check --all`, `kern diff --all <label>`: every page in the pages folder, one after another. Two changes to
  `check --all`: one line per page in the output, and an exit code of 1 if any page has an error.
- **`previous`, kept automatically:** each `kern check` moves the last check's pictures to the baseline `previous`
  before writing new ones. This is a rename, not a copy. `kern diff previous` then answers "what did my edit change"
  with no setup (decision O5).

Why not `kern check --against`: it would only be `check` followed by `diff`, and it would make `check`'s exit code
mean two things. `kern diff` alone can't save pictures, and `check --baseline` puts saving where the pictures are
made.

**Where baselines live:** `.kern/baselines/<label>/` in the project. `kern init`'s `.gitignore` already excludes
`.kern/`, so they are never committed. `KERN_BASELINES=<folder>` puts them in `<folder>/<page>/<label>/` instead,
for a large disk or a release run. A label is `[a-z0-9][a-z0-9._-]*` (so `0.1.7` works); anything else is a usage
error.

**What is saved:** the check's JPEGs as they are (decision O11), plus `baseline.json`:
`{ kern, kit (the stamp prepare() writes), browser: { name, version }, platform, arch, at, variants, heights: { [variant]: px },
figures: Clocked[], shots: [{ file, sha1 }] }`. `check.json` gains `heights` so the diff can explain moved slices.

**The comparison:**

- Same bytes (sha1): same. JPEG encodes the same pixels to the same bytes, so most pictures cost a hash.
- Otherwise decode both with sharp and compare raw RGBA. A pixel differs when any channel differs by more than
  `threshold`/255 (default 16). A picture fails when more than `tolerance` % of its pixels differ (default 0.05 %).
  A size change, or a picture missing on either side, always fails.
  JPEG keeps a change within its 8 × 8 (16 × 16 chroma) blocks, so a real change stays local. Identical input gives
  0. The proving page used 10/255 and 0.02 % for PNG, and 24/255 and 0.1 % for `kern check`'s JPEGs. The defaults
  sit between the two and are confirmed in U1 on `pages/`.
- **Whole-page slices after a height change:** when `heights` differ, slices from the first differing one onwards
  are grouped as "moved: the page is 240 px taller at desktop-light from slice 03". They are listed and not counted
  one by one. Figure pictures are element pictures, so they do not move with the page.
- **The browser differs** between baseline and now (name or major version): the report says so at the top
  ("the baseline was made with Chrome 141, this check with Chrome 143: some differences may be the browser's"),
  and the exit code is unchanged.

**The report** (`diff.mjs`, token CSS like `gallery.mjs`):

- `.kern/diff/<label>/index.html`: counts at the top (same, changed, moved, missing, new). Then one section per
  figure and one for the page slices, the largest change first, each changed picture as before | after | diff with
  its percentage.
- `.kern/diff/<label>/<picture>.png`: a **triptych** per changed picture. Agents look at images, not HTML, so each
  change is one PNG they can open. It is made with sharp `composite`, with 16 px gaps and a one-line label strip
  drawn by sharp from SVG text.
- The diff image is the after picture dimmed towards mid grey (30 %), with changed pixels in red: the proving
  harness's rendering, readable on light and dark pictures.
- `diff.json`: every comparison with its status and percentage.
- `--all` writes `<cacheDir>/diff/<label>/index.html`: one card per page (its cover and its counts), linking each
  page's report. It is the `kern gallery` layout, so both share `gallery.mjs`'s CSS and card. This is the overview
  across pages the owner asked about. `kern gallery` itself is unchanged.
- No contact sheets: the triptychs and the HTML page cover both readers (decision O11).

**sharp:** Kern gets it through Astro. `slim.mjs:94-97` already loads it that way, and that loader moves to a shared
`images.mjs`, used by `slim.mjs` and `diff.mjs`. There is no new dependency. If sharp can't be loaded, `kern diff`
fails with a `KernError` that names `kern doctor`, and `doctor` gains an "images (sharp)" line.

### 3.5 `cli.mjs`, `man/kern.1`, help text

- `check`: `--baseline [label]`, `--all`, `--no-moments`, `--thorough` (help and man page, one line each).
- `shot`: `--seek <mark | ms | 50% | all>` in the steps list.
- `diff`: a new command line in the help, the man page and `AGENT-GUIDE.md` (the tests check that all three name the
  same commands).
- Print for `check`: "Moments: 24 visited in 1 played figure(s) (6.1 s)." Print for `diff`: "12 of 310 pictures
  changed; report: .kern/diff/before/index.html; the changes: .kern/diff/before/*.png".

---

## 4. Skill and docs

- **`skill/SKILL.md`**
  - **"The loop", step 6:** the `scene-*` pictures now include moments inside steps; look at the ones the check
    names.
  - **The shot section:** add `kern shot --at '.kern-scene' --seek step-2-send` and `kern shot --at '.my-figure'
    --seek all`, and one line: "--seek moves a played figure to a moment, paused, exactly as a play would show it:
    a mark name, a time in ms, or a share like 50%."
  - **"Beyond the kit":** the bullet "Animation is welcome" gains a paragraph, about 12 lines:
    > A figure that plays over time is built on the kit's clock: `const play = usePlayClock({ total, marks, stops,
    > cues })` from `@kern/kit/replay.tsx`; spread `play.rootProps` on its root and `play.stageProps` on what
    > moves, and draw everything from `play.t`. Then Play, Pause, Space and R, rewind, reduced motion and sound work
    > as in the kit's figures, and `kern check` can visit its moments. Two rules: the picture depends only on `t` (no
    > timers, counters or `Date.now()` in what is drawn; a CSS transition is seen finished); and name the moments
    > worth checking in `marks` (`step-2-send`: a thing half-way, the longest label shown, a verdict arriving).
    >
    > Then follow a short example (a dot along a line, with two marks).
    >
    > The kit's figures are good models to read: `.kern/kit/replay.tsx`, then `.kern/kit/scene/Scene.tsx`.
  - **"What the check enforces":** "Nothing overflows" gains "at rest and at every named moment of a played figure;
    labels in a figure stay on one line". Add `clock/missing` and `clock/pure` to the warnings paragraph.
  - **"Done":** add "Played figures of your own have a clock with marks, and a `kern check --thorough` passed once.
    If you changed what other parts of the page use, `kern diff previous` shows only the changes you meant."
- **`AGENT-GUIDE.md`:** `kern diff` in its commands. A test checks that every command it names exists.
- **`README.md`:** `kern diff` and `kern check --baseline` under commands.
- **`AGENTS.md`:** "Commands" gets `kern diff`, the new flags of `check` and `kern shot --seek`, and the
  "Releasing" addition in §7. "Conventions" gets one line: "Every played figure in the kit is built on
  `usePlayClock` and names its marks; its picture depends only on its clock."
- **`PLAN.md`:** §7 "CLI", check step 4, gains the moment sweep. §7 "Trace": the `kernStill` paragraph names
  `kernSeek`. There is a new dated section "Moments and baselines (Jan 2027)" with the measured times from U1 and
  U3. §8 drops nothing.
- **`catalog.json`:** §2.4.
- **`man/kern.1`:** §3.5.

---

## 5. Tests

Fast tests stay fast (no build, no browser). Pages tests use real projects made by `kern init` in temporary folders,
the real CLI, and the real browser (`helpers.mjs`). Nothing is mocked. Some test fixtures need Gates and Cycle, which
no example page uses: a fixture project in the test writes them from their `catalog.json` examples.

### `packages/cli/test/cli.test.mjs` (fast)

| Test | Asserts | Proves |
|---|---|---|
| help, man and guide name `diff` | the existing tests pass with the new command | docs and CLI in step |
| `diff` on pictures written by the test | A project (`kern init`). sharp writes JPEGs into `.kern/shots/` and `.kern/baselines/b/` with a `baseline.json`. Identical: exit 0, `same` = n. One 40 × 40 block changed: exit 1, that picture `changed`, percentage > tolerance, its triptych PNG exists and is 3 × wide + gaps, `index.html` names it. A 2 px change: exit 0 (under tolerance). A size change: `size`, exit 1. A file missing in either side: `missing-*`, exit 1. `--tolerance 100`: exit 0. | the comparison, tolerance, statuses, report files and exit codes |
| slices after a height change | the baseline's `heights` differ: later slices are reported as `moved` under one heading, not as n changes | moved pages read as one change |
| browser version differs | the report's top line names both versions; the exit code is the same as without it | the flake warning |
| labels | `kern check --baseline '../x'` and `kern diff 'a b'` exit 2 with a message | labels can't escape `.kern/baselines` |
| `shot --seek` usage | `--seek ''` and `--seek '%'` exit 2 before any build | fast validation |

### `packages/cli/test/pages.test.mjs` (browser)

| Test | Asserts | Proves |
|---|---|---|
| the example page passes (update) | `issues` empty; `scene-1-step-1…4-{desktop,mobile}.jpg` still there (8, same names); moment pictures (`scene-1-step-2-send-desktop.jpg` …) there; `moments.visited` > 8; `ran` unchanged | the sweep replaces the step shots without breaking names |
| every kit figure has a clock | a fixture page with Trace, Scene, Sequence, Gates and Cycle: `kern check --json` has no `clock/*` issue; `moments.figures` lists 5 with `step-1…N` marks and the per-figure marks of §1.4 | the contract on all five |
| kit figures are time-pure | for each figure and each mark: `kern shot --seek <mark> --no-build` on a fresh load, against the check's sweep picture at 1440 (as PNG via a test-only `--out`), by `diff.mjs`'s `compare`: 0 differing pixels | purity, path independence |
| a played step ends on its still | for each figure and step N: `shot --click '[data-kern-step] >> nth=N-1'` against `shot --seek step-N`: 0 differing pixels | §1.5's still rule |
| the fault only mid-play is found | a page component `Grow.tsx` on `usePlayClock` with marks `{ wide: 1500 }`, whose label is long only between 1000 and 2000 ms and spills 3 px past the figure, and whose step tag wraps then. At rest `kern check --no-moments` passes; `kern check` reports `figure/spill` and `figure/wrap`, each naming "at wide (1,500 ms)" and a fix with `kern shot … --seek wide` | the reason for the feature |
| overflow only mid-play | the same component makes a row of tabs wider than the window at 390 only mid-play: `layout/overflow` at that mark on the phone | the "tabs at 1024" class of fault (at 390 by default; at 1024 with `--thorough`, asserted too) |
| an impure figure | a component that draws a counter incremented on each tick: `clock/pure` warning naming a mark | the probe works |
| no clock, and no marks | a component with a `data-kern-play` button and no clock: `clock/missing` warning; a clock with no marks and no stops: `clock/marks` | what non-adopters see |
| never hydrated | a clocked component without `client:visible`: `clock/hydrate` error | hydration |
| nothing for readers | a test script launches the browser (`chromium.mjs: launch`) on the built example page with no init script, and then with `?seek` in the address: no element has `kernClock`, `[data-idle]` is present (waiting under play), and no step is played after 1 s | no test path reachable by readers |
| `shot --seek` | `--seek step-2`, `--seek 50%`, `--seek 1200` each write a PNG over 5 KB. `--seek nope` exits 1, listing the marks. `--seek all` writes one PNG per mark with `NN-<mark>.png` names. `--seek step-2 --hover …` runs in order. | the command |
| baseline round trip | on the Grow page: `check --baseline before`, then change one colour in the component, `check`, then `diff before`: exit 1, only `scene-*` pictures of that figure changed, triptychs exist. `check` twice with no change, then `diff previous`: exit 0 and 0 changed | determinism on one machine, `previous`, the release flow |
| across the pages folder | `KERN_PAGES` set to a temporary folder with two pages: `check --all --baseline b`, then `diff --all b`: exit 0; the overview file exists with two cards | `--all` |

Estimated added time for `npx pnpm test:pages`: about 90–120 s (three fixture projects, about 20 s each, plus shots).
The example pages' checks get a few seconds longer each.

---

## 6. Migration

### 6.1 Pages that don't use it

- **Nothing to change.** Whole-page pictures are taken the same way (`kernSeek` includes `kernStill`). Kit figures'
  step pictures keep their names, and more pictures appear inside steps. Readers see the same page (proven by the
  baseline diff, §2.2).
- **New warnings:** `clock/missing` for a page's own played figures without a clock. They are warnings only. A
  page passed before and still passes.
- **New errors can appear** for kit figures on an existing page, at a moment inside a step, where text did not fit
  mid-play all along. These are real faults. The release notes say so, and name `--no-moments` as the way to see the
  rest of the check while fixing them.
- **Time:** see §3.3.

### 6.2 The proving page, from its own hook to the kit's

What its `shared/play.tsx` changes, in order. This is for the lead who owns that page, after this ships, and it is
not part of this plan's build:

1. **Import the kit's clock:** `import { usePlayClock, still } from '@kern/kit/replay.tsx'`. Keep `PlayBox`,
   `PlayControls` and `useSaid` page-side, as thin components on the kit's `Play`. `PlayBox` spreads `rootProps` and
   `stageProps` instead of wiring `ref`, `data-kern-rewind` and the stage style itself.
2. **Options that change:**
   - `autoplay`: the kit's default is `'press'`, so the page passes `autoplay: 'view'` (its decision D3) where it
     relied on the default.
   - `playsStill: false` becomes `reducedPlay: 'end'`.
   - `initial`, `stops`, `stopHold`, `cues`, `marks` and `onStart` are the same.
   - Give each clock a `name`: today's `data-fig` value.
3. **The seek hook goes:** `seeking()` from the address (`?seek`), `useSeekHook` and the `kernSeek`, `kernTotal` and
   `kernMarks` properties. The kit's `kernClock` replaces them.
4. **Its `motion.ts`:** `still()` comes from the kit. `clamp`, `seg`, `ease`, `drawn` and `typed` stay page-side for
   now (promotion candidates).
5. **Marks, renamed where needed** to the §1.4 form: `step-N` for step ends (the kit adds them from `stops`, so the
   page drops its own), and `step-N-<word>` inside steps. Its `*-dot` and `*-decode` suffixes can stay. Kern ignores
   them, and the page's harness uses them for its own assertions.
6. **Its harness** (`verify/`): it loads with `addInitScript(() => { window.kernStill = true; window.kernSeek = true })`
   instead of `/?seek`, reads `el.kernClock.marks` and `await el.kernClock.seek(ms)`, and finds played figures by
   `[data-kern-clock]`. After that, `kern check` (rules at every mark) and `kern diff` (pixels) cover its played
   figures at the default widths. The page's harness stays for what Kern does not do: WebKit, tap and switch states,
   and extra widths beyond `--thorough`.
7. **Prove it** with the page's own harness diff, before and after the switch: 0 changed shots expected, except
   sounds and autoplay, which no picture shows.

**Where the page's design changes to fit Kern:** the handle is one object (`kernClock`), not three properties.
Activation is an init script, not an address. `seek` returns a promise instead of relying on the harness's fixed
frames. `step-N` marks come from `stops`. The kit's default is "wait for Play", and the page opts into "play on
view".

---

## 7. Release

### 7.1 The build (after the owner approves this plan)

"Opus plans, builders build, Opus checks" (the owner's global AGENTS.md). The units are routed with `route-work`
when the build starts, not here. One builder per checkout; a second only in its own worktree.

| Unit | What | Depends on |
|---|---|---|
| **U1** | `diff.mjs`, `images.mjs`, `check --baseline`, `previous`, `check --all`, `diff --all`, the report, the fast tests for diff. No kit change. | — |
| *gate* | Take baselines of `pages/*` and the owner's pages folder with the 0.1.7 kit: `kern check --all --baseline kit-0.1.7` | U1 |
| **U2** | `usePlayClock` and the five figures (§2). `kern diff kit-0.1.7` must show 0 changed pictures, except the listed step-end fixes. | U1, gate |
| **U3** | `moments.mjs`, the sweep in `check`, `shot --seek`, the rules, the probe, timings; the browser tests | U2 |
| **U4** | Skill, AGENT-GUIDE, README, AGENTS.md, PLAN.md, man, catalog, CHANGELOG | U3 |

### 7.2 Version

**0.2.0** (decision O6). It adds a public kit API (`usePlayClock`, `KernClock`) and two commands, and it changes what
`kern check` does and how long it takes. It is the first minor bump since the project layout of 0.1.x.

### 7.3 The CHANGELOG entry (draft; U4 writes the final text as each unit lands)

```md
## 0.2.0

### Played figures

- **Every played figure has a clock you can check.** The kit's Trace, Scene, Sequence, Gates and Cycle, and any
  figure of a page's own built on `usePlayClock` from `@kern/kit/replay.tsx`. A figure names its moments (`marks`:
  `step-2-send`, a packet half-way along), and `kern check` visits each one.
- **For a page's own figures:** `usePlayClock({ total, marks, stops, cues })` gives play, pause, Space and R, the
  rewind, reduced motion and sound, the same as the kit's figures. Draw everything from `play.t`. Nothing changes for
  readers.

### Commands

- **`kern check` checks figures mid-play.** At each moment it runs the overflow, fit and contrast checks and saves
  a picture. New problems can appear in figures that worked at rest: text that doesn't fit half-way through a step,
  a label that wraps while a step runs. `--no-moments` skips this while drafting; `--thorough` also checks at 1024
  and 1800 px and in dark mode.
- **`kern shot --seek <mark | ms | 50% | all>`** photographs a figure at a moment, paused.
- **`kern diff`** compares a check's pictures with a saved set, pixel by pixel, and writes before | after | diff
  pictures and a report. Save a set with `kern check --baseline <name>`. The last check is always kept as
  `previous`, so `kern diff previous` shows what your last edit changed. `--all` works across the pages folder.
- **`kern check --all`** checks every page in the pages folder.
```

### 7.4 The flow (the owner's rule: nothing goes to `main` directly)

1. **A feature branch.** The build happens on `feat/seek-and-baseline`, made from `main` in a worktree, unit by unit.
   This plan's branch `plan/seek-and-baseline` is either merged first as a plan-only PR, or its file is carried into
   the feature branch (decision O12). Both test suites run locally before the branch is offered. Nothing is pushed
   until the owner says so.
2. **A pull request to zeyrie/kern,** opened only when the owner says so. It contains the code, the tests, the
   docs, the CHANGELOG section `## 0.2.0`, and the version bump in `package.json` and `npm-shrinkwrap.json` (both
   places). With the PR go the baseline evidence: `kern diff kit-0.1.7` across `pages/` and the pages folder, as counts
   and a few triptychs of any intended change. `test.yml` runs on the pull request. **The owner reviews and merges.**
3. **The release steps in AGENTS.md, after the merge.** The owner has to act at two points:
   - **The merge itself is the push to `main`.** AGENTS.md's step 2 says "push `main`", which a merge replaces: the
     merge commit is what lands on `main`, and `test.yml` runs for it on that push. Step 1's "commit" (bump, notes,
     tests) happens inside the PR. AGENTS.md's "Releasing" should be reworded to say this. U4 proposes the wording in
     the same PR: "1. In the PR: bump, notes, both suites. 2. The owner merges. 3. The owner (or an agent the owner
     tells to) pushes the tag `vX.Y.Z` on the merge commit."
   - **The tag.** `release.yml` runs on a pushed `v*` tag and waits for `test.yml`'s run of that commit. The tag has
     to be on the merge commit, and pushing it is a publication: the owner pushes it, or tells an agent to. The
     rest (tarball, GitHub release with the CHANGELOG section, Homebrew formula via `TAP_TOKEN`, which expires
     Dec 31, 2027) runs by itself.
   - **If the release job fails:** AGENTS.md's rule holds. Before a GitHub release exists, the fix goes through a
     PR again, and then the tag is moved, which is the owner's act. After it exists, the fix goes out as 0.2.1
     through a PR.
4. **Before shipping a kit change, from now on:** "Releasing" gains a step. Before the PR is offered, run
   `kern check --all --baseline before` with the released Kern, then `./kern check --all` with the branch, then
   `./kern diff --all before`, and put the counts in the PR. 0.1.7's centring of wide figures is the case this would
   have shown at once: every wide figure moved, and nothing else did.

---

## 8. Risks

| Risk | Why | What the plan does |
|---|---|---|
| Pixel flakiness across machines | Chromium's rasterisation and font hinting differ by version, GPU and OS. Fonts are the page's own (woff2, cut at build), which helps, but not completely. | Baselines are compared on the machine that made them. `baseline.json` records the browser and platform, and the report warns when they differ. No baselines are committed or shared. One machine measured 0 differing pixels across runs. |
| Flakiness on one machine | animations mid-flight, late images, islands hydrating at different sub-pixel positions | `settleFigure` finishes animations and does not wait. Every figure is hydrated by the existing scroll pass before pictures (the proving harness found that figures above the target, not yet hydrated, moved it by a sub-pixel). Images are decoded before the pictures. The round-trip test asserts 0 changed between two checks. |
| Baseline size | The proving page made 330 MB of PNG for 2,643 shots in a wider matrix. | JPEG, the check's own pictures: estimated 5–20 MB per page per label. Labels are explicit, except `previous`, which is a rename. `KERN_BASELINES` moves them elsewhere. `kern diff` lists the labels and their sizes when none is given. |
| The time a check takes | a long page adds 1–2 minutes by default | the estimates in §3.3, with measurement in U3; `--no-moments` while drafting; `--jobs` if over budget; a per-figure time in `--json` |
| API surface | `usePlayClock` and `KernClock` become a contract pages depend on | `KernClock.version: 1`. `PlayOptions` is small, and the proving page's extras (PlayBox, controls, `useSaid`) stay out. `useRewind` and `useKeys` are unchanged. The mark names have a fixed grammar. |
| Kit figures change for readers | the five figures are rewritten onto one hook | U1 first, baselines of every page before U2, and 0 changed pictures as the gate |
| Purity false alarms | A page's figure with a harmless timer (a blinking caret in CSS is handled; one in JS is not) | A warning for pages, and the message names the likely causes. |
| Marks chosen badly | A figure with marks only at step ends misses mid-play faults. | the skill's guidance, the kit's own marks as examples, `clock/marks` |
| Test path reached by readers | `window.kernSeek` set by someone in devtools | Harmless: the figure only gains a handle. Nothing in the address activates it, and a test asserts that. |

---

## 9. Decisions (approved Jan 1, 2027: every one as recommended)

| # | Decision | Recommendation (approved) |
|---|---|---|
| **O1** | The handle's shape: one object `el.kernClock { version, name, total, marks, now, seek() }`, or the proving page's three properties (`kernSeek`, `kernTotal`, `kernMarks`). | **One object**, versioned. One property to detect and one to document, and it can grow without more globals. The page's change is a few lines (§6.2). |
| **O2** | Is the moment sweep part of every `kern check`? | **Yes, at 1440 and 390 light**, replacing the step loop; `--no-moments` to skip it while drafting; `--thorough` (1024, 1800, dark) asked for once before Done on pages with their own played figures. Opt-in would leave the faults where they are found today, by a reader. |
| **O3** | `usePlayClock`'s default start: `'press'` (the kit's figures, PLAN §3 principle 6) or `'view'` (the proving page's choice). | **`'press'`**, consistent with the kit. A page opts into `'view'`. |
| **O4** | The command shape: `check --baseline` + `kern diff`; or `check --baseline` + `check --against`; or `kern diff` alone. | **`check --baseline` + `kern diff`**. Saving happens where pictures are made; comparing is its own command with its own exit code, usable in a release script. |
| **O5** | Keep the last check's pictures as `previous` automatically. | **Yes.** It costs a rename and one more set of JPEGs per page, and it answers "what did my edit change" with no setup. |
| **O6** | Version. | **0.2.0**: a new public kit API and a changed `kern check`. |
| **O7** | `clock/pure` for pages: warning or error. | **Warning.** It means the check's pictures may not be what a reader sees, not that the page is broken. It is an error for the kit's own figures, in the tests. |
| **O8** | Promote the proving page's `PlayControls` / `PlayBox` / a figure frame now. | **Not in this plan.** The contract first; a figure frame gets its own plan once the page's one-frame decision has settled and a second page needs it. |
| **O9** | WebKit in `kern check`. | **Not now.** Kern looks only for Chromium-family browsers (`chromium.mjs`). WebKit found a real bug once (the Safari rewind, 0.1.5), but adding an engine is a separate plan. The proving page keeps WebKit in its harness. |
| **O10** | Mid-play contrast: axe `color-contrast` at every moment, or only at step ends. | **At every moment, in the sweep variants.** It is about a third of each moment's time; if U3's measurements make a long page's check exceed two minutes from it, fall back to step ends plus marks named by the figure. |
| **O11** | What a baseline stores, and the report's form. | **The check's JPEGs** (small, already made, deterministic bytes), **triptych PNGs per change plus one HTML page**; no contact sheets. |
| **O12** | This plan's branch: a plan-only PR first, or carried into the feature branch. | **Carried into the feature branch**, with the plan's outcome moved into PLAN.md in the same PR. One review of plan and code together, and no plan file left on `main`. |

---

## 10. Not in this plan

- Promoting the time helpers (`seg`, `typed`, `drawn`), `Decode`, `Chip`, `ModePicture` and the other promotion
  candidates from the proving page.
- `kern custom` following imports transitively (a candidate found by the same refactor).
- Figures' switch and tap states (non-clock interactions). `kern shot --click` covers them by hand.
- A video of a play. Moments replace watching; one real-time look at the end stays a human's job.

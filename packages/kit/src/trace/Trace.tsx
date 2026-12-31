// Trace: a process played back as one continuous timeline. A numbered transcript on the left
// (someone asks, something runs, a result comes back); on the right, the things it touches.
// Text types out, each line that uses something draws a connector to it, and new things
// appear as they are created. A trace is data: the timeline is derived from the steps.
//
// The server render, and the state with reduced motion, is the finished trace: every line
// and every item visible. In the browser it waits, empty, under a large play button; it never
// starts by itself. With sound on in the page bar, typing, connectors and results are audible.
//
// What a trace can show, all of it optional and all of it data:
//   - a step that thinks first (three dots), a quiet argument after its label, a badge, a tag on its result
//   - a line that calls something (a tally in the step's head), runs many times (ticks filling at
//     its end), marks a word, draws a connector to a side item, or adds items to the side panel
//   - a side panel with a note under it, a line for when it is empty, and a meter that scans
//     while something is searched and locks one tick per item found
//   - a second transcript beside the first (`versus`) on the same clock, each with a footer: a
//     bar of its turns and calls, a counter and a clock, so two ways of working can be raced
// Replay rewinds: the trace un-plays itself quickly under a band of distortion that sweeps up
// the figure. Space pauses and R replays while the pointer is over the figure.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, LoaderCircle, Pause, Play, RotateCcw } from 'lucide-react';
import { play, unlock, type Cue } from '../sound.ts';
import { tokens } from '../code.ts';
import { useKeys, useRewind } from '../replay.tsx';
import './trace.css';

export interface TraceLine {
  text: string;
  /** Id of the side item this line uses or creates. Draws a connector to it. */
  to?: string;
  dim?: boolean;
  /** Ids of side items this line brings in: they appear when it has run, and the side meter scans meanwhile. */
  adds?: string[];
  /** The line calls something although no connector is drawn. Calls are tallied in the step's head. */
  call?: boolean;
  /** The line runs this many times, e.g. a loop body: ticks at its end fill as it works. */
  repeat?: number;
  /** A word in the line to box, e.g. a variable that a side item holds. */
  mark?: string;
}

export interface TraceStep {
  /** Who or what acts, shown in capitals: "You", "Run", "Agent". */
  label: string;
  /** `say` is prose, typed out. `run` is code or commands: it spins while it works, then ticks. */
  kind?: 'say' | 'run';
  lines: (string | TraceLine)[];
  /** Quiet text after the label, e.g. the command of a one-line tool call: "test app.blood". */
  args?: string;
  /** Small text at the right of the head, e.g. "4 lines". */
  badge?: string;
  /** The step thinks before it acts: three dots, then its text. One model turn, counted in the footer. */
  think?: boolean;
  /** A quiet line shown when a `run` step finishes, e.g. its output. */
  result?: string;
  /** Small label at the right of the result, e.g. "in context". */
  resultTag?: string;
  /** Mark the result as a failure or a success. */
  tone?: 'positive' | 'negative';
}

export interface TraceItem {
  id: string;
  name: string;
  detail?: string;
  /** Small label at the right, e.g. "built in". */
  tag?: string;
  /** There from the start. Other items appear the first time a line points to them. */
  present?: boolean;
}

export interface TraceColumn {
  title: string;
  steps: TraceStep[];
  /** The real duration the footer's clock ends on, in seconds. Without it the clock shows playing time. */
  seconds?: number;
}

export interface TraceSide {
  title: string;
  items: TraceItem[];
  /** Shown while nothing has been added yet, e.g. "nothing else loaded". */
  empty?: string;
  /** A quiet line under the panel, e.g. "kept between scripts · never in context". */
  note?: string;
  /** A row of ticks under the panel, one locked per item added: "Slack MCP · 2 of 30 loaded". */
  meter?: { label: string; total: number; unit?: string };
}

export interface TraceProps {
  title: string;
  main: TraceColumn;
  /** The things the transcript touches. Leave out for a transcript alone, or with `versus`. */
  side?: TraceSide;
  /** A second transcript beside the first, played on the same clock. Takes the side panel's place. */
  versus?: TraceColumn;
  /** What was asked, shown unnumbered at the top of each transcript. */
  prompt?: { label: string; text: string };
  /** Turns on each transcript's footer and names what it counts: "model turns". */
  count?: string;
  /** The words on its controls, for a page in another language. */
  labels?: Partial<typeof LABELS>;
  /** 1 is normal; 2 plays twice as fast. */
  speed?: number;
}

const LABELS = { play: 'Play', pause: 'Pause', replay: 'Replay', step: 'Step', of: 'of' };

// ---- timeline -------------------------------------------------------------------------------

interface Span {
  start: number;
  end: number;
}
interface LinePlan {
  text: string;
  dim: boolean;
  to?: string;
  type: Span;
  /** The connector being drawn and its packet travelling. */
  travel?: Span;
  /** The line is the one being worked on. */
  focus?: Span;
  /** Its repeats running, within the focus. */
  loop?: Span;
  adds?: string[];
  repeat?: number;
  mark?: string;
}
interface StepPlan {
  step: TraceStep;
  run: boolean;
  span: Span;
  /** The dots before it acts. */
  think?: Span;
  /** When its label appears. */
  begin: number;
  lines: LinePlan[];
  result?: Span;
  done: number;
}

/** A stretch of the footer's bar: a turn (the step thinking and writing) or one call. */
interface Segment extends Span {
  call: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const progress = (t: number, s?: Span) => (s ? clamp((t - s.start) / Math.max(1, s.end - s.start), 0, 1) : 0);
// Slow out of the line, quick through the middle, slow into the item.
const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

function plan(steps: TraceStep[], items: TraceItem[]) {
  let t = 300;
  const appears = new Map<string, number>(items.filter((i) => i.present).map((i) => [i.id, 0]));
  const segments: Segment[] = [];
  const plans: StepPlan[] = steps.map((step) => {
    const run = step.kind === 'run';
    const start = t;
    let think: Span | undefined;
    if (step.think) {
      think = { start: t, end: t + 820 };
      t = think.end;
    }
    const begin = t;
    t += 260;
    const lines: (LinePlan & { works: boolean })[] = step.lines.map((raw) => {
      const line = typeof raw === 'string' ? { text: raw } : raw;
      const length = clamp(line.text.length * (run ? 11 : 18), 200, run ? 620 : 1300);
      const type = { start: t, end: t + length };
      t = type.end + 70;
      return { text: line.text, dim: !!line.dim, to: line.to, type, adds: line.adds, repeat: line.repeat, mark: line.mark, works: !!(line.to || line.call || line.repeat || line.adds?.length) };
    });
    if (run) t += 160;
    for (const line of lines) {
      if (!line.works) continue;
      const repeats = line.repeat ? clamp(line.repeat * 110, 500, 1500) : 0;
      let at = t + 160;
      if (line.to) {
        line.travel = { start: t + 120, end: t + 120 + 540 };
        if (!appears.has(line.to)) appears.set(line.to, line.travel.end - 80);
        at = line.travel.end;
      } else if (!repeats) at = t + 400;
      if (repeats) line.loop = { start: at, end: at + repeats };
      line.focus = { start: t, end: at + repeats + 320 };
      for (const id of line.adds ?? []) if (!appears.has(id)) appears.set(id, line.focus.end - 240);
      segments.push({ start: line.focus.start, end: line.focus.end, call: true });
      t = line.focus.end + 60;
    }
    let result: Span | undefined;
    if (step.result) {
      result = { start: t, end: t + 280 };
      t = result.end;
    }
    const done = t + 120;
    t = done + (run ? 420 : 340);
    // The turn is the step up to its first call: thinking and writing.
    const first = lines.find((l) => l.focus)?.focus!.start ?? done;
    segments.push({ start, end: first, call: false });
    return { step, run, span: { start, end: t }, think, begin, lines, result, done };
  });
  segments.sort((a, b) => a.start - b.start);
  // What can be heard, and when.
  const cues: { at: number; cue: Cue }[] = [];
  for (const p of plans) {
    for (const line of p.lines) if (line.travel) cues.push({ at: line.travel.start, cue: 'send' }, { at: line.travel.end, cue: 'land' });
    if (p.result && p.step.tone) cues.push({ at: p.result.start, cue: p.step.tone === 'negative' ? 'fail' : 'pass' });
    else if (p.run) cues.push({ at: p.done, cue: 'done' });
  }
  const typing = plans.flatMap((p) => p.lines.map((l) => l.type));
  return { plans, appears, cues, typing, segments, total: t + 500 };
}

/** The text with only its first `shown` characters visible; the rest keeps its space. In prose
    the word about to be written shows faintly ahead of the caret. */
function Typed({ text, shown, code, caret, mark }: { text: string; shown: number; code: boolean; caret: boolean; mark?: string }) {
  const parts = code ? tokens(text) : [{ text }];
  let seen = 0;
  return (
    <>
      {parts.map((part, i) => {
        const visible = clamp(shown - seen, 0, part.text.length);
        seen += part.text.length;
        const rest = part.text.slice(visible);
        const ahead = !code && caret && visible > 0 ? (rest.match(/^\S*\s*\S*/)?.[0] ?? '') : '';
        return (
          <span key={i} data-tok={part.kind} data-mark={(mark && part.text === mark && visible === part.text.length) || undefined}>
            {part.text.slice(0, visible)}
            {caret && code && visible > 0 && visible < part.text.length && <i className="kern-trace-caret" />}
            {ahead && <span className="kern-trace-ahead">{ahead}</span>}
            {rest.length > ahead.length && <span className="kern-trace-untyped">{rest.slice(ahead.length)}</span>}
          </span>
        );
      })}
    </>
  );
}

// ---- connectors ------------------------------------------------------------------------------

interface Wire {
  key: string;
  points: [number, number][];
  d: string;
  length: number;
}

/** A path from a line's edge to an item's edge: across, up or down, across. Corners rounded. */
function route(sx: number, sy: number, tx: number, ty: number, lane: number, r: number): Omit<Wire, 'key'> {
  if (Math.abs(sy - ty) < 1.5) return { points: [[sx, sy], [tx, ty]], d: `M${sx} ${sy}H${tx}`, length: tx - sx };
  const dir = ty > sy ? 1 : -1;
  const k = Math.min(r, Math.abs(ty - sy) / 2, lane - sx, tx - lane);
  const d = `M${sx} ${sy}H${lane - k}Q${lane} ${sy} ${lane} ${sy + dir * k}V${ty - dir * k}Q${lane} ${ty} ${lane + k} ${ty}H${tx}`;
  return { points: [[sx, sy], [lane, sy], [lane, ty], [tx, ty]], d, length: lane - sx + Math.abs(ty - sy) + (tx - lane) };
}

/** The point a fraction `p` of the way along a wire. */
function along(points: [number, number][], p: number): [number, number] {
  const lengths = points.slice(1).map((b, i) => Math.abs(b[0] - points[i][0]) + Math.abs(b[1] - points[i][1]));
  let left = p * lengths.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const f = lengths[i] ? clamp(left / lengths[i], 0, 1) : 0;
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * f, points[i][1] + (points[i + 1][1] - points[i][1]) * f];
    }
    left -= lengths[i];
  }
  return points[points.length - 1];
}

// ---- component -------------------------------------------------------------------------------

type Planned = ReturnType<typeof plan>;

/** Where a meter's locked ticks sit: spread along the row, never two on one tick. */
function locks(count: number, total: number) {
  return Array.from({ length: count }, (_, k) => Math.min(total - 1, Math.floor(((k + 0.62) / count) * total * 0.82 + total * 0.06)));
}

export default function Trace({ title, main, side, versus, prompt, count, speed = 1, labels }: TraceProps) {
  const words = { ...LABELS, ...labels };
  const items = side?.items ?? [];
  const columns = useMemo(() => [main, ...(versus ? [versus] : [])].map((c, i) => ({ ...c, ...plan(c.steps, i === 0 ? items : []) })), [main, versus, side]);
  const { plans, appears } = columns[0];
  const total = Math.max(...columns.map((c) => c.total));
  const cues = useMemo(() => columns.flatMap((c) => c.cues), [columns]);
  const typing = useMemo(() => columns.flatMap((c) => c.typing), [columns]);
  // Until the browser takes over, and whenever motion is unwelcome, the trace is finished.
  const [clock, setClock] = useState(total);
  const [playing, setPlaying] = useState(false);
  // Waiting to be played for the first time: empty, under the large play button.
  const [idle, setIdle] = useState(false);
  // Paused by the reader part-way through: every animation holds still until play.
  const [held, setHeld] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [wires, setWires] = useState<Wire[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const lineRefs = useRef(new Map<string, HTMLElement>());
  const itemRefs = useRef(new Map<string, HTMLElement>());
  // The clock outside React's state, for the frame loop to read and the sounds to follow.
  const now = useRef(total);
  const seek = (value: number) => {
    now.current = value;
    setClock(value);
  };

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);
    // `kern check` asks for stills, so its screenshots show the finished trace.
    if (!query.matches && !(window as { kernStill?: boolean }).kernStill) {
      seek(0);
      setIdle(true);
    }
    const change = () => setReduced(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let before = performance.now();
    const tick = (time: number) => {
      const from = now.current;
      const to = Math.min(total, from + Math.min(64, time - before) * speed);
      before = time;
      for (const c of cues) if (c.at > from && c.at <= to) play(c.cue);
      if (typing.some((span) => to >= span.start && to < span.end)) play('type');
      seek(to);
      if (to >= total) return setPlaying(false);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, total, speed, cues, typing]);

  // A replay un-plays the trace first, then plays it.
  const rw = useRewind(stage, now, total, seek, () => setPlaying(true));
  const rewinding = rw.rewinding;

  // Where the connectors run. Measured from the page, so it follows the layout.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const sideEl = el.querySelector('.kern-trace-side');
      if (!sideEl) return setWires([]);
      const mainBox = el.querySelector('.kern-trace-main')!.getBoundingClientRect();
      const sideBox = sideEl.getBoundingClientRect();
      const gap = sideBox.left - mainBox.right;
      if (gap < 24) return setWires([]); // stacked: no room for connectors
      const ends: { key: string; sy: number; ty: number }[] = [];
      plans.forEach((p, s) =>
        p.lines.forEach((line, l) => {
          const from = lineRefs.current.get(`0-${s}-${l}`);
          const to = line.to ? itemRefs.current.get(line.to) : undefined;
          if (!from || !to) return;
          const a = from.getBoundingClientRect();
          const b = to.getBoundingClientRect();
          ends.push({ key: `${s}-${l}`, sy: a.top + a.height / 2 - box.top, ty: b.top + b.height / 2 - box.top });
        }),
      );
      // Connectors to the same item share one lane, like wires joining a trunk, so the gap
      // holds one vertical per item however many lines use it. The highest item takes the
      // lane nearest the transcript, which keeps trunks clear of the other items' entries.
      const targets = [...new Set(ends.filter((e) => Math.abs(e.sy - e.ty) >= 1.5).map((e) => e.ty))].sort((a, b) => a - b);
      const sx = mainBox.right - box.left;
      const tx = sideBox.left - box.left;
      setWires(
        ends.map((e) => {
          const lane = sx + (gap * (targets.indexOf(e.ty) + 1)) / (targets.length + 1);
          return { key: e.key, ...route(sx, e.sy, tx, e.ty, lane, 12) };
        }),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [plans]);

  // With reduced motion the clock only ever rests at the end of a step.
  const stops = columns.flatMap((c) => c.plans.map((p) => p.span.end)).sort((a, b) => a - b);
  const t = reduced ? ([...stops].reverse().find((end) => clock >= end) ?? 0) : clock;
  const finished = clock >= total;
  const shownItems = items.filter((i) => t >= (appears.get(i.id) ?? Infinity));
  const hit = new Set(plans.flatMap((p) => p.lines.filter((l) => l.to && l.travel && t >= l.travel.end - 60 && t < l.focus!.end).map((l) => l.to!)));

  const counted = useRef({ now: shownItems.length, was: shownItems.length }).current;
  if (counted.now !== shownItems.length) {
    counted.was = counted.now;
    counted.now = shownItems.length;
  }

  // The side meter: one tick per item a line adds, and a scan while such a line runs.
  const adding = plans.flatMap((p) => p.lines.filter((l) => l.adds?.length));
  const added = [...new Set(adding.flatMap((l) => l.adds!))];
  const loaded = added.filter((id) => t >= (appears.get(id) ?? Infinity)).length;
  const scanning = adding.find((l) => t >= l.focus!.start && t < l.focus!.end - 240);
  const scan = scanning ? progress(t, { start: scanning.focus!.start, end: scanning.focus!.end - 240 }) : -1;

  // Pressing a control is also what lets the browser start sound.
  const start = (from?: number) => {
    unlock();
    setIdle(false);
    setHeld(false);
    // A replay of something already played rewinds it first.
    if (from === 0 && now.current > 0 && !reduced) {
      setPlaying(false);
      return rw.begin();
    }
    if (from !== undefined) seek(from);
    setPlaying(true);
  };
  const toggle = () => {
    if (rewinding) return;
    if (!playing) return start(finished ? 0 : undefined);
    setPlaying(false);
    setHeld(true);
  };
  const jump = (c: number, i: number) => {
    setPlaying(false);
    rw.cancel();
    setIdle(false);
    setHeld(false);
    // The last step is the finished trace; any other rests just before the next one starts.
    const col = columns[c];
    seek(i === col.plans.length - 1 ? (col.total >= total ? total : col.total) : col.plans[i].span.end - 1);
  };

  // Space pauses and R replays while the pointer is over the figure or the focus is inside it.
  useKeys(root, toggle, () => start(0));

  const transcript = (col: (typeof columns)[number], c: number) => {
    const done = t >= col.total;
    const current = done ? -1 : col.plans.findIndex((p) => t < p.span.end);
    const turns = col.plans.filter((p) => (p.think ? t >= p.think.start : t >= p.span.start)).length;
    const elapsed = col.seconds !== undefined ? col.seconds * clamp(t / col.total, 0, 1) : Math.min(t, col.total) / 1000;
    return (
      <div className="kern-trace-main" key={c} data-done={done || undefined}>
        <p className="kern-tag kern-trace-title">
          {col.title}
          {versus && done && (
            <span className="kern-trace-mark" data-state="done" aria-hidden="true">
              <Check />
            </span>
          )}
        </p>
        {prompt && (
          <p className="kern-trace-prompt" data-shown={t > 0 || undefined}>
            <span className="kern-tag">{prompt.label}</span>
            <span>{prompt.text}</span>
          </p>
        )}
        <ol>
          {col.plans.map((p, s) => {
            const state = t < p.span.start ? 'waiting' : s === current ? 'active' : 'done';
            const ticked = t >= p.done;
            const thinking = !!p.think && t >= p.think.start && t < p.think.end;
            const calls = p.lines.filter((l) => l.focus);
            return (
              <li key={s} className="kern-trace-step" data-state={state} data-kind={p.run ? 'run' : 'say'}>
                <button type="button" className="kern-trace-no" onClick={() => jump(c, s)} data-kern-step aria-current={s === current || (done && s === col.plans.length - 1) ? 'step' : undefined} aria-label={`${words.step} ${s + 1}: ${p.step.label}`}>
                  {s + 1}
                </button>
                <div className="kern-trace-body">
                  {thinking && (
                    <span className="kern-trace-think" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                  <p className="kern-tag kern-trace-label" data-shown={t >= p.begin + 60 || undefined}>
                    <span className="kern-trace-who">
                      {p.step.label}
                      {p.step.args && <span className="kern-trace-args">{p.step.args}</span>}
                    </span>
                    <span className="kern-trace-meta">
                      {p.step.badge && <span className="kern-trace-badge">{p.step.badge}</span>}
                      {!side && calls.length > 0 && (
                        <span className="kern-trace-tally" role="img" aria-label={`${calls.filter((l) => t >= l.focus!.end).length} ${words.of} ${calls.length}`}>
                          {calls.map((l, k) => (
                            <i key={k} data-on={t >= l.focus!.end || undefined} data-now={(t >= l.focus!.start && t < l.focus!.end) || undefined} />
                          ))}
                        </span>
                      )}
                      {p.run && (
                        <span className="kern-trace-mark" data-state={ticked ? 'done' : state === 'active' ? 'busy' : 'idle'} aria-hidden="true">
                          {ticked ? <Check /> : state === 'active' ? <LoaderCircle /> : null}
                        </span>
                      )}
                    </span>
                  </p>
                  <div className="kern-trace-lines" data-code={p.run || undefined}>
                    {p.lines.map((line, l) => {
                      const shown = Math.floor(progress(t, line.type) * line.text.length);
                      const focused = !!line.focus && t >= line.focus.start && t < line.focus.end;
                      const ticks = line.repeat ? Math.min(line.repeat, 24) : 0;
                      const filled = line.loop ? Math.round(progress(t, line.loop) * ticks) : 0;
                      return (
                        <span key={l} className="kern-trace-line" data-kern-fit data-dim={line.dim || undefined} data-focus={focused || undefined} ref={(el) => void (el ? lineRefs.current.set(`${c}-${s}-${l}`, el) : lineRefs.current.delete(`${c}-${s}-${l}`))}>
                          <Typed text={line.text} shown={shown} code={p.run} caret={playing && t >= line.type.start && t < line.type.end} mark={line.mark} />
                          {ticks > 0 && (
                            <span className="kern-trace-loop" data-shown={t >= line.type.end || undefined} role="img" aria-label={`${Math.round(progress(t, line.loop) * line.repeat!)} ${words.of} ${line.repeat}`}>
                              {Array.from({ length: ticks }, (_, k) => (
                                <i key={k} data-on={k < filled || undefined} data-now={(focused && k === filled) || undefined} />
                              ))}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                  {p.step.result && (
                    <p className="kern-trace-result" data-kern-fit data-tone={p.step.tone} data-shown={t >= p.result!.start || undefined}>
                      <span>{p.step.result}</span>
                      {p.step.resultTag && <span className="kern-tag">{p.step.resultTag}</span>}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        {(count || col.seconds !== undefined) && (
          <div className="kern-trace-foot">
            {/* Thick for a turn, thin for a call; both transcripts share the longer one's scale. */}
            <div className="kern-trace-bar" aria-hidden="true">
              {col.segments.map((seg, k) => (
                <i key={k} data-call={seg.call || undefined} data-now={(t >= seg.start && t < seg.end) || undefined} style={{ '--kern-from': seg.start / total, '--kern-to': Math.max(seg.start, Math.min(t, seg.end)) / total } as React.CSSProperties} />
              ))}
            </div>
            <p className="kern-trace-tallies">
              <span>
                {count && (
                  <>
                    <b>{turns}</b> {count}
                  </>
                )}
              </span>
              <span>{elapsed.toFixed(1)} s</span>
            </p>
          </div>
        )}
      </div>
    );
  };

  const meter = side?.meter;
  const lit = meter ? new Set(locks(added.length, meter.total).slice(0, loaded)) : new Set<number>();

  return (
    <div className="kern-trace" ref={root} data-kern-steps data-kern-sound data-versus={versus ? '' : undefined} data-finished={finished || undefined} data-idle={idle || undefined} data-kern-rewind={rewinding || undefined} data-paused={(held && !finished) || undefined}>
      <p className="kern-tag kern-trace-head">{title}</p>

      <div className="kern-trace-stage" ref={stage} style={rw.style}>
        {columns.map(transcript)}

        {/* Under the transcript, always: the space is never empty, and nothing moves on first play. */}
        <div className="kern-trace-controls">
          <button type="button" onClick={toggle} data-kern-play aria-label={playing ? words.pause : words.play} data-kern-tip={`${playing ? words.pause : words.play} · Space`}>
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
          <button type="button" onClick={() => start(0)} aria-label={words.replay} data-kern-tip={`${words.replay} · R`}>
            <RotateCcw aria-hidden="true" />
          </button>
        </div>

        {side && (
          <div className="kern-trace-aside">
            <div className="kern-trace-side">
              <p className="kern-tag kern-trace-title">
                {side.title}
                <span className="kern-trace-count">
                  {/* The old number rolls out as the new one rolls in. */}
                  {playing && counted.was !== counted.now && (
                    <span key={`was-${counted.now}`} className="kern-trace-count-out" aria-hidden="true">
                      {counted.was}
                    </span>
                  )}
                  <span key={counted.now} className="kern-trace-count-in">
                    {counted.now}
                  </span>
                </span>
              </p>
              <ul>
                {side.items.map((item, k) => (
                  <li key={item.id} className="kern-trace-item" data-kern-fit data-shown={shownItems.includes(item) || undefined} data-hit={hit.has(item.id) || undefined} ref={(el) => void (el ? itemRefs.current.set(item.id, el) : itemRefs.current.delete(item.id))}>
                    {/* Where the first added item will stand, until it does. */}
                    {side.empty && k === side.items.findIndex((i) => !i.present) && (
                      <em className="kern-trace-empty" data-shown={shownItems.every((i) => i.present) || undefined}>
                        {side.empty}
                      </em>
                    )}
                    <span className="kern-trace-item-name">{item.name}</span>
                    {item.tag && <span className="kern-tag">{item.tag}</span>}
                    {item.detail && <span className="kern-trace-item-detail">{item.detail}</span>}
                  </li>
                ))}
              </ul>
            </div>
            {meter && (
              <div className="kern-trace-meter">
                <p className="kern-tag">
                  {meter.label} · <b>{loaded}</b> {words.of} {meter.total} {meter.unit}
                </p>
                <span className="kern-trace-ticks" role="img" aria-label={`${loaded} ${words.of} ${meter.total}`}>
                  {Array.from({ length: meter.total }, (_, k) => (
                    <i key={k} data-on={lit.has(k) || undefined} data-scan={(scan >= 0 && Math.abs(k - scan * (meter.total + 6) + 3) < 3) || undefined} />
                  ))}
                </span>
              </div>
            )}
            {side.note && <p className="kern-tag kern-trace-note">{side.note}</p>}
          </div>
        )}

        <svg className="kern-trace-wires" aria-hidden="true">
          {wires.map((wire) => {
            const [s, l] = wire.key.split('-').map(Number);
            const line = plans[s].lines[l];
            const drawn = ease(progress(t, line.travel));
            const travelling = t >= line.travel!.start && t < line.travel!.end;
            const live = t >= line.focus!.start && t < line.focus!.end;
            const current = finished ? -1 : plans.findIndex((p) => t < p.span.end);
            const [x, y] = along(wire.points, drawn);
            const [sx, sy] = wire.points[0];
            const [tx, ty] = wire.points[wire.points.length - 1];
            return (
              <g key={wire.key} data-live={live || undefined} data-drawn={drawn > 0 || undefined} data-past={(!finished && s !== current) || undefined}>
                {/* A soft shadow where the connector leaves the line, while it is the one at work. */}
                {live && <circle className="kern-trace-glow" cx={sx} cy={sy} r={18} />}
                <path d={wire.d} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - drawn} />
                <circle className="kern-trace-end" cx={sx} cy={sy} r={3.5} />
                {drawn >= 1 && <circle className="kern-trace-end" cx={tx} cy={ty} r={3.5} />}
                {live && drawn < 1 && <circle className="kern-trace-ring" key="leave" cx={sx} cy={sy} r={4} />}
                {travelling && <circle className="kern-trace-packet" cx={x} cy={y} r={4.5} />}
                {live && drawn >= 1 && <circle className="kern-trace-ring" key="land" cx={tx} cy={ty} r={4} />}
              </g>
            );
          })}
        </svg>

        {idle && (
          <button type="button" className="kern-trace-start" onClick={() => start(0)} aria-label={words.play}>
            <Play aria-hidden="true" />
          </button>
        )}
      </div>

      {rw.warp}
    </div>
  );
}

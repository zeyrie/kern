// Scene: an animated schematic for data flow. A scene is data: a row of panels, the links
// between neighbours, and a list of steps saying what each panel and link shows.
//
// Played, it is one continuous timeline: in each step a packet leaves one panel, travels the
// whole link, and the panel it reaches changes only when it lands. Pressed step by step, with
// reduced motion, and before any JavaScript has loaded, every step is a complete still, with
// its packet resting on its link. With sound on in the page bar, packets are audible.
//
// Under the panels is a log: each step's caption is typed out on its own line as the step
// plays and stays there, and links that have carried something stay marked. So the finished
// figure shows what happened, not only how it ended.
//
// A panel can hold code: lines marked `code` are numbered and coloured, one can be the line at
// work (`focus`) or the line it stopped on (`held`), and the whole panel can step back (`dim`)
// while it is suspended. With a meter and its note, that is enough to show something being
// paused, saved, restarted and resumed.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { play, unlock, type Cue } from '../sound.ts';
import { tokens } from '../code.ts';
import { useKeys, useRewind } from '../replay.tsx';
import './scene.css';

export type Tone = 'muted' | 'accent' | 'positive' | 'caution' | 'negative' | 'info';

export interface Line {
  text: string;
  dim?: boolean;
  /** A line of code: numbered and coloured. */
  code?: boolean;
  /** The line at work in this step: banded, with a bar at its left. */
  focus?: boolean;
  /** The line it stopped on: banded, with a pause mark at its right. */
  held?: boolean;
}

export interface PanelState {
  /** Short state shown at the right of the panel head, e.g. "Miss". */
  status?: string;
  tone?: Tone;
  lines?: (string | Line)[];
  /** A row of cells, `filled` of `total` lit; `note` says what they hold, at the right. */
  meter?: { label: string; filled: number; total: number; note?: string };
  /** The panel steps back: suspended, stopped, out of the picture for this step. */
  dim?: boolean;
}

export interface LinkState {
  /** Text above the link, e.g. "4 ms". */
  label?: string;
  /** Draw the link in the accent colour. */
  active?: boolean;
  /** A packet travelling along the link, e.g. "GET". */
  packet?: string;
  /** The packet travels from the right-hand panel to the left-hand one. */
  reverse?: boolean;
}

export interface Step {
  label: string;
  caption: string;
  /** State per panel id. Panels not listed show only their title. */
  panels: Record<string, PanelState>;
  /** One entry per link; link i joins panel i and panel i + 1. */
  links?: LinkState[];
}

export interface SceneProps {
  title: string;
  panels: { id: string; title: string; /** Twice the room, for a panel that holds code. */ wide?: boolean }[];
  steps: Step[];
  /** The still shown where the figure cannot play: no JavaScript, reduced motion (0-based). A reader who can play it sees the start. */
  initialStep?: number;
  /** Milliseconds each step takes while playing. */
  dwell?: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
// Slow out of one panel, quick through the middle, slow into the next.
const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

export default function Scene({ title, panels, steps, initialStep = 0, dwell = 2200 }: SceneProps) {
  const last = steps.length - 1;
  const total = steps.length * dwell;
  // Within a step: the sender is marked, the packet leaves, and it lands.
  const leave = dwell * 0.1;
  const land = leave + clamp(dwell * 0.42, 300, 1100);

  // A still (one step, complete) or a moment on the timeline.
  const [still, setStill] = useState<number | null>(initialStep);
  const [clock, setClock] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Waiting to be played for the first time, under the large play button.
  const [idle, setIdle] = useState(false);
  const [reduced, setReduced] = useState(false);
  const now = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const seek = (value: number) => {
    now.current = value;
    setClock(value);
  };

  const cues = useMemo(() => {
    const out: { at: number; cue: Cue }[] = [];
    steps.forEach((step, i) => {
      out.push({ at: i * dwell + 1, cue: 'type' });
      if (step.links?.some((l) => l.packet)) out.push({ at: i * dwell + leave, cue: 'send' }, { at: i * dwell + land, cue: 'land' });
    });
    out.push({ at: total - 1, cue: 'done' });
    return out;
  }, [steps, dwell, leave, land, total]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);
    // `kern check` asks for stills, so its screenshots show the figure's still.
    // A reader who can play it finds it at the start, nothing having happened yet.
    if (!query.matches && !(window as { kernStill?: boolean }).kernStill) {
      setStill(null);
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
      // The first frame's time can be a little before `before`.
      const to = Math.min(total, from + clamp(time - before, 0, 64));
      before = time;
      for (const c of cues) if (c.at > from && c.at <= to) play(c.cue);
      seek(to);
      if (to >= total) return setPlaying(false);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, total, cues]);

  // Each panel keeps room for its longest state, so nothing below it moves as the states change.
  const rows = (id: string) => Math.max(...steps.map((s) => (s.panels[id]?.lines?.length ?? 0) + (s.panels[id]?.meter ? (s.panels[id]!.meter!.note ? 2 : 1) : 0)));

  const moving = still === null;
  const index = moving ? Math.min(last, Math.floor(clock / dwell)) : still;
  const local = moving ? clock - index * dwell : dwell;
  // With reduced motion the timeline still advances, but shows each step as a still.
  const flowing = moving && !reduced;
  const finished = moving ? clock >= total : still >= last;
  const step = steps[index];

  // A panel a packet is on its way to keeps its last state until the packet lands.
  const role = (i: number) => {
    const left = step.links?.[i - 1];
    const right = step.links?.[i];
    const receives = (left?.packet && !left.reverse) || (right?.packet && right.reverse);
    const sends = (left?.packet && left.reverse) || (right?.packet && !right.reverse);
    return receives ? 'receives' : sends ? 'sends' : undefined;
  };

  // Pressing a control is also what lets the browser start sound.
  const start = (from: number) => {
    unlock();
    seek(from);
    setStill(null);
    setIdle(false);
    setPlaying(true);
  };
  // A replay un-plays the figure first: its clock runs back under a band of distortion.
  const rw = useRewind(stage, now, total, seek, () => setPlaying(true));
  const replay = () => {
    if (idle || reduced) return start(0);
    unlock();
    setPlaying(false);
    // From a still, rewind from the end of that step.
    if (still !== null) {
      seek((still + 1) * dwell);
      setStill(null);
    }
    if (now.current <= 0) return start(0);
    rw.begin();
  };
  const toggle = () => {
    if (rw.rewinding) return;
    if (playing) return setPlaying(false);
    if (finished && !idle) return replay();
    // Paused part-way: carry on. From a still: play from that step; from the end or before the first play: from the start.
    if (moving && !finished) return start(now.current);
    start(idle || finished ? 0 : index * dwell);
  };
  const go = (i: number) => {
    setPlaying(false);
    rw.cancel();
    setIdle(false);
    setStill(i);
  };

  useKeys(root, toggle, replay);

  return (
    <div className="kern-scene" ref={root} data-kern-rewind={rw.rewinding || undefined} data-kern-steps data-kern-sound data-idle={idle || undefined}>
      <div className="kern-scene-head">
        <p className="kern-tag">{title}</p>
        <button type="button" className="kern-tag kern-scene-play" onClick={toggle} data-kern-play data-kern-tip="Space · R to replay" data-kern-tip-end>
          {playing ? <Pause aria-hidden="true" /> : finished ? <RotateCcw aria-hidden="true" /> : <Play aria-hidden="true" />}
          {playing ? 'Pause' : finished ? 'Replay' : 'Play'}
        </button>
      </div>

      <div className="kern-scene-stage" ref={stage} style={rw.style}>
        <div className="kern-scene-row">
          {panels.map((panel, i) => {
            const part = role(i);
            const waits = flowing && part === 'receives' && local < land;
            const own = step.panels[panel.id] ?? {};
            // In the first step there is no earlier state: the panel is bare until something reaches it.
            const state = !waits ? own : index > 0 ? (steps[index - 1].panels[panel.id] ?? {}) : { meter: own.meter };
            const link = step.links?.[i];
            // An earlier step sent something along this link.
            const walked = steps.slice(0, index).some((s) => s.links?.[i]?.packet);
            // Lit while it sends, and for a moment after something reaches it.
            const lit = flowing && ((part === 'sends' && local >= leave * 0.4 && local < land) || (part === 'receives' && local >= land && local < land + 600));
            // How far the packet has come, 0 to 1, from the panel that sends it.
            const raw = clamp((local - leave) / (land - leave), 0, 1);
            const p = ease(raw);
            const at = link?.reverse ? 1 - p : p;
            return [
              <div className="kern-scene-panel" key={panel.id} data-lit={lit || undefined} data-wide={panel.wide || undefined} data-quiet={state.dim || undefined}>
                <div className="kern-scene-panel-head">
                  <span className="kern-tag">{panel.title}</span>
                  {state.status && (
                    // Keyed by its text, so a new status arrives rather than swaps.
                    <span className="kern-tag kern-scene-status" key={state.status} data-tone={state.tone ?? 'muted'}>
                      {state.status}
                    </span>
                  )}
                </div>
                <div className="kern-scene-panel-body" style={{ '--kern-rows': rows(panel.id) } as React.CSSProperties}>
                  {state.lines?.map((line, k) => {
                    const l = typeof line === 'string' ? { text: line } : line;
                    return (
                      <span key={`${k}-${l.text}`} data-dim={l.dim || undefined} data-code={l.code || undefined} data-focus={l.focus || l.held || undefined}>
                        {l.code ? tokens(l.text).map((tok, n) => <span key={n} data-tok={tok.kind}>{tok.text}</span>) : l.text}
                        {l.held && <Pause className="kern-scene-held" aria-hidden="true" />}
                      </span>
                    );
                  })}
                  {state.meter && (
                    <span className="kern-scene-meter" data-dim>
                      {state.meter.label}
                      <span aria-label={`${state.meter.filled} of ${state.meter.total}`} role="img">
                        {Array.from({ length: state.meter.total }, (_, k) => (
                          <i key={k} data-on={k < state.meter!.filled || undefined} />
                        ))}
                      </span>
                      {state.meter.note && (
                        <span className="kern-scene-meter-note" key={state.meter.note}>
                          {state.meter.note}
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>,
              i < panels.length - 1 && (
                <div className="kern-scene-link" key={`${panel.id}-link`} data-active={(link?.active && !(flowing && link.packet)) || undefined} data-walked={walked || undefined} data-from={flowing && link?.packet ? (link.reverse ? 'end' : 'start') : undefined} data-landed={(flowing && link?.packet && raw >= 1) || undefined}>
                  {link?.label && (
                    <span className="kern-scene-link-label" key={link.label}>
                      {link.label}
                    </span>
                  )}
                  {link?.packet && flowing && (
                    // The part of the link the packet has covered.
                    <span className="kern-scene-trail" style={{ '--kern-a': Math.min(at, link.reverse ? 1 : 0), '--kern-b': Math.max(at, link.reverse ? 1 : 0) } as React.CSSProperties} />
                  )}
                  {link?.packet &&
                    (flowing ? (
                      <span className="kern-scene-packet" style={{ '--kern-at': at, opacity: clamp(Math.min(raw / 0.12, (1 - raw) / 0.12), 0, 1) } as React.CSSProperties}>{link.packet}</span>
                    ) : (
                      // Keyed by step so it settles afresh on every step.
                      <span className="kern-scene-packet" key={index} data-rest data-reverse={link.reverse || undefined}>
                        {link.packet}
                      </span>
                    ))}
                </div>
              ),
            ];
          })}
        </div>
        {/* Every caption has its line from the start, so the figure never changes height. */}
        <ol className="kern-scene-log">
          {steps.map((s, i) => {
            const state = i > index ? 'waiting' : i < index || (moving && finished) ? 'done' : 'active';
            const typing = flowing && i === index && !finished;
            const shown = typing ? Math.floor(clamp(local / Math.min(s.caption.length * 16, dwell * 0.55), 0, 1) * s.caption.length) : s.caption.length;
            return (
              <li key={i} data-state={state}>
                <span className="kern-scene-log-no">{i + 1}</span>
                <span>
                  {s.caption.slice(0, shown)}
                  {typing && playing && shown < s.caption.length && <i className="kern-scene-caret" />}
                  {shown < s.caption.length && <span className="kern-scene-untyped">{s.caption.slice(shown)}</span>}
                </span>
              </li>
            );
          })}
        </ol>

        {idle && (
          <button type="button" className="kern-scene-start" onClick={() => start(0)} aria-label="Play">
            <Play aria-hidden="true" />
          </button>
        )}
      </div>

      <ol className="kern-scene-steps">
        {steps.map((s, i) => (
          <li key={i} data-done={i < index || (moving && finished) || undefined} style={flowing && i === index && !finished ? ({ '--kern-progress': local / dwell } as React.CSSProperties) : undefined}>
            <button type="button" onClick={() => go(i)} data-kern-step aria-current={i === index ? 'step' : undefined}>
              <span className="kern-scene-step-no">{i + 1}</span>
              <span className="kern-tag">{s.label}</span>
            </button>
          </li>
        ))}
        {/* Narrow figures show numerals only, with the current step named here. */}
        <li className="kern-tag kern-scene-current" aria-hidden="true">
          {step.label}
        </li>
      </ol>
      {rw.warp}
    </div>
  );
}

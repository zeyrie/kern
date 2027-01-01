// What every played figure shares: one play clock, replay rewinds, and the keyboard works.
//
// usePlayClock: the clock a played figure draws itself from. It waits under the figure's play
// button (or plays once on view), plays in time with sound cues, pauses, holds, replays with a
// rewind, rests finished under reduced motion and in kern check's stills, and names the moments
// worth checking (marks). Under window.kernSeek, which only kern check's init script sets, it puts
// a handle on the figure's root (el.kernClock) that moves the clock to any moment, paused.
//
// Time-purity: the picture at time t depends only on t, the props, the layout and the reader's
// choices outside the clock (a tab, a mode), never on how the clock got to t. So no timers,
// Date.now() or per-frame counters in what is drawn: a packet's place is `(t - leave) / (land -
// leave)`, not a value moved a little on each frame. Sound goes in `cues` or `onTick`, never in a render.
//
// Rewind: the figure's clock runs back to zero, fast at first, while a band of distortion
// sweeps up its stage. The figure draws itself from its clock, so un-playing needs nothing of
// its own. The band is an SVG displacement filter: noise in one strip pushes the pixels under
// it sideways; everywhere else the map is flat grey, which moves nothing.
//
// Keys: Space plays or pauses and R replays, while the pointer is over the figure or the focus
// is inside it.
import { useEffect, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode, type RefObject } from 'react';
import { play as sound, unlock, type Cue } from './sound.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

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
  interface Window {
    kernStill?: boolean;
    kernSeek?: boolean;
  }
  interface HTMLElement {
    kernClock?: KernClock;
  }
}

const reduceQuery = '(prefers-reduced-motion: reduce)';
/** kern check's stills, or reduced motion: show the finished state. */
export const still = () => typeof window !== 'undefined' && (!!window.kernStill || window.matchMedia(reduceQuery).matches);
/** Under window.kernSeek (the CLI's init script only). */
export const seeking = () => typeof window !== 'undefined' && !!window.kernSeek;

export type PlayOptions = {
  /** The whole timeline, ms. */
  total: number;
  /** data-kern-clock's value: the figure's name in kern check's messages. */
  name?: string;
  /** 'press' (default): waits under its play button, as the kit's figures do.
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
  /** ms each stop is held under reducedPlay 'steps'. Default 1600. */
  stopHold?: number;
  /** Playback speed: 2 plays twice as fast. */
  speed?: number;
  /** Sounds at points on the timeline, played while the clock plays through them (never on a seek or a rewind). */
  cues?: { at: number; cue: Cue }[];
  /** Called on every frame while playing (never on a seek or a rewind), for sound that follows spans rather than
   *  points, such as typing. Never for drawing. */
  onTick?: (from: number, to: number) => void;
  /** Named moments, ms. Merged with the step-N marks from stops; a name given here wins. */
  marks?: Record<string, number>;
  /** What a seek does, when the figure has more than a clock (a still step to leave). Default: hold(ms). */
  onSeek?: (ms: number) => void;
  /** Called each time it starts playing. */
  onStart?: () => void;
  /** false: the figure wires Space and R itself with useKeys, around its own toggle and replay. Default true. */
  keys?: boolean;
};

export type Play = {
  /** The clock, ms: draw everything from it. */
  t: number;
  /** The clock outside React's state, for handlers that run between renders. */
  now: MutableRefObject<number>;
  playing: boolean;
  /** Playing or rewinding. */
  busy: boolean;
  finished: boolean;
  /** Waiting to be played for the first time, under the play button. */
  idle: boolean;
  /** Hydrated, and two frames later. */
  ready: boolean;
  /** prefers-reduced-motion, following the setting as it changes. */
  reduced: boolean;
  /** The reader pressed something (or a seek held it): no autoplay after that. */
  touched: MutableRefObject<boolean>;
  /** It has played at least once. */
  started: MutableRefObject<boolean>;
  rw: ReturnType<typeof useRewind>;
  /** Play from `from`, or from where it is. Pressing it is also what lets the browser start sound. */
  play(from?: number): void;
  pause(): void;
  /** Pause while playing; replay when finished; otherwise play. */
  toggle(): void;
  /** Rewind, then play from the start (straight from the start when waiting, at 0 or under reduced motion). */
  replay(): void;
  /** Stop everything (play, rewind) and rest at `at` (default: where it is). */
  hold(at?: number): void;
  /** With stops: how many steps are finished, how many there are, and go(k) to rest at the end of step k (0-based). */
  steps: { done: number; count: number; go(k: number): void } | null;
  /** Spread on the figure's root: ref, data-kern-clock, data-kern-rewind, data-idle. */
  rootProps: { ref: RefObject<HTMLDivElement | null>; 'data-kern-clock': string; 'data-kern-rewind'?: true; 'data-idle'?: true };
  /** Spread on the stage: ref and the rewind's style. Put rw.warp anywhere inside the root. */
  stageProps: { ref: RefObject<HTMLDivElement | null>; style?: CSSProperties };
};

/** The marks a clock shows: step-N from its stops, then its own (which win), in time order. */
function markSet(total: number, stops: number[] | undefined, own: Record<string, number> | undefined) {
  const out: Record<string, number> = {};
  stops?.forEach((end, k) => (out[`step-${k + 1}`] = k === stops.length - 1 ? total : end - 1));
  Object.assign(out, own);
  return Object.fromEntries(Object.entries(out).map(([name, at]) => [name, clamp(Math.round(at), 0, total)] as const).sort((a, b) => a[1] - b[1]));
}

export function usePlayClock(o: PlayOptions): Play {
  const { total, name = '', autoplay = 'press', initial = total, stops, reducedPlay = 'time', stopHold = 1600, speed = 1, keys = true } = o;
  const [t, setT] = useState(initial);
  const [playing, setPlaying] = useState(false);
  const [idle, setIdle] = useState(false);
  const [ready, setReady] = useState(false);
  const [reduced, setReduced] = useState(false);
  // A seek renders even when nothing it sets changes, so its promise can resolve from an effect.
  const [, rerender] = useState(0);
  const now = useRef(initial);
  const touched = useRef(false);
  const started = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const latest = useRef(o);
  latest.current = o;
  const set = (value: number) => {
    now.current = value;
    setT(value);
  };

  // Hydrated: with motion, back to the start, waiting under the play button. kern check's stills,
  // its seeks and reduced motion keep `initial`, and nothing starts by itself.
  useEffect(() => {
    const query = window.matchMedia(reduceQuery);
    setReduced(query.matches);
    if (!still() && !seeking()) {
      set(0);
      setIdle(true);
    }
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => setReady(true))));
    const change = () => setReduced(query.matches);
    query.addEventListener('change', change);
    return () => {
      cancelAnimationFrame(frame);
      query.removeEventListener('change', change);
    };
  }, []);

  // The frame loop: the clock moves, and the cues it passes sound.
  useEffect(() => {
    if (!playing) return;
    const mode = reduced ? reducedPlay : 'time';
    let frame = 0;
    let before = performance.now();
    let waited = 0;
    let first = true;
    const tick = (time: number) => {
      const from = now.current;
      // The first frame's time can be a little before `before`.
      const dt = clamp(time - before, 0, 64);
      before = time;
      let to = Math.min(total, from + dt * speed);
      if (mode === 'end') to = total;
      else if (mode === 'steps') {
        waited += dt;
        to = from;
        if (first || waited >= stopHold) {
          waited = 0;
          to = Math.min(total, stops?.find((end) => end > from) ?? total);
        }
      }
      first = false;
      for (const c of latest.current.cues ?? []) if (c.at > from && c.at <= to) sound(c.cue);
      latest.current.onTick?.(from, to);
      set(to);
      if (to >= total) return setPlaying(false);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, total, speed, reduced, reducedPlay, stopHold, stops?.join()]);

  // A replay un-plays the figure first: its clock runs back under a band of distortion.
  const rw = useRewind(stage, now, total, set, () => setPlaying(true));
  const finished = t >= total;

  const run = (from?: number) => {
    touched.current = true;
    started.current = true;
    setIdle(false);
    if (from !== undefined) set(from);
    setPlaying(true);
    latest.current.onStart?.();
  };
  const playFrom = (from?: number) => {
    unlock();
    run(from);
  };
  const pause = () => setPlaying(false);
  const hold = (at = now.current) => {
    touched.current = true;
    setPlaying(false);
    rw.cancel();
    setIdle(false);
    set(clamp(at, 0, total));
  };
  const replay = () => {
    if (idle || reduced || now.current <= 0) return playFrom(0);
    unlock();
    touched.current = true;
    setPlaying(false);
    rw.begin();
  };
  const toggle = () => {
    if (rw.rewinding) return;
    if (playing) return pause();
    if (finished && !idle) return replay();
    playFrom(finished ? 0 : undefined);
  };

  const keyed = useRef({ toggle, replay });
  keyed.current = { toggle, replay };
  useKeys(keys ? root : { current: null }, () => keyed.current.toggle(), () => keyed.current.replay());

  // Autoplay on view: once, when 40 % of it is on screen or it fills 40 % of the window.
  const runLater = useRef(run);
  runLater.current = run;
  useEffect(() => {
    const el = root.current;
    if (autoplay !== 'view' || !el || still() || seeking() || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const seen = entries.some((e) => e.isIntersecting && (e.intersectionRatio >= 0.4 || e.intersectionRect.height >= 0.4 * window.innerHeight));
        if (!seen) return;
        observer.disconnect();
        if (!touched.current && !started.current) runLater.current(0);
      },
      { threshold: Array.from({ length: 21 }, (_, k) => k / 20) },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [autoplay]);

  // The handle, under kernSeek only: a seek resolves once its moment has rendered, two frames later.
  const pending = useRef<{ ms: number; done: () => void } | null>(null);
  useEffect(() => {
    const waiting = pending.current;
    if (waiting && t === waiting.ms) {
      pending.current = null;
      requestAnimationFrame(() => requestAnimationFrame(() => waiting.done()));
    }
    const el = root.current;
    if (!seeking() || !el) return;
    const marks = markSet(total, latest.current.stops, latest.current.marks);
    el.kernClock = {
      version: 1,
      name,
      total,
      marks,
      get now() {
        return now.current;
      },
      seek: (ms: number) =>
        new Promise<void>((resolve) => {
          const at = clamp(Number(ms) || 0, 0, total);
          pending.current?.done();
          pending.current = { ms: at, done: resolve };
          touched.current = true;
          (latest.current.onSeek ?? hold)(at);
          rerender((n) => n + 1);
        }),
    };
  });

  const steps = stops?.length
    ? {
        done: stops.filter((end) => t >= end).length,
        count: stops.length,
        go: (k: number) => hold(k >= stops.length - 1 ? total : stops[clamp(k, 0, stops.length - 1)] - 1),
      }
    : null;

  return {
    t,
    now,
    playing,
    busy: playing || rw.rewinding,
    finished,
    idle,
    ready,
    reduced,
    touched,
    started,
    rw,
    play: playFrom,
    pause,
    toggle,
    replay,
    hold,
    steps,
    rootProps: { ref: root, 'data-kern-clock': name, 'data-kern-rewind': rw.rewinding || undefined, 'data-idle': idle || undefined },
    stageProps: { ref: stage, style: rw.style },
  };
}
const BAND = 48; // the filter region's margin above and below the stage: more than half the band's 68 px

export function useRewind(stage: RefObject<HTMLElement | null>, now: MutableRefObject<number>, total: number, seek: (value: number) => void, done: () => void) {
  // Where the band is, 1 at the bottom of the stage; null when not rewinding.
  const [band, setBand] = useState<number | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const id = useRef(`kern-warp-${Math.random().toString(36).slice(2, 8)}`).current;
  const latest = useRef({ seek, done });
  latest.current = { seek, done };
  const rewinding = band !== null;

  useEffect(() => {
    if (!rewinding) return;
    const from = now.current;
    const length = clamp(360 + (from / total) * 760, 420, 1120);
    const began = performance.now();
    let frame = 0;
    const tick = (time: number) => {
      const p = clamp((time - began) / length, 0, 1);
      const eased = 1 - Math.pow(1 - p, 2.4);
      latest.current.seek(from * (1 - eased));
      setBand(1 - eased);
      if (p >= 1) {
        setBand(null);
        latest.current.seek(0);
        latest.current.done();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [rewinding, total]);

  const begin = () => {
    const box = stage.current?.getBoundingClientRect();
    if (box) setSize({ w: box.width, h: box.height });
    setBand(1);
  };
  const cancel = () => setBand(null);
  const on = rewinding && size.w > 0;
  const style: CSSProperties | undefined = on ? { filter: `url(#${id})` } : undefined;
  const warp: ReactNode = on ? (
    <svg className="kern-warp" aria-hidden="true">
      {/* The region reaches a band's height past the stage at top and bottom, so the band never touches its edge: where it
          did (clamped to the top at the end, past the bottom at the start), Safari painted the whole stage blank. */}
      <filter id={id} x={-24} y={-BAND} width={size.w + 48} height={size.h + 2 * BAND} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feFlood floodColor="rgb(128,128,128)" result="flat" />
        <feTurbulence type="fractalNoise" baseFrequency="0.011 0.085" numOctaves={2} seed={Math.round(band! * 40)} x={-24} y={band! * size.h - 34} width={size.w + 48} height={68} result="noise" />
        <feColorMatrix in="noise" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0 1" result="solid" />
        <feMerge result="map">
          <feMergeNode in="flat" />
          <feMergeNode in="solid" />
        </feMerge>
        <feDisplacementMap in="SourceGraphic" in2="map" scale={22} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  ) : null;
  /** `style` goes on the stage, `warp` anywhere inside the figure, `rewinding` on its root as data-kern-rewind. */
  return { rewinding, begin, cancel, style, warp };
}

export function useKeys(root: RefObject<HTMLElement | null>, toggle: () => void, replay: () => void) {
  const latest = useRef({ toggle, replay });
  latest.current = { toggle, replay };
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (!el.matches(':hover') && !el.contains(document.activeElement)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key === 'r' || event.key === 'R') latest.current.replay();
      else if (event.key === ' ' && !target?.closest('button, a')) latest.current.toggle();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

// Cycle: a process that comes back to where it started, played back as one continuous
// timeline. It answers "how does this feed back into itself?". A cycle is data: three to
// eight stations on a ring, and a list of steps saying which station each step reaches and
// what happens there.
//
// The ring always shows which way round it goes: an arrow sits between every two stations.
// Played, each step sends a marker clockwise along the ring from the previous step's station
// to this one's, leaving a trail over the part of the ring it has covered; the station it
// reaches lights only when it lands, the middle of the ring changes to what happens there,
// and only then is the step's caption typed, so the eye follows one thing at a time. When
// the steps go round more than once, the middle counts the rounds: the point of a loop is
// that the second round is not the first. Pressed step by step, with reduced motion, and
// before any JavaScript has loaded, every step is a complete still. With sound on in the
// page bar, leaving, landing and the end are audible.
//
// Beside the ring (under it when the figure is narrow) is a log: each step's caption stays
// on its own line. So the finished figure shows the whole loop, not only where it ended.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { play, unlock, type Cue } from '../sound.ts';
import type { Tone } from '../scene/Scene.tsx';
import { useKeys, useRewind } from '../replay.tsx';
import './cycle.css';

export interface CycleStep {
  /** The id of the station this step reaches. */
  at: string;
  /** Step strip label, one or two words. */
  label: string;
  /** One sentence, typed into the log under the figure. */
  caption: string;
  /** Lines shown in the middle of the ring, up to three. */
  lines?: (string | { text: string; dim?: boolean })[];
  /** Short state above the lines, toned. */
  status?: string;
  tone?: Tone;
}

export interface CycleProps {
  title: string;
  /** Clockwise from the top. */
  stations: { id: string; label: string }[];
  steps: CycleStep[];
  /** The still shown where the figure cannot play: no JavaScript, reduced motion (0-based). A reader who can play it sees the start. */
  initialStep?: number;
  /** Milliseconds each step takes while playing. */
  dwell?: number;
  /** The word that counts the rounds when the steps go round more than once: "Round 2". */
  round?: string;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
// Slow out of a station, quick through the middle of the arc, slow into the next.
const ease = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const rad = (deg: number) => (deg * Math.PI) / 180;

/** A point on the ring, as a percentage of the ring box, clockwise from the top. */
const onRing = (deg: number) => {
  const r = rad(deg);
  return { x: 50 + 50 * Math.sin(r), y: 50 - 50 * Math.cos(r) };
};

/** Which side of its dot a station's label sits on, so it stays outside the ring. */
const labelSide = (deg: number) => {
  const r = rad(deg);
  const dx = Math.sin(r);
  const dy = -Math.cos(r);
  return dx > 0.25 ? 'right' : dx < -0.25 ? 'left' : dy < 0 ? 'top' : 'bottom';
};

export default function Cycle({ title, stations, steps, initialStep = 0, dwell = 3000, round = 'Round' }: CycleProps) {
  const last = steps.length - 1;
  const n = Math.max(1, stations.length);
  const total = steps.length * dwell;
  // Within a step: the marker leaves the last station, travels the arc, and lands.
  const leave = dwell * 0.1;
  const land = leave + clamp(dwell * 0.42, 300, 1100);

  // A still (one step, complete) or a moment on the timeline.
  const [still, setStill] = useState<number | null>(() => clamp(initialStep, 0, last));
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

  // The station each step reaches, and how far clockwise the marker travels to get there.
  const order = useMemo(() => new Map(stations.map((s, i) => [s.id, i])), [stations]);
  const at = (i: number) => order.get(steps[i].at) ?? 0;
  const travelOf = (i: number) => {
    const prev = i === 0 ? at(i) : at(i - 1);
    return { prev, cur: at(i), travel: (at(i) - prev + n) % n };
  };

  const cues = useMemo(() => {
    const out: { at: number; cue: Cue }[] = [];
    steps.forEach((_, i) => {
      const prev = i === 0 ? at(i) : at(i - 1);
      const travels = prev !== at(i);
      if (travels) out.push({ at: i * dwell + leave, cue: 'send' }, { at: i * dwell + land, cue: 'land' });
      // The caption is typed once the marker has landed.
      out.push({ at: i * dwell + (travels ? land : 0) + 1, cue: 'type' });
    });
    out.push({ at: total - 1, cue: 'done' });
    return out;
  }, [steps, dwell, leave, land, total, order]);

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

  // The middle keeps room for the longest step, so nothing around the ring moves.
  const rows = Math.max(1, ...steps.map((s) => s.lines?.length ?? 0));
  const chars = Math.max(1, ...stations.map((s) => s.label.length));

  const moving = still === null;
  const index = moving ? Math.min(last, Math.floor(clock / dwell)) : still;
  const local = moving ? clock - index * dwell : dwell;
  // With reduced motion the timeline still advances, but shows each step as a still.
  const flowing = moving && !reduced;
  const finished = moving ? clock >= total : still >= last;
  const step = steps[index];

  const { prev, travel } = travelOf(index);
  // A step whose station is the previous one (or the first step) has no arc to travel.
  const landed = !flowing || travel === 0 || local >= land || finished;
  // While the marker is in flight, the previous step still holds the middle of the ring.
  const reached = landed ? index : Math.max(0, index - 1);
  const shown = steps[reached];
  const currentStation = at(reached);
  const currentTone: Tone = shown.tone ?? 'accent';

  // Stations the marker has reached stay marked, like walked links in a Scene.
  const visited = new Set<number>();
  for (let i = 0; i <= reached; i++) visited.add(at(i));

  const per = 360 / n;
  const turn = travel * per;
  let markerAngle = at(index) * per;
  // Degrees into the current arc while the marker is in flight.
  let flight = 0;
  if (flowing && travel > 0) {
    flight = turn * ease(clamp((local - leave) / (land - leave), 0, 1));
    markerAngle = prev * per + flight;
  }
  const marker = onRing(markerAngle);

  // How far round the marker has come since the first step: the trail, and the rounds.
  let covered = 0;
  for (let i = 1; i <= reached; i++) covered += travelOf(i).travel;
  const origin = at(0) * per;
  const sweep = Math.min(360, covered * per + (landed ? 0 : flight));
  // Rounds are counted only when the steps pass the first station again.
  const rounds = steps.reduce((sum, _, i) => sum + (i ? travelOf(i).travel : 0), 0) >= n;
  const roundNo = Math.floor(covered / n) + 1;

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
    <div className="kern-cycle" ref={root} data-kern-rewind={rw.rewinding || undefined} data-kern-steps data-kern-sound data-idle={idle || undefined} style={{ '--kern-chars': chars } as React.CSSProperties}>
      <div className="kern-cycle-head">
        <p className="kern-tag">{title}</p>
        <button type="button" className="kern-tag kern-cycle-play" onClick={toggle} data-kern-play data-kern-tip="Space · R to replay" data-kern-tip-end>
          {playing ? <Pause aria-hidden="true" /> : finished ? <RotateCcw aria-hidden="true" /> : <Play aria-hidden="true" />}
          {playing ? 'Pause' : finished ? 'Replay' : 'Play'}
        </button>
      </div>

      <div className="kern-cycle-stage" ref={stage} style={rw.style}>
        <div className="kern-cycle-field">
          <div className="kern-cycle-ring">
            <ul className="kern-cycle-stations" aria-label="Stations">
              {stations.map((station, i) => {
                const angle = per * i;
                const point = onRing(angle);
                const state = i === currentStation ? 'current' : visited.has(i) ? 'visited' : 'idle';
                return (
                  <li
                    key={station.id}
                    className="kern-cycle-station"
                    data-side={labelSide(angle)}
                    data-state={state}
                    data-tone={state === 'current' ? currentTone : undefined}
                    aria-current={state === 'current' ? 'true' : undefined}
                    style={{ left: `${point.x}%`, top: `${point.y}%` }}
                  >
                    <span className="kern-tag kern-cycle-station-label" data-kern-fit>
                      {station.label}
                    </span>
                  </li>
                );
              })}
            </ul>

            {/* The part of the ring the marker has covered, and an arrow between every two stations. */}
            <span className="kern-cycle-trail" aria-hidden="true" style={{ '--kern-from': `${origin}deg`, '--kern-sweep': `${sweep}deg` } as React.CSSProperties} />
            {stations.map((station, i) => {
              const mid = per * (i + 0.5);
              const point = onRing(mid);
              const passed = sweep >= 360 || sweep >= (mid - origin + 360) % 360;
              return (
                <span key={station.id} className="kern-cycle-way" data-passed={passed || undefined} aria-hidden="true" style={{ left: `${point.x}%`, top: `${point.y}%`, rotate: `${mid}deg` }}>
                  <ChevronRight />
                </span>
              );
            })}

            <div className="kern-cycle-centre" style={{ '--kern-rows': rows } as React.CSSProperties}>
              {/* Keyed by the step that has reached its station, so its content arrives afresh. */}
              <div className="kern-cycle-centre-in" key={reached}>
                {rounds && (
                  <span className="kern-tag kern-cycle-round">
                    {round} {roundNo}
                  </span>
                )}
                <span className="kern-cycle-status-slot">
                  {shown.status && (
                    <span className="kern-tag kern-cycle-status" key={shown.status} data-tone={shown.tone ?? 'muted'} data-kern-fit>
                      {shown.status}
                    </span>
                  )}
                </span>
                <div className="kern-cycle-lines">
                  {shown.lines?.map((line, k) => {
                    const l = typeof line === 'string' ? { text: line } : line;
                    return (
                      <span key={`${k}-${l.text}`} data-dim={l.dim || undefined} data-kern-fit>
                        {l.text}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            <span className="kern-cycle-marker" aria-hidden="true" style={{ left: `${marker.x}%`, top: `${marker.y}%` }} />
          </div>

          {idle && (
            <button type="button" className="kern-cycle-start" onClick={() => start(0)} aria-label="Play">
              <Play aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Every caption has its line from the start, so the figure never changes height. */}
        <ol className="kern-cycle-log">
          {steps.map((s, i) => {
            const state = i > index ? 'waiting' : i < index || (moving && finished) ? 'done' : 'active';
            const typing = flowing && i === index && !finished;
            // Typed once the marker has landed, so the reader watches one thing at a time.
            const from = travel > 0 ? land : 0;
            const count = typing ? Math.floor(clamp((local - from) / Math.min(s.caption.length * 16, dwell * 0.4), 0, 1) * s.caption.length) : s.caption.length;
            return (
              <li key={i} data-state={state}>
                <span className="kern-cycle-log-no">{i + 1}</span>
                <span>
                  {s.caption.slice(0, count)}
                  {typing && playing && count < s.caption.length && <i className="kern-cycle-caret" />}
                  {count < s.caption.length && <span className="kern-cycle-untyped">{s.caption.slice(count)}</span>}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      <ol className="kern-cycle-steps">
        {steps.map((s, i) => (
          <li key={i} data-done={i < index || (moving && finished) || undefined} style={flowing && i === index && !finished ? ({ '--kern-progress': local / dwell } as React.CSSProperties) : undefined}>
            <button type="button" onClick={() => go(i)} data-kern-step aria-current={i === index ? 'step' : undefined}>
              <span className="kern-cycle-step-no">{i + 1}</span>
              <span className="kern-tag">{s.label}</span>
            </button>
          </li>
        ))}
        {/* Narrow figures show numerals only, with the current step named here. */}
        <li className="kern-tag kern-cycle-current" aria-hidden="true">
          {step.label}
        </li>
      </ol>
      {rw.warp}
    </div>
  );
}

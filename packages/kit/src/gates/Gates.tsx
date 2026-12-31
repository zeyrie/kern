// Gates: a decision made by thresholds, shown as score bars. It answers "why did the rule
// decide this?". A case is a brief; every question has a score between 0 and 1 and, in the
// risk and fit groups, a limit. The part of each track from the limit upwards is tinted: it
// is the zone the bar must stay out of (a risk) or must reach (a fit). A risk whose bar
// enters its zone fires, and one that stays below is clear; a fit that reaches its zone
// passes, and one that stops short is short. Each row says so with an icon as well as colour,
// the rows that decided the case are banded, and each group's head counts them. Notes are
// recorded dimmed and decide nothing. A case can `skip` gates its rule does not apply to it
// (a question asked only of some kinds of case): they stay in place, dimmed, and count for
// nothing, so the reader sees that the rule differs, not a gap. Then the case's verdict lands.
//
// Played, each case has three beats, in the order the rule is applied: the risk bars grow
// and the group's count appears; then the fit bars and their count; then the verdict. Notes
// take no time. Pressed step by step, with reduced motion, and before any JavaScript has
// loaded, every case is a complete still. With sound on in the page bar, a risk fires with
// `fail`, a fit passes with `pass`, and each verdict lands.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Minus, Pause, Play, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { play, unlock, type Cue } from '../sound.ts';
import type { Tone } from '../scene/Scene.tsx';
import { useKeys, useRewind } from '../replay.tsx';
import './gates.css';

export interface GatesProps {
  title: string;
  groups: {
    title: string;
    rule?: string;
    kind: 'risk' | 'fit' | 'note';
    gates: { id: string; label: string; limit?: number }[];
  }[];
  cases: {
    /** Step label, e.g. "Unit A". */
    label: string;
    /** One line, shown above the gates. */
    brief: string;
    /** 0..1 per gate id. */
    scores: Record<string, number>;
    /** Gate ids the rule does not apply to this case: shown dimmed, deciding nothing. */
    skip?: string[];
    /** e.g. "Flash", "Opus". */
    verdict: string;
    /** Verdict tone; accent when omitted. */
    tone?: Tone;
    /** Caption: one sentence. */
    why: string;
  }[];
  /** The still shown where the figure cannot play: no JavaScript, reduced motion (0-based). A reader who can play it sees the start. */
  initialCase?: number;
  /** Milliseconds each case takes while playing. */
  dwell?: number;
}

type Outcome = 'fires' | 'clear' | 'passes' | 'short' | 'note' | 'skip';
type Kind = 'risk' | 'fit' | 'note';

// Within a group the bars start STAGGER apart and each grows for GROW. The group's count
// appears SETTLE after its last bar, and the next beat starts BEAT after that.
const STAGGER = 90;
const GROW = 420;
const SETTLE = 160;
const BEAT = 360;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (p: number) => 1 - Math.pow(1 - p, 3);
// The share of a bar's growth at which the bar reaches `ratio` of its score.
const reach = (ratio: number) => 1 - Math.cbrt(1 - ratio);

const outcomeOf = (kind: Kind, score: number, limit: number): Outcome =>
  kind === 'risk' ? (score >= limit ? 'fires' : 'clear') : kind === 'fit' ? (score >= limit ? 'passes' : 'short') : 'note';

/** What a group's head says once all its bars are in: how many of them decided the case. */
const summaryOf = (kind: Kind, outcomes: Outcome[]) => {
  if (kind === 'risk') {
    const n = outcomes.filter((o) => o === 'fires').length;
    return n ? { text: `${n} ${n === 1 ? 'fires' : 'fire'}`, state: 'fires' as const } : { text: 'none fire', state: 'good' as const };
  }
  const n = outcomes.filter((o) => o === 'short').length;
  return n ? { text: `${n} short`, state: 'short' as const } : { text: 'all pass', state: 'good' as const };
};

const WORDS: Record<Outcome, string> = {
  fires: 'fires',
  clear: 'clear',
  passes: 'passes',
  short: 'short',
  note: 'recorded, not scored',
  skip: 'not applied to this case',
};

export default function Gates({ title, groups, cases, initialCase = 0, dwell = 5000 }: GatesProps) {
  const last = Math.max(0, cases.length - 1);
  const total = cases.length * dwell;

  // A still (one case, complete) or a moment on the timeline.
  const [still, setStill] = useState<number | null>(clamp(initialCase, 0, last));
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

  // Each group's bars, when they start, and when its count and the verdict appear.
  const plan = useMemo(() => {
    const build = (scale: number) => {
      let cursor = 0;
      const out = groups.map((group) => {
        if (group.kind === 'note') {
          const gates = group.gates.map((gate) => ({ start: 0, grow: 0, limit: undefined as number | undefined, lit: cases.map((c) => ({ score: clamp(c.scores[gate.id] ?? 0, 0, 1), outcome: 'note' as Outcome, at: Infinity })) }));
          return { gates, summaryAt: Infinity, summaries: cases.map(() => null as ReturnType<typeof summaryOf> | null) };
        }
        const kind = group.kind;
        const grow = GROW * scale;
        const gates = group.gates.map((gate, k) => {
          const limit = clamp(gate.limit ?? 0, 0, 1);
          const start = cursor + k * STAGGER * scale;
          const lit = cases.map((c) => {
            const score = clamp(c.scores[gate.id] ?? 0, 0, 1);
            if (c.skip?.includes(gate.id)) return { score, outcome: 'skip' as Outcome, at: Infinity };
            const outcome = outcomeOf(kind, score, limit);
            const reaches = outcome === 'fires' || outcome === 'passes';
            // A bar that reaches its zone lights as it crosses the limit; one that does not, when it stops.
            const at = reaches ? (score > 0 ? start + grow * reach(clamp(limit / score, 0, 1)) : start) : start + grow;
            return { score, outcome, at };
          });
          return { start, grow, limit: limit as number | undefined, lit };
        });
        const summaryAt = cursor + Math.max(0, group.gates.length - 1) * STAGGER * scale + grow + SETTLE * scale;
        cursor = summaryAt + BEAT * scale;
        return { gates, summaryAt, summaries: cases.map((_, ci) => summaryOf(kind, gates.map((g) => g.lit[ci].outcome)) as ReturnType<typeof summaryOf> | null) };
      });
      return { groups: out, verdictAt: cursor };
    };
    // A short dwell compresses the same sequence, so the verdict still lands well inside its case.
    const natural = build(1);
    return natural.verdictAt > dwell * 0.6 ? build((dwell * 0.6) / natural.verdictAt) : natural;
  }, [groups, cases, dwell]);

  const cues = useMemo(() => {
    const out: { at: number; cue: Cue }[] = [];
    for (const group of plan.groups)
      for (const gate of group.gates)
        cases.forEach((_, ci) => {
          const g = gate.lit[ci];
          const at = ci * dwell + g.at + 1;
          if (g.outcome === 'fires') out.push({ at, cue: 'fail' });
          else if (g.outcome === 'passes') out.push({ at, cue: 'pass' });
        });
    cases.forEach((_, ci) => out.push({ at: ci * dwell + plan.verdictAt + 1, cue: 'land' }));
    out.push({ at: total - 1, cue: 'done' });
    return out;
  }, [plan, cases, dwell, total]);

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

  const moving = still === null;
  const index = moving ? Math.min(last, Math.floor(clock / dwell)) : still;
  const local = moving ? clock - index * dwell : dwell;
  // With reduced motion the timeline still advances, but shows each case complete.
  const flowing = moving && !reduced;
  const t = flowing ? local : dwell;
  const finished = moving ? clock >= total : still >= last;
  const item = cases[index];
  const verdictShown = !flowing || t >= plan.verdictAt;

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
    // Paused part-way: carry on. From a still: play from that case; from the end or before the first play: from the start.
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
    <div className="kern-gates" ref={root} data-kern-rewind={rw.rewinding || undefined} data-kern-steps data-kern-sound data-idle={idle || undefined} data-flowing={flowing || undefined}>
      <div className="kern-gates-head">
        <p className="kern-tag">{title}</p>
        <button type="button" className="kern-tag kern-gates-play" onClick={toggle} data-kern-play data-kern-tip="Space · R to replay" data-kern-tip-end>
          {playing ? <Pause aria-hidden="true" /> : finished ? <RotateCcw aria-hidden="true" /> : <Play aria-hidden="true" />}
          {playing ? 'Pause' : finished ? 'Replay' : 'Play'}
        </button>
      </div>

      <div className="kern-gates-stage" ref={stage} style={rw.style}>
        {/* Every brief keeps its line, so the gates never move when the case changes. */}
        <p className="kern-gates-brief">
          {cases.map((c, i) => (
            <span key={i} className="kern-gates-brief-line" data-active={i === index || undefined} aria-hidden={i !== index || undefined}>
              <span className="kern-tag">{c.label}</span>
              <span>{c.brief}</span>
            </span>
          ))}
        </p>

        <div className="kern-gates-groups">
          {groups.map((group, gi) => (
            <div key={`${group.title}-${gi}`} className="kern-gates-group" data-kind={group.kind}>
              <div className="kern-gates-group-head">
                <p className="kern-gates-group-line">
                  <span className="kern-tag kern-gates-group-title">{group.title}</span>
                  {/* How many of the group's gates decided the case, once its bars are in. */}
                  {plan.groups[gi].summaries[index] && (
                    <span className="kern-tag kern-gates-count" data-state={plan.groups[gi].summaries[index]!.state} data-shown={!flowing || t >= plan.groups[gi].summaryAt || undefined}>
                      {plan.groups[gi].summaries[index]!.text}
                    </span>
                  )}
                </p>
                {group.rule && <p className="kern-gates-rule">{group.rule}</p>}
              </div>
              <ul className="kern-gates-rows">
                {group.gates.map((gate, k) => {
                  const g = plan.groups[gi].gates[k];
                  const info = g.lit[index];
                  const note = group.kind === 'note';
                  const raw = note || !flowing ? 1 : clamp((t - g.start) / Math.max(1, g.grow), 0, 1);
                  const fill = info.outcome === 'skip' ? 0 : ease(raw) * info.score;
                  const pending = flowing && !note && t < g.start;
                  const lit = !note && (!flowing || t >= info.at);
                  const limit = g.limit;
                  const label = info.outcome === 'skip' ? WORDS.skip : limit === undefined ? `${info.score.toFixed(2)}, ${WORDS[info.outcome]}` : `${info.score.toFixed(2)} against a limit of ${limit.toFixed(2)}, ${WORDS[info.outcome]}`;
                  return (
                    <li key={gate.id} className="kern-gates-row" data-outcome={info.outcome} data-lit={lit || undefined} data-pending={pending || undefined}>
                      <span className="kern-gates-label" data-kern-fit>
                        {gate.label}
                      </span>
                      <span className="kern-gates-track" role="img" aria-label={label} style={{ '--kern-fill': fill, '--kern-limit': limit ?? 0 } as React.CSSProperties}>
                        {limit !== undefined && <i className="kern-gates-zone" />}
                        <i className="kern-gates-fill" />
                        {limit !== undefined && <i className="kern-gates-tick" />}
                      </span>
                      {/* A gate that was not applied has no score to show: a number would read as an answer. */}
                      <span className="kern-gates-score" aria-hidden="true">
                        {info.outcome === 'skip' ? '' : info.score.toFixed(2)}
                      </span>
                      <span className="kern-gates-sign" aria-hidden="true">
                        {info.outcome === 'fires' ? <TriangleAlert /> : info.outcome === 'short' ? <X /> : info.outcome === 'skip' ? <Minus /> : info.outcome === 'note' ? null : <Check />}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="kern-gates-result">
          <div className="kern-gates-verdict-slot">
            {verdictShown && (
              <p key={index} className="kern-gates-verdict" data-tone={item.tone ?? 'accent'}>
                {item.verdict}
              </p>
            )}
          </div>
          {/* Every why keeps its place, so the verdict never moves when the case changes. */}
          <p className="kern-gates-why">
            {cases.map((c, i) => (
              <span key={i} className="kern-gates-why-line" data-shown={(i === index && verdictShown) || undefined} aria-hidden={!(i === index && verdictShown) || undefined}>
                {c.why}
              </span>
            ))}
          </p>
        </div>

        {idle && (
          <button type="button" className="kern-gates-start" onClick={() => start(0)} aria-label="Play">
            <Play aria-hidden="true" />
          </button>
        )}
      </div>

      <ol className="kern-gates-steps">
        {cases.map((c, i) => (
          <li key={i} data-done={i < index || (moving && finished) || undefined} style={flowing && i === index && !finished ? ({ '--kern-progress': local / dwell } as React.CSSProperties) : undefined}>
            <button type="button" onClick={() => go(i)} data-kern-step aria-current={i === index ? 'step' : undefined}>
              <span className="kern-gates-step-no">{i + 1}</span>
              <span className="kern-tag">{c.label}</span>
            </button>
          </li>
        ))}
        {/* Narrow figures show numerals only, with the current case named here. */}
        <li className="kern-tag kern-gates-current" aria-hidden="true" data-kern-fit>
          {item.label}
        </li>
      </ol>
      {rw.warp}
    </div>
  );
}

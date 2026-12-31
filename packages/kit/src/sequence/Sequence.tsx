// Sequence: a source and what it means, drawn as it is written. On the left a file types out
// line by line; on the right its actors stand over their lifelines and each message is drawn
// between them the moment the line that sends it is written; under the diagram, checks arrive
// one at a time, each with its verdict, and then a summary line.
//
// A sequence can have several variants of the same thing (the flaw and the fix, before and
// after): played, one follows the other, the figure closing and opening like an iris between them, and the reader can
// pick one. The parts that differ are marked in the source and coloured in the diagram.
//
// A variant can have findings: once it is drawn, a magnifying glass travels to each one in
// turn (a message, or the marked part of a source line), enlarges what it is over, and leaves
// it ringed with a note saying what is wrong.
//
// It waits under a large play button and never starts by itself. Pressed variant by variant,
// with reduced motion, and before any JavaScript has loaded, each variant is a complete
// still. Replay rewinds; Space and R work as in every played figure.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, Pause, Play, RotateCcw, Search, TriangleAlert, X } from 'lucide-react';
import { play, unlock, type Cue } from '../sound.ts';
import { tokens } from '../code.ts';
import { useKeys, useRewind } from '../replay.tsx';
import './sequence.css';

export type Tone = 'muted' | 'accent' | 'positive' | 'caution' | 'negative' | 'info';

export interface SourceLine {
  text: string;
  /** Index of the message this line sends: it is drawn as the line is written. */
  sends?: number;
  /** A part of the line to mark, e.g. what differs from the other variant. */
  mark?: string;
}

export interface Message {
  /** Actor ids. */
  from: string;
  to: string;
  label: string;
  /** Colours the arrow: `negative` for one that can be tampered with, `positive` for a safe one. */
  tone?: Tone;
}

export interface SequenceCheck {
  /** What is asked: "confidentiality?" */
  text: string;
  /** About what, quieter: "m1" */
  detail?: string;
  /** The answer, shown in capitals at the right: "Pass", "Attack found". */
  verdict: string;
  /** `positive` gets a tick, `negative` a cross. */
  tone: 'positive' | 'negative';
}

export interface Finding {
  /** Index of the message it is about, or … */
  message?: number;
  /** … index of the source line it is about (0-based); the line's `mark` is what gets ringed. */
  line?: number;
  /** What is wrong, in a few words: "suite list is not authenticated". */
  note: string;
}

export interface SequenceVariant {
  /** One or two words, on its tab: "Unguarded". */
  label: string;
  /** The outcome, shown in the head once the checks are in: "Attack found". */
  status?: string;
  tone?: Tone;
  source?: (string | SourceLine)[];
  messages: Message[];
  /** Flaws to find, in the order the magnifying glass visits them. */
  findings?: Finding[];
  checks?: SequenceCheck[];
  /** A line under the checks: "2 of 2 queries failed · 1 ms". */
  summary?: string;
}

export interface SequenceProps {
  title: string;
  /** Name of the source, over it: "simple.vp". */
  file?: string;
  /** Left to right. */
  actors: { id: string; label: string }[];
  variants: SequenceVariant[];
  /** Words to colour as keywords, for a language the kit's small highlighter does not know. */
  keywords?: string[];
  /** The still shown where the figure cannot play: no JavaScript, reduced motion (0-based). */
  initialVariant?: number;
  /** The words on its parts, for a page in another language. */
  labels?: Partial<typeof LABELS>;
}

const LABELS = { play: 'Play', pause: 'Pause', replay: 'Replay', diagram: 'Diagram', checks: 'Checks', to: 'to' };

interface Span {
  start: number;
  end: number;
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const progress = (t: number, span: Span) => clamp((t - span.start) / (span.end - span.start), 0, 1);
const ease = (p: number) => 1 - Math.pow(1 - p, 3);

/** When each line is written, each message drawn and each check answered, in one variant. */
function plan(variant: SequenceVariant) {
  let t = 240;
  const source = (variant.source ?? []).map((raw) => (typeof raw === 'string' ? { text: raw } : raw));
  const draws: (Span | undefined)[] = variant.messages.map(() => undefined);
  const types = source.map((line) => {
    const span = { start: t, end: t + (line.text.trim() ? clamp(line.text.length * 9, 110, 420) : 50) };
    t = span.end + 40;
    if (line.sends !== undefined && variant.messages[line.sends]) draws[line.sends] = { start: span.end - 60, end: span.end + 460 };
    return span;
  });
  // Messages no line sends are drawn in order once the source is written.
  let after = t;
  const drawn = draws.map((span) => {
    if (span) return span;
    const own = { start: after + 120, end: after + 640 };
    after = own.end;
    return own;
  });
  t = Math.max(t, ...drawn.map((d) => d.end)) + 260;
  // The glass travels to each finding, rests on it, and the finding is marked as it leaves.
  const looks = (variant.findings ?? []).map(() => {
    const travel = { start: t, end: t + 620 };
    const at = travel.end + 560;
    t = at + 420;
    return { travel, at };
  });
  const lens = looks.length ? { start: looks[0].travel.start - 200, end: t + 460 } : undefined;
  if (lens) t = lens.end + 160;
  const checks = (variant.checks ?? []).map(() => {
    const at = t;
    t += 440;
    return at;
  });
  const verdict = t;
  return { source, types, draws: drawn, looks, lens, checks, verdict, length: verdict + 1900 };
}

/** A line as coloured pieces, cut so the marked part is pieces of its own. */
function pieces(text: string, mark: string | undefined, extra: Set<string>) {
  const at = mark ? text.indexOf(mark) : -1;
  const end = at + (mark?.length ?? 0);
  const out: { text: string; kind?: string; mark: boolean }[] = [];
  let pos = 0;
  for (const tok of tokens(text, extra)) {
    const from = pos;
    const to = (pos += tok.text.length);
    const cuts = [from, ...(at < 0 ? [] : [at, end].filter((c) => c > from && c < to)), to];
    for (let i = 0; i < cuts.length - 1; i++) {
      const marked = at >= 0 && cuts[i] >= at && cuts[i + 1] <= end;
      const before = out[out.length - 1];
      // The marked part is one piece, so it can be ringed as one thing.
      if (marked && before?.mark) before.text += text.slice(cuts[i], cuts[i + 1]);
      else out.push({ text: text.slice(cuts[i], cuts[i + 1]), kind: marked ? undefined : tok.kind, mark: marked });
    }
  }
  return out;
}

export default function Sequence({ title, file, actors, variants, keywords, initialVariant = 0, labels }: SequenceProps) {
  const words = { ...LABELS, ...labels };
  const last = variants.length - 1;
  const extra = useMemo(() => new Set(keywords ?? []), [keywords]);
  const plans = useMemo(() => {
    let offset = 0;
    return variants.map((v) => {
      const p = { ...plan(v), offset };
      offset += p.length;
      return p;
    });
  }, [variants]);
  const total = plans[last].offset + plans[last].length;

  // A still (one variant, complete) or a moment on the timeline.
  const [still, setStill] = useState<number | null>(clamp(initialVariant, 0, last));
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
    plans.forEach((p, i) => {
      for (const d of p.draws) out.push({ at: p.offset + d.start, cue: 'send' }, { at: p.offset + d.end, cue: 'land' });
      for (const look of p.looks) out.push({ at: p.offset + look.at, cue: 'fail' });
      p.checks.forEach((at, k) => out.push({ at: p.offset + at + 1, cue: variants[i].checks![k].tone === 'negative' ? 'fail' : 'pass' }));
    });
    return out;
  }, [plans, variants]);
  const typing = useMemo(() => plans.flatMap((p) => p.types.map((s) => ({ start: p.offset + s.start, end: p.offset + s.end }))), [plans]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);
    // `kern check` asks for stills. A reader who can play it finds it at the start.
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
      const to = Math.min(total, from + clamp(time - before, 0, 64));
      before = time;
      for (const c of cues) if (c.at > from && c.at <= to) play(c.cue);
      if (typing.some((span) => to >= span.start && to < span.end)) play('type');
      seek(to);
      if (to >= total) return setPlaying(false);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, total, cues, typing]);

  const moving = still === null;
  const index = moving ? Math.max(0, plans.findLastIndex((p) => clock >= p.offset)) : still;
  const p = plans[index];
  const variant = variants[index];
  // With reduced motion the timeline still advances, but shows each variant complete.
  const flowing = moving && !reduced;
  const local = clock - p.offset;
  const t = flowing ? local : Infinity;
  const finished = moving ? clock >= total : still >= last;
  // Between two variants the figure closes like an iris and opens again.
  const fade = !flowing ? 1 : Math.min(index > 0 ? clamp(local / 220, 0, 1) : 1, index < last ? clamp((p.length - local) / 320, 0, 1) : 1);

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
    if (still !== null) {
      seek(plans[still].offset + plans[still].length - 1);
      setStill(null);
    }
    if (now.current <= 0) return start(0);
    rw.begin();
  };
  const toggle = () => {
    if (rw.rewinding) return;
    if (playing) return setPlaying(false);
    if (finished && !idle) return replay();
    if (moving) return start(now.current);
    start(idle ? 0 : plans[index].offset);
  };
  const go = (i: number) => {
    setPlaying(false);
    rw.cancel();
    setIdle(false);
    setStill(i);
  };
  useKeys(root, toggle, replay);

  // Where the glass goes: the middle of each finding's target, measured from the stage.
  const findings = variant.findings ?? [];
  const [spots, setSpots] = useState<{ rest: [number, number]; at: ([number, number] | undefined)[] }>({ rest: [0, 0], at: [] });
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const at = (variants[index].findings ?? []).map((f) => {
        const target = f.message !== undefined ? el.querySelector(`[data-kern-spot="m${f.message}"]`) : (el.querySelector(`[data-kern-spot="l${f.line}"] [data-mark]`) ?? el.querySelector(`[data-kern-spot="l${f.line}"]`));
        const r = target?.getBoundingClientRect();
        return r ? ([r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top] as [number, number]) : undefined;
      });
      setSpots({ rest: [box.width - 44, box.height * 0.5], at });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [index, variants]);
  const found = (k: number) => t >= (p.looks[k]?.at ?? 0);
  const flagged = (kind: 'message' | 'line', n: number) => findings.findIndex((f, k) => f[kind] === n && found(k));
  // The glass: resting at the right edge, travelling, or over the finding it is looking at.
  const glass = (() => {
    if (!flowing || !p.lens || t < p.lens.start || t >= p.lens.end) return null;
    let [x, y] = spots.rest;
    let over = -1;
    p.looks.forEach((look, k) => {
      const to = spots.at[k];
      if (!to || t < look.travel.start) return;
      const e = ease(progress(t, look.travel));
      x += (to[0] - x) * e;
      y += (to[1] - y) * e;
      if (t >= look.travel.end - 120 && t < look.at + 340) over = k;
    });
    const back = ease(progress(t, { start: p.lens.end - 460, end: p.lens.end - 160 }));
    x += (spots.rest[0] - x) * back;
    y += (spots.rest[1] - y) * back;
    const f = over >= 0 ? findings[over] : undefined;
    const text = f ? (f.message !== undefined ? variant.messages[f.message]?.label : (p.source[f.line!]?.mark ?? p.source[f.line!]?.text.trim())) : undefined;
    return { x, y, text, opacity: Math.min(progress(t, { start: p.lens.start, end: p.lens.start + 200 }), 1 - progress(t, { start: p.lens.end - 160, end: p.lens.end })) };
  })();
  const lineNote = [...findings].reverse().find((f, k) => f.line !== undefined && found(findings.length - 1 - k));

  const centre = (id: string) => (Math.max(0, actors.findIndex((a) => a.id === id)) + 0.5) / actors.length;
  const name = (id: string) => actors.find((a) => a.id === id)?.label ?? id;
  const most = (count: (v: SequenceVariant) => number) => Math.max(...variants.map(count));
  const hasSource = variants.some((v) => v.source?.length);
  const hasChecks = variants.some((v) => v.checks?.length || v.summary);
  const decided = t >= p.verdict;

  return (
    <div className="kern-seq" ref={root} data-kern-steps data-kern-sound data-idle={idle || undefined} data-kern-rewind={rw.rewinding || undefined}>
      <div className="kern-seq-head">
        <p className="kern-tag">{title}</p>
        <button type="button" className="kern-tag kern-seq-play" onClick={toggle} data-kern-play data-kern-tip="Space · R to replay" data-kern-tip-end>
          {playing ? <Pause aria-hidden="true" /> : finished ? <RotateCcw aria-hidden="true" /> : <Play aria-hidden="true" />}
          {playing ? words.pause : finished ? words.replay : words.play}
        </button>
      </div>

      <div className="kern-seq-stage" ref={stage} style={rw.style}>
        <div className="kern-seq-body" data-source={hasSource || undefined} style={{ clipPath: fade < 1 ? `circle(${fade * 72}%)` : undefined, '--kern-lines': most((v) => v.source?.length ?? 0), '--kern-msgs': most((v) => v.messages.length), '--kern-notes': most((v) => (v.findings ?? []).filter((f) => f.message !== undefined).length), '--kern-checks': most((v) => (v.checks?.length ?? 0) + (v.summary ? 2 : 0)) } as React.CSSProperties}>
          {hasSource && (
            <div className="kern-seq-source">
              <p className="kern-tag kern-seq-bar">
                <span>
                  {file}
                  {lineNote && (
                    <span className="kern-seq-note" key={lineNote.note}>
                      <TriangleAlert aria-hidden="true" />
                      {lineNote.note}
                    </span>
                  )}
                </span>
                {variant.status && (
                  <span className="kern-seq-status" data-tone={variant.tone ?? 'muted'} data-shown={decided || undefined}>
                    {variant.status}
                  </span>
                )}
              </p>
              <div className="kern-seq-code">
                {p.source.map((line, l) => {
                  const span = p.types[l];
                  const shown = Math.floor(progress(t, span) * line.text.length);
                  const writing = flowing && playing && t >= span.start && t < span.end;
                  let seen = 0;
                  return (
                    <span key={`${index}-${l}`} className="kern-seq-line" data-kern-fit data-kern-spot={`l${l}`} data-flag={flagged('line', l) >= 0 || undefined} data-shown={t >= span.start || undefined}>
                      {pieces(line.text, line.mark, extra).map((piece, k) => {
                        const visible = clamp(shown - seen, 0, piece.text.length);
                        seen += piece.text.length;
                        return (
                          <span key={k} data-tok={piece.kind} data-mark={piece.mark || undefined}>
                            {piece.text.slice(0, visible)}
                            {visible < piece.text.length && <span className="kern-seq-untyped">{piece.text.slice(visible)}</span>}
                          </span>
                        );
                      })}
                      {flagged('line', l) >= 0 && <TriangleAlert className="kern-seq-alert" aria-hidden="true" />}
                      {writing && <i className="kern-seq-caret" style={{ '--kern-at': shown } as React.CSSProperties} />}
                      {!line.text && '\u200b'}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          <div className="kern-seq-side">
            <div className="kern-seq-diagram">
              <p className="kern-tag kern-seq-bar">
                <span>{words.diagram}</span>
                {!hasSource && variant.status && (
                  <span className="kern-seq-status" data-tone={variant.tone ?? 'muted'} data-shown={decided || undefined}>
                    {variant.status}
                  </span>
                )}
              </p>
              <span className="kern-sr">
                <span>{variant.messages.map((m, k) => `${name(m.from)} ${words.to} ${name(m.to)}: ${m.label}${findings.filter((f) => f.message === k).map((f) => ` (${f.note})`).join('')}. `)}</span>
              </span>
              <div className="kern-seq-actors" aria-hidden="true" style={{ '--kern-actors': actors.length } as React.CSSProperties}>
                {actors.map((a) => (
                  <span key={a.id} data-kern-fit>
                    {a.label}
                  </span>
                ))}
              </div>
              <div className="kern-seq-lanes" aria-hidden="true">
                {actors.map((a) => (
                  <i key={a.id} className="kern-seq-life" style={{ '--kern-x': centre(a.id) } as React.CSSProperties} />
                ))}
                {variant.messages.map((m, k) => {
                  const a = centre(m.from);
                  const b = centre(m.to);
                  const drawn = ease(progress(t, p.draws[k]));
                  return (
                    <span key={`${index}-${k}`} className="kern-seq-msg" data-tone={m.tone ?? 'muted'} data-reverse={b < a || undefined} data-landed={drawn >= 1 || undefined} data-noted={findings.some((f) => f.message === k) || undefined} data-flag={flagged('message', k) >= 0 || undefined} style={{ '--kern-a': Math.min(a, b), '--kern-b': Math.max(a, b), '--kern-p': drawn } as React.CSSProperties}>
                      <span className="kern-seq-msg-label" data-kern-fit data-kern-spot={`m${k}`}>
                        {m.label}
                      </span>
                      <i className="kern-seq-msg-line" />
                      <i className="kern-seq-msg-tip" />
                      {flagged('message', k) >= 0 && (
                        <span className="kern-seq-note">
                          <TriangleAlert />
                          {findings[flagged('message', k)].note}
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>

            {hasChecks && (
              <div className="kern-seq-checks">
                <p className="kern-tag">{words.checks}</p>
                <ul>
                  {(variant.checks ?? []).map((c, k) => (
                    <li key={`${index}-${k}`} data-tone={c.tone} data-shown={t >= p.checks[k] || undefined}>
                      {c.tone === 'negative' ? <X aria-hidden="true" /> : <Check aria-hidden="true" />}
                      <span data-kern-fit>
                        {c.text} {c.detail && <span className="kern-seq-detail">{c.detail}</span>}
                      </span>
                      <span className="kern-tag">{c.verdict}</span>
                    </li>
                  ))}
                </ul>
                {variant.summary && (
                  <p className="kern-seq-summary" data-tone={variant.tone ?? 'muted'} data-shown={decided || undefined}>
                    {variant.summary}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {glass && (
          <span className="kern-seq-lens" aria-hidden="true" style={{ translate: `${glass.x}px ${glass.y}px`, opacity: glass.opacity }}>
            <span className="kern-seq-lens-glass">{glass.text}</span>
            <Search />
          </span>
        )}

        {idle && (
          <button type="button" className="kern-seq-start" onClick={() => start(0)} aria-label={words.play}>
            <Play aria-hidden="true" />
          </button>
        )}
      </div>

      <ol className="kern-seq-steps" data-single={variants.length < 2 || undefined}>
        {variants.map((v, i) => (
          <li key={i} data-done={i < index || (moving && finished) || undefined} style={flowing && i === index && !finished ? ({ '--kern-progress': clamp(local / p.length, 0, 1) } as React.CSSProperties) : undefined}>
            <button type="button" onClick={() => go(i)} data-kern-step aria-current={i === index ? 'step' : undefined}>
              <span className="kern-seq-step-no">{i + 1}</span>
              <span className="kern-tag">{v.label}</span>
            </button>
          </li>
        ))}
      </ol>
      {rw.warp}
    </div>
  );
}

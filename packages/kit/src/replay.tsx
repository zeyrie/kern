// What every played figure shares: replay rewinds, and the keyboard works.
//
// Rewind: the figure's clock runs back to zero, fast at first, while a band of distortion
// sweeps up its stage. The figure draws itself from its clock, so un-playing needs nothing of
// its own. The band is an SVG displacement filter: noise in one strip pushes the pixels under
// it sideways; everywhere else the map is flat grey, which moves nothing.
//
// Keys: Space plays or pauses and R replays, while the pointer is over the figure or the focus
// is inside it.
import { useEffect, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode, type RefObject } from 'react';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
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

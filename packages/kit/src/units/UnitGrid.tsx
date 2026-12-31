// UnitGrid: every item of a dataset as one small square, coloured by kind and grouped, so
// the whole record is visible at a glance; choosing a square shows its details. It answers
// two questions: "how did it go overall, group against group?" (the colours, and the counts
// beside each group) and "what happened in that one?" (the panel under the grid).
//
// There is no timeline: the figure is not stepped and makes no sound, because nothing here
// happens in an order the reader must follow. The server render is the whole figure with
// the initial unit's details showing. In the browser, hovering, focusing or clicking a
// square chooses it, the arrow keys move the choice across the whole grid on one tab stop
// (Home and End go to the ends), and pressing a legend kind dims the other kinds and
// chooses the first square of that kind, so the rare ones are one press away.
//
// A large record can be searched and filtered: `filters` are groups of tags (an operating
// system, a kind of value), `search` adds a box that looks through names, codes, notes and
// sources. What does not match steps back; the count says how many do. Pointing at a square
// always shows it; a click pins one, and when the pointer leaves the squares the details go
// back to the pinned one, so they can be reached and used (a second click lets go). There, an item
// names its `related` items, which can be pressed, and a link to itself (the page address with
// the item's id), which the figure opens on. `list` adds a switch that lays every matching
// item out as a list under the grid.
//
// Two layouts show the same data. `grid` (the default) is the record at a glance: groups as
// rows of squares, one item's details under them. `map` is for looking things up: the groups
// and their marks stand in a column at the left, and the chosen group's items are listed at the
// right, the chosen one open, with arrows to step through them. A kind can have a `shape` as
// well as a colour, so kinds can be told apart without colour.
//
// In the map, everything that matches is listed at the right under its group's name, and the
// list scrolls to the open item. A legend kind is a filter like the others; pressing a group's
// name keeps to that group; each group's count is of what matches. A mark names itself when
// pointed at, the open item is tinted in its kind's colour, and the figure can fill the window
// (Escape closes). `footer` is a line under it; `download` offers the data as JSON.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Link2, List, Maximize2, Minus, Plus, Search, X } from 'lucide-react';
import type { Tone } from '../scene/Scene.tsx';
import './units.css';

export interface UnitKind {
  id: string;
  label: string;
  tone: Tone;
  /** The mark's shape; a square when left out. */
  shape?: 'square' | 'circle' | 'triangle' | 'diamond';
}

export interface UnitGridUnit {
  kind: string;
  name: string;
  meta?: string;
  note?: string;
  /** Names it for links and for `related`; unique in the figure, and safe in an address: "fc9abe1d". */
  id?: string;
  /** Ids of the filter options it belongs to: ["windows", "flag"]. */
  tags?: string[];
  /** Where it comes from, shown quietly under the note. */
  source?: string;
  /** Ids of items it should be read with. */
  related?: string[];
}

export interface UnitFilter {
  label: string;
  options: { id: string; label: string }[];
}

export interface UnitGridGroup {
  name: string;
  detail?: string;
  units: UnitGridUnit[];
}

export interface UnitGridProps {
  title: string;
  kinds: UnitKind[];
  groups: UnitGridGroup[];
  /** The unit selected at first (default group 0, unit 0). */
  initial?: { group: number; unit: number };
  /** `grid`: rows of squares over one item's details. `map`: groups at the left, the chosen group's items listed at the right. */
  layout?: 'grid' | 'map';
  /** Groups of tags to filter by; one option per group can be on. */
  filters?: UnitFilter[];
  /** A search box over names, ids, notes and sources. */
  search?: boolean;
  /** A switch that lists every matching item under the grid. */
  list?: boolean;
  /** A quiet line under the figure: what the record is and where it is from. */
  footer?: string;
  /** Offers the record as a JSON file; a string names the file. */
  download?: boolean | string;
  /** The words on its controls, for a page in another language. */
  labels?: Partial<typeof LABELS>;
}

const LABELS = { all: 'All', search: 'Search', clear: 'Clear', none: 'Nothing matches.', of: 'of', list: 'List', related: 'Related', source: 'Source', link: 'Link', copied: 'Copied', previous: 'Previous', next: 'Next', expand: 'Expand', close: 'Close', download: 'Download data (JSON)' };

interface Place {
  g: number;
  u: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function UnitGrid({ title, kinds, groups, initial, layout = 'grid', filters, search, list, footer, download, labels }: UnitGridProps) {
  const map = layout === 'map';
  const words = { ...LABELS, ...labels };
  const kindById = useMemo(() => new Map(kinds.map((k) => [k.id, k])), [kinds]);
  const flat = useMemo<Place[]>(() => groups.flatMap((group, g) => group.units.map((_, u) => ({ g, u }))), [groups]);

  // Every group has at least one unit in practice; an empty one simply cannot be chosen.
  const start = useMemo<Place>(() => {
    const last = groups.length - 1;
    const g = clamp(initial?.group ?? 0, 0, Math.max(0, last));
    const units = groups[g]?.units.length ?? 0;
    const u = clamp(initial?.unit ?? 0, 0, Math.max(0, units - 1));
    return { g, u };
  }, [initial, groups]);

  const [sel, setSel] = useState<Place>(start);
  const [dim, setDim] = useState<string | null>(null);
  const refs = useRef(new Map<string, HTMLButtonElement | null>());
  const key = (g: number, u: number) => `${g}-${u}`;

  const current = groups[sel.g]?.units[sel.u] ? sel : start;
  const unit = groups[current.g]?.units[current.u];
  const kind = unit ? (kindById.get(unit.kind) ?? { id: unit.kind, label: unit.kind, tone: 'muted' as Tone }) : undefined;

  const totals = useMemo(() => {
    const counts = new Map<string, number>();
    for (const group of groups) for (const u of group.units) counts.set(u.kind, (counts.get(u.kind) ?? 0) + 1);
    return counts;
  }, [groups]);

  const pick = (g: number, u: number) => {
    setSel((prev) => (prev.g === g && prev.u === u ? prev : { g, u }));
  };

  // A click pins the choice: the pointer can then cross other squares on its way to the details.
  const [pin, setPin] = useState<Place | null>(null);
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const [query, setQuery] = useState('');
  const [listed, setListed] = useState(false);
  const [copied, setCopied] = useState(false);
  const byId = useMemo(() => new Map(flat.filter((p) => groups[p.g].units[p.u].id).map((p) => [groups[p.g].units[p.u].id!, p])), [flat, groups]);
  const [topic, setTopic] = useState<number | null>(null);
  const [full, setFull] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const filtering = !!query.trim() || Object.values(chosen).some(Boolean) || dim !== null || topic !== null;
  const matches = (item: UnitGridUnit) => {
    if (dim !== null && item.kind !== dim) return false;
    for (const option of Object.values(chosen)) if (option && !item.tags?.includes(option)) return false;
    const q = query.trim().toLowerCase();
    return !q || [item.name, item.id, item.meta, item.note, item.source].some((text) => text?.toLowerCase().includes(q));
  };
  const hit = (g: number, item: UnitGridUnit) => (topic === null || topic === g) && matches(item);
  const shown = useMemo(() => flat.filter((p) => hit(p.g, groups[p.g].units[p.u])), [flat, groups, chosen, query, dim, topic]);
  // The list follows the open item, without moving the page.
  useEffect(() => {
    const box = panel.current;
    const open = box?.querySelector<HTMLElement>('li[data-open]');
    if (!box || !open) return;
    const head = (open.closest('section')?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0;
    const a = open.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.top < b.top + head || a.bottom > b.bottom) box.scrollTop += a.top - b.top - head;
  }, [sel, shown, full]);
  // Filling the window: Escape closes, and the page behind does not scroll.
  useEffect(() => {
    if (!full) return;
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', onKey);
    return () => {
      root.style.overflow = was;
      window.removeEventListener('keydown', onKey);
    };
  }, [full]);
  const save = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify({ kinds, groups }, null, 2)], { type: 'application/json' }));
    link.download = typeof download === 'string' ? download : 'data.json';
    link.click();
    URL.revokeObjectURL(link.href);
  };
  // When what is chosen no longer matches, the first match takes its place.
  useEffect(() => {
    if (!filtering || !shown.length) return;
    if (pin && !shown.some((p) => p.g === pin.g && p.u === pin.u)) setPin(null);
    if (!shown.some((p) => p.g === sel.g && p.u === sel.u)) pick(shown[0].g, shown[0].u);
  }, [shown, filtering]);
  // The page address can name an item: the figure opens on it.
  useEffect(() => {
    const open = () => {
      const place = byId.get(decodeURIComponent(location.hash.slice(1)));
      if (!place) return;
      pick(place.g, place.u);
      setPin(place);
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [byId]);
  const reset = () => {
    setChosen({});
    setQuery('');
    setDim(null);
    setTopic(null);
  };
  const go = (id: string) => {
    const place = byId.get(id);
    if (!place) return;
    reset();
    pick(place.g, place.u);
    setPin(place);
    refs.current.get(key(place.g, place.u))?.focus();
  };
  // One item on, among those that match.
  const step = (by: number) => {
    const at = shown.findIndex((p) => p.g === current.g && p.u === current.u);
    const next = shown[(at + by + shown.length) % shown.length];
    if (next) pick(next.g, next.u);
  };
  const position = shown.findIndex((p) => p.g === current.g && p.u === current.u) + 1;
  const copy = (id: string) => {
    const address = `${location.href.split('#')[0]}#${encodeURIComponent(id)}`;
    history.replaceState(null, '', address);
    navigator.clipboard?.writeText(address).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  };

  // Move by one square: left and right along the reading order, up and down to the nearest
  // square in that direction on screen (so a wrapped grid moves by rows, not by index).
  const move = (event: React.KeyboardEvent<HTMLButtonElement>, g: number, u: number) => {
    const { key: pressed } = event;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(pressed)) return;
    event.preventDefault();
    const at = flat.findIndex((p) => p.g === g && p.u === u);
    if (at < 0) return;
    let next: Place | undefined;
    if (pressed === 'Home') next = flat[0];
    else if (pressed === 'End') next = flat[flat.length - 1];
    else if (pressed === 'ArrowLeft') next = flat[Math.max(0, at - 1)];
    else if (pressed === 'ArrowRight') next = flat[Math.min(flat.length - 1, at + 1)];
    else {
      const from = event.currentTarget.getBoundingClientRect();
      let best: { p: Place; dy: number; dx: number } | undefined;
      for (const p of flat) {
        const el = refs.current.get(key(p.g, p.u));
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const dy = pressed === 'ArrowUp' ? from.top - r.bottom : r.top - from.bottom;
        if (dy < -1) continue;
        const dx = Math.abs(r.left + r.width / 2 - (from.left + from.width / 2));
        if (!best || dy < best.dy - 2 || (Math.abs(dy - best.dy) <= 2 && dx < best.dx)) best = { p, dy: Math.max(0, dy), dx };
      }
      next = best?.p;
    }
    if (!next || (next.g === g && next.u === u)) return;
    pick(next.g, next.u);
    refs.current.get(key(next.g, next.u))?.focus();
  };


  const more = (unit: UnitGridUnit) =>
    (unit.source || unit.related?.length || unit.id) && (
              <p className="kern-units-more">
                {unit.source && (
                  <span>
                    <span className="kern-tag">{words.source}</span> {unit.source}
                  </span>
                )}
                {!!unit.related?.length && (
                  <span>
                    <span className="kern-tag">{words.related}</span>
                    {unit.related.map((id) => {
                      const place = byId.get(id);
                      return place ? (
                        <button type="button" className="kern-units-chip" key={id} onClick={() => go(id)}>
                          <i className="kern-units-swatch" data-tone={kindById.get(groups[place.g].units[place.u].kind)?.tone ?? 'muted'} data-shape={kindById.get(groups[place.g].units[place.u].kind)?.shape} aria-hidden="true" />
                          {groups[place.g].units[place.u].name}
                        </button>
                      ) : null;
                    })}
                  </span>
                )}
                {unit.id && (
                  <button type="button" className="kern-units-tool" onClick={() => copy(unit.id!)}>
                    <Link2 aria-hidden="true" />
                    {copied ? words.copied : words.link}
                  </button>
                )}
              </p>
            );

  return (
    <div className="kern-units" data-units data-layout={layout} data-full={full || undefined}>
      <div className="kern-units-head">
        <p className="kern-tag kern-units-title">{title}</p>
        <ul className="kern-units-legend" aria-label="Kinds">
          {kinds.map((k) => (
            <li key={k.id}>
              <button
                type="button"
                className="kern-units-legend-key"
                aria-pressed={dim === k.id}
                disabled={!totals.get(k.id)}
                onClick={() => {
                  const on = dim !== k.id;
                  setDim(on ? k.id : null);
                  // Pressing a kind also shows its first unit: the rare kinds are what a reader looks for.
                  const first = on ? flat.find((place) => groups[place.g].units[place.u].kind === k.id) : undefined;
                  if (first) pick(first.g, first.u);
                }}
              >
                <i className="kern-units-swatch" data-tone={k.tone} data-shape={k.shape} aria-hidden="true" />
                <span className="kern-tag" data-kern-fit>
                  {k.label}
                </span>
                <span className="kern-units-count">{totals.get(k.id) ?? 0}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {(filters?.length || search || list || map) && (
        <div className="kern-units-tools">
          {filters?.map((filter, f) => (
            <div className="kern-units-filter" role="group" aria-label={filter.label} key={filter.label}>
              <span className="kern-tag">{filter.label}</span>
              <button type="button" aria-pressed={!chosen[f]} onClick={() => setChosen((was) => ({ ...was, [f]: '' }))}>
                {words.all}
              </button>
              {filter.options.map((option) => (
                <button type="button" key={option.id} aria-pressed={chosen[f] === option.id} onClick={() => setChosen((was) => ({ ...was, [f]: was[f] === option.id ? '' : option.id }))}>
                  {option.label}
                </button>
              ))}
            </div>
          ))}
          <div className="kern-units-find">
            {search && (
              <label className="kern-units-search">
                <Search aria-hidden="true" />
                <input type="search" value={query} placeholder={words.search} aria-label={words.search} onChange={(event) => setQuery(event.target.value)} />
              </label>
            )}
            <span className="kern-units-shown" aria-live="polite">
              {map && position > 0 ? `${position} / ` : ''}
              {shown.length} {words.of} {flat.length}
            </span>
            {map && (
              <span className="kern-units-steps">
                <button type="button" className="kern-units-tool" onClick={() => step(-1)} aria-label={words.previous}>
                  <ChevronLeft aria-hidden="true" />
                </button>
                <button type="button" className="kern-units-tool" onClick={() => step(1)} aria-label={words.next}>
                  <ChevronRight aria-hidden="true" />
                </button>
              </span>
            )}
            {topic !== null && (
              <button type="button" className="kern-units-tool" aria-pressed="true" onClick={() => setTopic(null)}>
                <X aria-hidden="true" />
                {groups[topic]?.name}
              </button>
            )}
            {filtering && (
              <button type="button" className="kern-units-tool" onClick={reset}>
                <X aria-hidden="true" />
                {words.clear}
              </button>
            )}
            {map && (
              <button type="button" className="kern-units-tool" aria-pressed={full} onClick={() => setFull(!full)}>
                {full ? <X aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
                {full ? words.close : words.expand}
              </button>
            )}
            {list && (
              <button type="button" className="kern-units-tool" aria-pressed={listed} onClick={() => setListed(!listed)}>
                <List aria-hidden="true" />
                {words.list}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="kern-units-body">
      <div className="kern-units-groups" onMouseLeave={() => pin && !map && pick(pin.g, pin.u)}>
        {groups.map((group, g) => (
          <div className="kern-units-group" key={`${group.name}-${g}`} data-current={(map && current.g === g) || undefined}>
            <div className="kern-units-group-head">
              <p className="kern-label kern-units-group-name" data-kern-fit>
                {map ? (
                  <button type="button" aria-pressed={topic === g} onClick={() => setTopic(topic === g ? null : g)}>
                    {group.name}
                  </button>
                ) : (
                  group.name
                )}
                {map && <span className="kern-units-count">{group.units.filter((item) => !filtering || hit(g, item)).length}</span>}
              </p>
              {group.detail && (
                <p className="kern-units-group-detail" data-kern-fit>
                  {group.detail}
                </p>
              )}
              {/* How this group went: each kind it has, counted, to compare group against group. */}
              <ul className="kern-units-tally">
                {kinds.map((k) => {
                  const count = group.units.filter((item) => item.kind === k.id).length;
                  return count ? (
                    <li key={k.id}>
                      <i className="kern-units-swatch" data-tone={k.tone} aria-hidden="true" />
                      <span>
                        {count} {k.label}
                      </span>
                    </li>
                  ) : null;
                })}
              </ul>
            </div>
            <div className="kern-units-grid" role="group" aria-label={group.name}>
              {group.units.map((item, u) => {
                const k = kindById.get(item.kind) ?? { id: item.kind, label: item.kind, tone: 'muted' as Tone };
                const selected = current.g === g && current.u === u;
                return (
                  <button
                    key={`${item.name}-${u}`}
                    type="button"
                    className="kern-units-unit"
                    data-tone={k.tone}
                    data-kind={k.id}
                    data-shape={k.shape}
                    data-selected={selected || undefined}
                    data-dimmed={(filtering && !hit(g, item)) || undefined}
                    data-tip={map ? `${item.name} · ${k.label}` : undefined}
                    data-pinned={(!map && pin?.g === g && pin.u === u) || undefined}
                    aria-label={`${item.name}: ${k.label}`}
                    tabIndex={selected ? 0 : -1}
                    ref={(el) => void (el ? refs.current.set(key(g, u), el) : refs.current.delete(key(g, u)))}
                    onMouseEnter={() => !map && pick(g, u)}
                    onFocus={() => pick(g, u)}
                    onClick={() => {
                      setPin(map || (pin?.g === g && pin.u === u) ? null : { g, u });
                      pick(g, u);
                    }}
                    onKeyDown={(event) => move(event, g, u)}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>

        {map && (
          <div className="kern-units-panel" ref={panel}>
            {filtering && !shown.length && (
              <p className="kern-units-none">
                {words.none}{' '}
                <button type="button" className="kern-units-tool" onClick={reset}>
                  <X aria-hidden="true" />
                  {words.clear}
                </button>
              </p>
            )}
            {groups.map((group, g) => {
              const rows = group.units.map((item, u) => ({ item, u })).filter(({ item }) => !filtering || hit(g, item));
              if (!rows.length) return null;
              return (
                <section key={`${group.name}-${g}`}>
                  <p className="kern-label kern-units-panel-head">
                    {group.name}
                    <span className="kern-units-count">{rows.length}</span>
                  </p>
                  <ul>
                    {rows.map(({ item, u }) => {
                      const k = kindById.get(item.kind) ?? { id: item.kind, label: item.kind, tone: 'muted' as Tone };
                      const open = current.g === g && current.u === u;
                      return (
                        <li key={`${item.name}-${u}`} data-open={open || undefined} data-tone={k.tone}>
                          <button type="button" className="kern-units-row" aria-expanded={open} onClick={() => pick(g, u)}>
                            <i className="kern-units-swatch" data-tone={k.tone} data-shape={k.shape} aria-hidden="true" />
                            <span className="kern-units-row-name">{item.name}</span>
                            {item.id && <span className="kern-units-count">{item.id}</span>}
                            {open ? <Minus aria-hidden="true" /> : <Plus aria-hidden="true" />}
                          </button>
                          {open && (
                            <div className="kern-units-open">
                              <p className="kern-units-meta">
                                <span className="kern-tag kern-units-badge" data-tone={k.tone}>
                                  {k.label}
                                </span>{' '}
                                {item.meta}
                              </p>
                              {item.note && <p>{item.note}</p>}
                              {more(item)}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {!map && (
      <div className="kern-units-detail" aria-live="polite">
        {filtering && !shown.length ? (
          <p className="kern-units-none">
            {words.none}{' '}
            <button type="button" className="kern-units-tool" onClick={reset}>
              <X aria-hidden="true" />
              {words.clear}
            </button>
          </p>
        ) : unit && kind && (
          <>
            <div className="kern-units-detail-head">
              <span className="kern-tag kern-units-badge" data-tone={kind.tone}>
                {kind.label}
              </span>
              <span className="kern-units-name" data-kern-fit>
                {unit.name}
              </span>
              {unit.meta && <span className="kern-units-meta">{unit.meta}</span>}
            </div>
            <p className="kern-units-note">{unit.note}</p>
            {more(unit)}
          </>
        )}
      </div>
      )}

      {listed && (
        <ol className="kern-units-list">
          {shown.map((place) => {
            const item = groups[place.g].units[place.u];
            const k = kindById.get(item.kind) ?? { id: item.kind, label: item.kind, tone: 'muted' as Tone };
            return (
              <li key={key(place.g, place.u)} id={item.id}>
                <div className="kern-units-detail-head">
                  <span className="kern-tag kern-units-badge" data-tone={k.tone}>
                    {k.label}
                  </span>
                  <span className="kern-units-name">{item.name}</span>
                  {item.meta && <span className="kern-units-meta">{item.meta}</span>}
                </div>
                {item.note && <p>{item.note}</p>}
              </li>
            );
          })}
        </ol>
      )}

      {(footer || download) && (
        <p className="kern-units-foot">
          <span>{footer}</span>
          {download && (
            <button type="button" className="kern-units-tool" onClick={save}>
              <Download aria-hidden="true" />
              {words.download}
            </button>
          )}
        </p>
      )}
    </div>
  );
}

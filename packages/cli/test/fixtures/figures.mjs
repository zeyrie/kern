// One of each played kit figure, for tests that need them all: writeFigures(dir) adds a Trace, a
// Scene, a Sequence, Gates and a Cycle to a project made by `kern init` (src/content.mdx appended,
// src/figures.ts written), each hydrated as the catalog says and in a wide Figure. Built from the
// catalog's examples, with generic words only. The starter text stays, so check it with --draft.
import fs from 'node:fs';
import path from 'node:path';

const FIGURES_TS = `import type { TraceProps } from '@kern/kit/trace/Trace.tsx';
import type { SceneProps } from '@kern/kit/scene/Scene.tsx';
import type { SequenceProps } from '@kern/kit/sequence/Sequence.tsx';
import type { GatesProps } from '@kern/kit/gates/Gates.tsx';
import type { CycleProps } from '@kern/kit/cycle/Cycle.tsx';

export const trace: TraceProps = {
  title: 'Fig. 1 — A small task, step by step',
  main: {
    title: 'Transcript',
    steps: [
      { label: 'You', lines: ['Add a total to the report.'] },
      { label: 'Agent', think: true, lines: ['I will read the report first, then add the line.'] },
      { label: 'Run', kind: 'run', args: 'report', lines: [{ text: 'open("report.txt")', to: 'report' }, 'append("total: 12")'], result: 'one line added', tone: 'positive' },
    ],
  },
  side: {
    title: 'Files',
    empty: 'nothing opened yet',
    items: [
      { id: 'notes', name: 'notes.txt', present: true },
      { id: 'report', name: 'report.txt', detail: 'twelve lines' },
    ],
  },
};

export const scene: SceneProps = {
  title: 'Fig. 2 — A request and its answer',
  panels: [{ id: 'a', title: 'Browser' }, { id: 'b', title: 'Server' }, { id: 'c', title: 'Store' }],
  steps: [
    { label: 'Ask', caption: 'The browser asks.', panels: { a: { status: 'Sending', tone: 'accent', lines: ['GET /page'] }, b: { status: 'Idle' } }, links: [{ label: '4 ms', active: true, packet: 'GET' }, {}] },
    { label: 'Look', caption: 'The server looks in the store.', panels: { a: { status: 'Waiting' }, b: { status: 'Looking', tone: 'accent' }, c: { status: 'Found', tone: 'positive' } }, links: [{}, { active: true, packet: 'key' }] },
    { label: 'Answer', caption: 'The server answers.', panels: { a: { status: 'Done', tone: 'positive' }, b: { status: '200 OK', tone: 'positive' }, c: { status: 'Idle' } }, links: [{ active: true, packet: '200', reverse: true }, {}] },
  ],
};

export const sequence: SequenceProps = {
  title: 'Fig. 3 — A second visit, without and with a check',
  file: 'two-visits.txt',
  keywords: ['GET'],
  actors: [{ id: 'edge', label: 'edge' }, { id: 'origin', label: 'origin' }],
  variants: [
    {
      label: 'No check', status: 'Sent twice', tone: 'negative',
      source: ['# a minute later', { text: 'Edge → Origin: GET /app.css', sends: 0 }, { text: 'Origin → Edge: 200, 48 KB', sends: 1, mark: '200, 48 KB' }],
      messages: [{ from: 'edge', to: 'origin', label: 'GET' }, { from: 'origin', to: 'edge', label: '200 · 48 KB', tone: 'negative' }],
      findings: [{ message: 1, note: 'the same file, sent again' }],
      checks: [{ text: 'copy reused?', detail: '/app.css', verdict: 'No', tone: 'negative' }],
      summary: '48 KB for a file that did not change',
    },
    {
      label: 'With a check', status: 'Reused', tone: 'positive',
      source: ['# a minute later', { text: 'Edge → Origin: GET, tag 7', sends: 0, mark: 'tag 7' }, { text: 'Origin → Edge: 304', sends: 1 }],
      messages: [{ from: 'edge', to: 'origin', label: 'GET · tag' }, { from: 'origin', to: 'edge', label: '304', tone: 'positive' }],
      checks: [{ text: 'copy reused?', detail: '/app.css', verdict: 'Yes', tone: 'positive' }],
      summary: 'A few bytes instead of 48 KB',
    },
  ],
};

export const gates: GatesProps = {
  title: 'Fig. 4 — Who builds it',
  groups: [
    { title: 'Risks', rule: 'Any one sends it to the senior.', kind: 'risk', gates: [{ id: 'security', label: 'security', limit: 0.3 }, { id: 'size', label: 'size', limit: 0.6 }] },
    { title: 'Fit', kind: 'fit', gates: [{ id: 'exact', label: 'exact', limit: 0.8 }] },
  ],
  cases: [
    { label: 'Case A', brief: 'A small, exact change.', scores: { security: 0.02, size: 0.2, exact: 0.94 }, verdict: 'Junior', tone: 'positive', why: 'No risk, and the brief is exact.' },
    { label: 'Case B', brief: 'A change to the sign-in.', scores: { security: 0.71, size: 0.4, exact: 0.6 }, verdict: 'Senior', tone: 'caution', why: 'It touches security.' },
  ],
};

export const cycle: CycleProps = {
  title: 'Fig. 5 — The release loop',
  stations: [{ id: 'build', label: 'Build' }, { id: 'ship', label: 'Ship' }, { id: 'learn', label: 'Learn' }],
  steps: [
    { at: 'build', label: 'Build', caption: 'The team builds the change.', status: 'Building', tone: 'accent' },
    { at: 'ship', label: 'Ship', caption: 'It ships behind a flag.', status: 'Live', tone: 'positive' },
    { at: 'learn', label: 'Learn', caption: 'Usage decides the next change.', lines: ['3 of 5 used it'] },
  ],
};
`;

const CONTENT_MDX = `
import Figure from '@kern/kit/Figure.astro';
import Trace from '@kern/kit/trace/Trace.tsx';
import Scene from '@kern/kit/scene/Scene.tsx';
import Sequence from '@kern/kit/sequence/Sequence.tsx';
import Gates from '@kern/kit/gates/Gates.tsx';
import Cycle from '@kern/kit/cycle/Cycle.tsx';
import { trace, scene, sequence, gates, cycle } from './figures.ts';

<Figure wide caption="A trace of a small task.">
  <Trace client:visible={{ rootMargin: '800px' }} {...trace} />
</Figure>

<Figure wide caption="A request passed along three parts.">
  <Scene client:visible {...scene} />
</Figure>

<Figure wide caption="Two versions of a second visit.">
  <Sequence client:visible {...sequence} />
</Figure>

<Figure wide caption="Two cases and the rule that decides them.">
  <Gates client:visible {...gates} />
</Figure>

<Figure wide caption="A loop that comes back to where it started.">
  <Cycle client:visible {...cycle} />
</Figure>
`;

/** Add one of each played figure to the project in `dir` (made by `kern init`). */
export function writeFigures(dir) {
  fs.writeFileSync(path.join(dir, 'src', 'figures.ts'), FIGURES_TS);
  fs.appendFileSync(path.join(dir, 'src', 'content.mdx'), CONTENT_MDX);
}

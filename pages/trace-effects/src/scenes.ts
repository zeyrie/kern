import type { TraceProps } from '@kern/kit/trace/Trace.tsx';
import type { SceneProps, Line } from '@kern/kit/scene/Scene.tsx';
import type { LanesProps } from '@kern/kit/lanes/Lanes.astro';
import type { SequenceProps } from '@kern/kit/sequence/Sequence.tsx';
import type { UnitGridProps } from '@kern/kit/units/UnitGrid.tsx';

// The examples are illustrations of what Trace can show, not measurements: an agent that
// writes code against its tools instead of calling them one at a time.

// A panel that fills as things are discovered: a line `adds` items, the meter scans meanwhile.
export const discover: TraceProps = {
  title: 'Fig. 1 — Tools are found when they are needed',
  main: {
    title: 'Session',
    steps: [
      { label: 'You', lines: ['Tell the team the release is out.'] },
      {
        label: 'Run',
        kind: 'run',
        lines: [
          { text: 'const found = await search("post a message")', adds: ['post', 'channels'] },
          'return found.map((tool) => tool.path)',
        ],
        result: '["slack.post_message", "slack.list_channels"]',
      },
      {
        label: 'Run',
        kind: 'run',
        lines: [
          { text: 'const all = await tools.slack.list_channels()', to: 'channels' },
          'const team = all.find((c) => c.name === "releases")',
          { text: 'await tools.slack.post_message({ channel: team.id })', to: 'post' },
        ],
        result: '{ ok: true }',
        tone: 'positive',
      },
      { label: 'Agent', think: true, lines: ['Posted to #releases.'] },
    ],
  },
  side: {
    title: 'Tools in context',
    empty: 'nothing else loaded',
    meter: { label: 'Slack MCP', total: 30, unit: 'loaded' },
    items: [
      { id: 'search', name: 'search', tag: 'built in', present: true },
      { id: 'execute', name: 'execute', tag: 'built in', present: true },
      { id: 'post', name: 'slack.post_message', detail: '(channel, text) => { ok }' },
      { id: 'channels', name: 'slack.list_channels', detail: '() => Channel[]' },
    ],
  },
};

// Two ways of doing the same job on one clock, each with its bar, counter and time.
const ask = { label: 'You', text: 'Reply to the open crash reports.' };
export const race: TraceProps = {
  title: 'Fig. 2 — The same job, a call at a time and as one script',
  prompt: ask,
  count: 'model turns',
  main: {
    title: 'Direct tool calls',
    steps: [
      { label: 'list_issues', kind: 'run', think: true, args: '{ state: "open" }', lines: [{ text: '47 issues', call: true, dim: true }] },
      { label: 'add_comment', kind: 'run', think: true, args: '{ issue: 4127 }', lines: [{ text: 'commented', call: true, dim: true }] },
      { label: 'add_comment', kind: 'run', think: true, args: '{ issue: 4131 }', lines: [{ text: 'commented', call: true, dim: true }] },
      { label: 'add_comment', kind: 'run', think: true, args: '{ issue: 4138 }', lines: [{ text: 'commented', call: true, dim: true }] },
      { label: 'Agent', think: true, lines: ['Replied to 3 crash reports.'] },
    ],
  },
  versus: {
    title: 'Code mode',
    steps: [
      {
        label: 'Execute',
        kind: 'run',
        think: true,
        badge: '4 lines',
        lines: [
          { text: 'const issues = await github.list_issues()', call: true },
          'const crashes = issues.filter(isCrash)',
          { text: 'for (const issue of crashes)', repeat: 3 },
          '  await github.add_comment(issue)',
        ],
        result: '"Replied to 3 issues"',
      },
      { label: 'Agent', think: true, lines: ['Replied to 3 crash reports.'] },
    ],
  },
};

// Values that stay behind: a note under the panel, a marked word, a loop, a tag on the result.
export const repl: TraceProps = {
  title: 'Fig. 3 — What a script leaves behind, the next one uses',
  main: {
    title: 'Session',
    steps: [
      { label: 'You', lines: ['Find the open crash reports.'] },
      {
        label: 'Execute',
        kind: 'run',
        args: '{ code }',
        badge: '4 lines',
        lines: [
          { text: 'const issues = await tools.github.list_issues()', to: 'issues' },
          { text: 'const crashes = issues.filter(isCrash)', to: 'crashes' },
          'return `${crashes.length} crash reports`',
        ],
        result: '"12 crash reports"',
        resultTag: 'in context',
      },
      { label: 'Agent', think: true, lines: ['Found 12 open crash reports.'] },
      { label: 'You', lines: ['Ask each one which version they are on.'] },
      {
        label: 'Execute',
        kind: 'run',
        args: '{ code }',
        badge: '2 lines',
        lines: [
          { text: 'for (const issue of crashes)', to: 'crashes', mark: 'crashes', repeat: 12 },
          '  await tools.github.add_issue_comment(issue)',
        ],
      },
    ],
  },
  side: {
    title: 'REPL',
    empty: 'nothing defined',
    note: 'kept between scripts · never in context',
    items: [
      { id: 'issues', name: 'issues', tag: 'Array(47)', detail: '[{ number: 4142, title: "Add a --json…' },
      { id: 'crashes', name: 'crashes', tag: 'Array(12)', detail: '[{ number: 4127, title: "Crash on sta…' },
    ],
  },
};

// A Scene panel that holds code: the line at work, the line it stopped on, a panel that steps
// back, and a meter that says what it holds.
const code = ['const issues = await github.list_issues()', 'const crashes = issues.filter(isCrash)', 'for (const issue of crashes)', '  await github.add_comment(issue)', 'return `Replied to ${crashes.length}`'];
const script = (mark?: { line: number; held?: boolean }): Line[] => code.map((text, i) => ({ text, code: true, focus: mark?.line === i + 1 && !mark.held, held: mark?.line === i + 1 && mark.held }));
const disk = (filled: number, note: string) => ({ label: 'Disk', filled, total: 12, note });

export const suspend: SceneProps = {
  title: 'Fig. 4 — A script outlives the server that runs it',
  initialStep: 2,
  panels: [
    { id: 'script', title: 'Script', wide: true },
    { id: 'server', title: 'Server' },
  ],
  steps: [
    {
      label: 'Run',
      caption: 'The script is in its loop, calling the server once per issue.',
      panels: { script: { status: 'Running', tone: 'accent', lines: script({ line: 4 }) }, server: { status: 'Running', tone: 'positive', lines: ['v1.4.2'], meter: disk(0, 'empty') } },
      links: [{ active: true, packet: 'call' }],
    },
    {
      label: 'Suspend',
      caption: 'An update arrives. The server stops taking calls and the script is held on its line.',
      panels: { script: { status: 'Suspended', tone: 'caution', lines: script({ line: 4, held: true }) }, server: { status: 'Restarting', tone: 'caution', lines: ['v1.4.2'], meter: disk(0, 'empty') } },
      links: [{}],
    },
    {
      label: 'Save',
      caption: 'The script’s state is written to disk.',
      panels: { script: { status: 'Suspended', tone: 'caution', dim: true, lines: script({ line: 4, held: true }) }, server: { status: 'Restarting', tone: 'caution', lines: ['v1.4.2'], meter: disk(12, 'script.snapshot') } },
      links: [{ active: true, packet: 'state' }],
    },
    {
      label: 'Restart',
      caption: 'The old server stops and the new one starts. Nothing is running.',
      panels: { script: { status: 'Suspended', tone: 'caution', dim: true, lines: script({ line: 4, held: true }) }, server: { status: 'Starting', dim: true, lines: ['v1.4.3'], meter: disk(12, 'script.snapshot') } },
      links: [{}],
    },
    {
      label: 'Resume',
      caption: 'The new server reads the snapshot back and the script goes on from the line it was held on.',
      panels: { script: { status: 'Running', tone: 'accent', lines: script({ line: 4 }) }, server: { status: 'Running', tone: 'positive', lines: ['v1.4.3'], meter: disk(0, 'restored') } },
      links: [{ active: true, packet: 'state', reverse: true }],
    },
    {
      label: 'Done',
      caption: 'The script finishes as if nothing had happened.',
      panels: { script: { status: 'Done', tone: 'positive', lines: script() }, server: { status: 'Running', tone: 'positive', lines: ['v1.4.3'], meter: disk(0, 'restored') } },
      links: [{}],
    },
  ],
};

// Made-up times, to show Lanes drawing in.
export const lanes: LanesProps = {
  axis: { to: 30, step: 10 },
  key: [{ label: 'plans', tone: 'accent' }, { label: 'builds', tone: 'positive' }, { label: 'waits', wait: true }],
  lanes: [
    { name: 'Lead', spans: [{ from: 0, to: 6, label: 'plan', tone: 'accent' }, { from: 6, to: 24, wait: true }, { from: 24, to: 30, label: 'check', tone: 'accent' }] },
    { name: 'Builder A', spans: [{ from: 6, to: 20, label: 'build', tone: 'positive' }] },
    { name: 'Builder B', spans: [{ from: 6, to: 24, label: 'build', tone: 'positive' }] },
  ],
};

// A source drawn as it is written, in two variants: a stylesheet fetched twice through a cache,
// without and with a validator. An illustration of how HTTP revalidation works, not a capture.
const visits = (validator: boolean) => [
  '# first visit',
  { text: 'Browser → Edge: GET /app.css', sends: 0 },
  { text: 'Edge → Origin: GET /app.css', sends: 1 },
  { text: 'Origin → Edge: 200, 48 KB', sends: 2, ...(!validator && { mark: '200, 48 KB' }) },
  '  Cache-Control: max-age=60',
  ...(validator ? [{ text: '  ETag: "9f3"', mark: 'ETag: "9f3"' }] : []),
  '',
  '# a minute later: the copy is stale',
  { text: 'Browser → Edge: GET /app.css', sends: 3 },
  { text: 'Edge → Origin: GET /app.css', sends: 4 },
  ...(validator ? [{ text: '  If-None-Match: "9f3"', mark: 'If-None-Match: "9f3"' }] : []),
  validator ? { text: 'Origin → Edge: 304, no body', sends: 5, mark: '304, no body' } : { text: 'Origin → Edge: 200, 48 KB', sends: 5, mark: '200, 48 KB' },
];
const hop = (from: string, to: string, label: string, tone?: 'positive' | 'negative') => ({ from, to, label, ...(tone && { tone }) });

export const revalidate: SequenceProps = {
  title: 'Fig. 7 — The same two visits, without and with a validator',
  file: 'two-visits.http',
  keywords: ['GET'],
  labels: { diagram: 'Who sends what', checks: 'What the second visit cost' },
  actors: [
    { id: 'browser', label: 'browser' },
    { id: 'edge', label: 'edge' },
    { id: 'origin', label: 'origin' },
  ],
  variants: [
    {
      label: 'No validator',
      status: 'Sent twice',
      tone: 'negative',
      source: visits(false),
      messages: [hop('browser', 'edge', 'GET'), hop('edge', 'origin', 'GET'), hop('origin', 'edge', '200 · 48 KB', 'negative'), hop('browser', 'edge', 'GET'), hop('edge', 'origin', 'GET'), hop('origin', 'edge', '200 · 48 KB', 'negative')],
      findings: [
        { message: 2, note: 'no ETag to compare later' },
        { message: 5, note: 'the same 48 KB, sent again' },
      ],
      checks: [
        { text: 'stale copy reused?', detail: '/app.css', verdict: 'No', tone: 'negative' },
        { text: 'sent on the second visit', detail: 'to edge', verdict: '48 KB', tone: 'negative' },
      ],
      summary: '96 KB for a file that did not change',
    },
    {
      label: 'With an ETag',
      status: 'Sent once',
      tone: 'positive',
      source: visits(true),
      messages: [hop('browser', 'edge', 'GET'), hop('edge', 'origin', 'GET'), hop('origin', 'edge', '200 · ETag', 'positive'), hop('browser', 'edge', 'GET'), hop('edge', 'origin', 'GET + ETag'), hop('origin', 'edge', '304', 'positive')],
      checks: [
        { text: 'stale copy reused?', detail: '/app.css', verdict: 'Yes', tone: 'positive' },
        { text: 'sent on the second visit', detail: 'to edge', verdict: 'no body', tone: 'positive' },
      ],
      summary: '48 KB once; the second visit is headers only',
    },
  ],
};

// One record, two layouts: the kit's own blocks, to search, filter and look up.
const block = (id: string, name: string, kind: string, tags: string[], note: string, related: string[] = []) => ({ id, name, kind, tags, note, related, meta: tags.includes('js') ? 'React island' : 'No JavaScript', source: `packages/kit/src/${id}` });
export const blocks: Omit<UnitGridProps, 'layout' | 'title'> = {
  kinds: [
    { id: 'played', label: 'played', tone: 'accent', shape: 'square' },
    { id: 'pointed', label: 'answers the pointer', tone: 'info', shape: 'circle' },
    { id: 'drawn', label: 'draws in', tone: 'positive', shape: 'triangle' },
    { id: 'still', label: 'still', tone: 'muted', shape: 'diamond' },
  ],
  filters: [
    { label: 'Runs', options: [{ id: 'js', label: 'With JavaScript' }, { id: 'css', label: 'Without' }] },
    { label: 'Since', options: [{ id: 'new', label: 'Today' }, { id: 'old', label: 'Before' }] },
  ],
  search: true,
  list: true,
  groups: [
    {
      name: 'Figures',
      units: [
        block('trace', 'Trace', 'played', ['js', 'old'], 'A process played back as a transcript, with the things it touches beside it.', ['scene', 'sequence']),
        block('scene', 'Scene', 'played', ['js', 'old'], 'Messages passing between two to four parts, step by step.', ['trace', 'sequence']),
        block('sequence', 'Sequence', 'played', ['js', 'new'], 'A source typed beside its sequence diagram, with checks and findings.', ['scene']),
        block('gates', 'Gates', 'played', ['js', 'old'], 'A decision made by scores against limits, case by case.'),
        block('cycle', 'Cycle', 'played', ['js', 'old'], 'A process that comes back to where it started.'),
        block('units', 'UnitGrid', 'pointed', ['js', 'old'], 'Every item of a record as one mark, as a grid or as a map.', ['lanes']),
        block('lanes', 'Lanes', 'drawn', ['css', 'old'], 'Several actors on one time axis.', ['units']),
        block('rankbars', 'RankBars', 'drawn', ['css', 'old'], 'A ranked comparison as horizontal bars.', ['stats']),
        block('stats', 'Stats', 'drawn', ['css', 'old'], 'Two to four headline numbers.', ['rankbars']),
      ],
    },
    {
      name: 'In the text',
      units: [
        block('preview', 'Preview', 'pointed', ['css', 'new'], 'A link that shows where it leads in a card.', ['links']),
        block('links', 'Links', 'pointed', ['css', 'new'], 'A list of places to go; the row pointed at comes forward.', ['preview']),
        block('codeblock', 'CodeBlock', 'drawn', ['css', 'old'], 'Framed code with marked lines and a margin note.'),
        block('sidenote', 'Sidenote', 'still', ['css', 'old'], 'An aside in the margin.'),
        block('callout', 'Callout', 'still', ['css', 'old'], 'Something the reader must not miss.'),
        block('pullquote', 'PullQuote', 'still', ['css', 'old'], 'One sentence worth remembering.'),
      ],
    },
    {
      name: 'Structure',
      units: [
        block('steps', 'Steps', 'still', ['css', 'old'], 'A procedure as large numbered steps.'),
        block('status', 'Status', 'still', ['css', 'old'], 'What shipped, what is under way, what is planned.'),
        block('figure', 'Figure', 'still', ['css', 'old'], 'Frames a figure and gives it a caption.'),
        block('section', 'Section', 'still', ['css', 'old'], 'A numbered section.'),
      ],
    },
  ],
};

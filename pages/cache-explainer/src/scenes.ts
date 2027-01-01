import type { SceneProps } from '@kern/kit/scene/Scene.tsx';

const request = ['GET /notes/kern', { text: 'accept: text/html', dim: true }];
const key = 'key  /notes/kern';
const stored = (filled: number) => ({ label: 'stored', filled, total: 12 });

export const cacheMiss: SceneProps = {
  title: 'Fig. 1 — A cache miss, step by step',
  initialStep: 1,
  panels: [
    { id: 'browser', title: 'Browser' },
    { id: 'edge', title: 'Edge cache' },
    { id: 'origin', title: 'Origin' },
  ],
  steps: [
    {
      label: 'Request',
      caption: 'The browser asks the nearest edge server for the page.',
      panels: {
        browser: { status: 'Sending', tone: 'accent', lines: request },
        edge: { status: 'Looking up', tone: 'accent', lines: [key], meter: stored(4) },
        origin: { status: 'Idle', lines: [{ text: 'waiting', dim: true }] },
      },
      links: [{ label: '4 ms', active: true, packet: 'GET' }, {}],
    },
    {
      label: 'Edge miss',
      caption: 'The edge has no copy, so it forwards the request to the origin.',
      panels: {
        browser: { status: 'Waiting', lines: request },
        edge: { status: 'Miss', tone: 'caution', lines: [key], meter: stored(4) },
        origin: { status: 'Rendering', tone: 'accent', lines: ['GET /notes/kern', { text: 'render  …', dim: true }] },
      },
      links: [{ label: '4 ms' }, { label: 'forwarding', active: true, packet: 'GET' }],
    },
    {
      label: 'Origin renders',
      caption: 'The origin builds the page and sends it back with a time to live.',
      panels: {
        browser: { status: 'Waiting', lines: request },
        edge: { status: 'Receiving', tone: 'accent', lines: [key], meter: stored(4) },
        origin: { status: '200 OK', tone: 'positive', lines: ['render  182 ms', { text: 'cache-control: 60 s', dim: true }] },
      },
      links: [{ label: '4 ms' }, { label: '182 ms', active: true, packet: '200', reverse: true, tone: 'positive' }],
    },
    {
      label: 'Stored at edge',
      caption: 'The edge keeps a copy for 60 seconds and answers the browser.',
      panels: {
        browser: { status: 'Done', tone: 'positive', lines: ['200  /notes/kern', { text: '190 ms total', dim: true }] },
        edge: { status: 'Stored', tone: 'positive', lines: [key], meter: stored(5) },
        origin: { status: '200 OK', tone: 'positive', lines: ['render  182 ms', { text: 'cache-control: 60 s', dim: true }] },
      },
      links: [{ label: '4 ms', active: true, packet: '200', reverse: true, tone: 'positive' }, {}],
    },
  ],
};

import type { SceneProps } from '@kern/kit/scene/Scene.tsx';

// A scene is data. Each step is a complete still: say what every panel shows and what each
// link (panel i to panel i + 1) is doing. See `kern catalog Scene`.
export const flow: SceneProps = {
  title: 'Fig. 1 — Name the flow',
  initialStep: 0,
  panels: [
    { id: 'a', title: 'Sender' },
    { id: 'b', title: 'Receiver' },
  ],
  steps: [
    {
      label: 'Ask',
      caption: 'The sender asks the receiver for something.',
      panels: {
        a: { status: 'Sending', tone: 'accent', lines: ['GET /thing'] },
        b: { status: 'Idle', lines: [{ text: 'waiting', dim: true }] },
      },
      links: [{ label: '4 ms', active: true, packet: 'GET' }],
    },
    {
      label: 'Answer',
      caption: 'The receiver answers.',
      panels: {
        a: { status: 'Done', tone: 'positive', lines: ['200  /thing'] },
        b: { status: '200 OK', tone: 'positive', lines: ['sent'] },
      },
      links: [{ label: '4 ms', active: true, packet: '200', reverse: true }],
    },
  ],
};

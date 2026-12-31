// Sound for animated figures. Every sound is made in the browser from a few oscillators: there
// are no audio files. It is off until the reader turns it on in the page bar, and the choice is
// remembered. Browsers only allow sound after the reader has clicked or pressed something.

export type Cue = 'type' | 'send' | 'land' | 'done' | 'pass' | 'fail' | 'start' | 'on';

const KEY = 'kern-sound';
let context: AudioContext | undefined;
let lastType = 0;

const stored = () => {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
};

export const soundOn = () => typeof window !== 'undefined' && stored();

/** Call from a click or key press: that is when a browser lets sound start. */
export function unlock() {
  if (!soundOn()) return;
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
}

export function setSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Private windows may refuse storage; the choice then lasts for this page view.
  }
  if (on) {
    unlock();
    play('on');
  }
  window.dispatchEvent(new CustomEvent('kern:sound', { detail: on }));
}

/** One note: a quick attack and a decay to silence. */
function note(at: number, hz: number, length: number, level: number, shape: OscillatorType = 'sine', to?: number) {
  const ctx = context!;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = shape;
  osc.frequency.setValueAtTime(hz, at);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

export function play(cue: Cue) {
  if (!context || context.state !== 'running' || !soundOn()) return;
  const now = context.currentTime;
  switch (cue) {
    case 'type': {
      // Keys: very short, a little different each time, and never faster than a fast typist.
      if (now - lastType < 0.05) return;
      lastType = now;
      return note(now, 1500 + Math.random() * 700, 0.022, 0.02, 'triangle');
    }
    case 'send':
      return note(now, 392, 0.09, 0.05, 'sine', 587);
    case 'land':
      return note(now, 784, 0.16, 0.06);
    case 'done':
      note(now, 659, 0.1, 0.05);
      return note(now + 0.07, 988, 0.18, 0.05);
    case 'pass':
      note(now, 523, 0.1, 0.05);
      note(now + 0.08, 659, 0.1, 0.05);
      return note(now + 0.16, 784, 0.26, 0.055);
    case 'fail':
      note(now, 233, 0.16, 0.06, 'triangle');
      return note(now + 0.13, 175, 0.3, 0.06, 'triangle');
    case 'start':
    case 'on':
      return note(now, 587, 0.14, 0.05, 'sine', 880);
  }
}

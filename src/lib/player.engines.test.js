import { describe, expect, it, vi } from 'vitest';

// Libraries that throw as soon as they are used, to prove a surprise inside an
// engine moves the chain on instead of leaving it waiting for a timeout.
vi.mock('dashjs', () => ({
  default: { supportsMediaSource: () => true, MediaPlayer: () => { throw new Error('dash exploded'); } },
}));
vi.mock('mpegts.js', () => ({
  default: {
    isSupported: () => true,
    createPlayer: () => { throw new Error('mpegts exploded'); },
    Events: { ERROR: 'error' },
    ErrorTypes: {},
    ErrorDetails: {},
  },
}));

const { startPlayback } = await import('./player.js');

function fakeMedia() {
  const media = new EventTarget();
  return Object.assign(media, {
    src: '', readyState: 0, currentTime: 0, duration: Number.NaN, buffered: { length: 0 },
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    load: vi.fn(),
    getAttribute: vi.fn(() => media.src || null),
    removeAttribute: vi.fn((name) => { if (name === 'src') media.src = ''; }),
  });
}

describe('engine failures', () => {
  it.each([
    ['DASH', 'https://a.example/live.mpd'],
    ['MPEG-TS', 'https://a.example/live/1.ts'],
  ])('%s: an exception inside the engine falls through to the native player', async (_name, url) => {
    const media = fakeMedia();
    const playback = startPlayback(media, { id: 'x', kind: 'tv', url }, { onStatus: () => {} });
    await vi.waitFor(() => expect(media.src).toBe(url), { timeout: 2000 });
    playback.destroy();
  });
});

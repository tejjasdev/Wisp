import { beforeEach, describe, expect, it, vi } from 'vitest';

// A stand-in dash.js player that records the handlers the engine registers,
// so the tests can fire the events a real stream would.
const dash = vi.hoisted(() => {
  const handlers = {};
  const instance = {
    on: (name, handler) => { handlers[name] = handler; },
    initialize: () => {},
    destroy: () => {},
    attachSource: () => {},
    updateSettings: () => {},
    getRepresentationsByType: () => [],
  };
  return { handlers, instance };
});
vi.mock('dashjs', () => ({
  default: { supportsMediaSource: () => true, MediaPlayer: () => ({ create: () => dash.instance }) },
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

const URL_MPD = 'https://a.example/live.mpd';

async function startDash() {
  for (const key of Object.keys(dash.handlers)) delete dash.handlers[key];
  vi.spyOn(dash.instance, 'destroy');
  vi.spyOn(dash.instance, 'initialize');
  const media = fakeMedia();
  const playback = startPlayback(media, { id: 'x', kind: 'tv', url: URL_MPD }, { onStatus: () => {} });
  await vi.waitFor(() => expect(dash.instance.initialize).toHaveBeenCalled(), { timeout: 2000 });
  return { media, playback };
}

describe('dash.js events', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('a media decode error (playbackError) moves on to the native player straight away', async () => {
    const { media, playback } = await startDash();
    dash.handlers.playbackError({ error: { code: 3 } });
    expect(dash.instance.destroy).toHaveBeenCalled();
    await vi.waitFor(() => expect(media.src).toBe(URL_MPD));
    playback.destroy();
  });

  it('a fatal manifest error moves on too', async () => {
    const { media, playback } = await startDash();
    dash.handlers.error({ error: 'manifestError', event: { message: 'bad' } });
    await vi.waitFor(() => expect(media.src).toBe(URL_MPD));
    playback.destroy();
  });

  it('a broken subtitle track (error "cc") does not interrupt playback', async () => {
    const { media, playback } = await startDash();
    dash.handlers.error({ error: 'cc', event: { message: 'bad cue' } });
    expect(dash.instance.destroy).not.toHaveBeenCalled();
    expect(media.src).toBe('');
    playback.destroy();
  });
});

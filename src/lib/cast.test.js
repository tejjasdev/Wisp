import { describe, expect, it, vi } from 'vitest';
import { castKind, promptCast } from './cast.js';

const reject = (name) => Object.assign(new Error(name), { name });

describe('castKind', () => {
  it('is null when the browser offers neither API', () => {
    expect(castKind({})).toBe(null);
    expect(castKind(undefined)).toBe(null);
  });

  it('prefers the Remote Playback API over AirPlay', () => {
    const both = { remote: { prompt: () => {} }, webkitShowPlaybackTargetPicker: () => {} };
    expect(castKind(both)).toBe('remote');
    expect(castKind({ webkitShowPlaybackTargetPicker: () => {} })).toBe('airplay');
  });
});

describe('promptCast', () => {
  it('opens the Remote Playback device picker', async () => {
    const media = { remote: { prompt: vi.fn().mockResolvedValue(undefined) } };
    await expect(promptCast(media)).resolves.toBe('prompted');
    expect(media.remote.prompt).toHaveBeenCalledTimes(1);
  });

  it('opens the AirPlay picker', async () => {
    const media = { webkitShowPlaybackTargetPicker: vi.fn() };
    await expect(promptCast(media)).resolves.toBe('prompted');
    expect(media.webkitShowPlaybackTargetPicker).toHaveBeenCalledTimes(1);
  });

  it('reports what happened instead of throwing for expected rejections', async () => {
    const run = (name) => promptCast({ remote: { prompt: () => Promise.reject(reject(name)) } });
    await expect(run('NotAllowedError')).resolves.toBe('dismissed');
    await expect(run('NotFoundError')).resolves.toBe('none');
    await expect(run('NotSupportedError')).resolves.toBe('unsupported');
  });

  it('is unsupported when there is no API, and rethrows unexpected errors', async () => {
    await expect(promptCast({})).resolves.toBe('unsupported');
    await expect(promptCast({ remote: { prompt: () => Promise.reject(reject('Boom')) } })).rejects.toThrow('Boom');
  });
});

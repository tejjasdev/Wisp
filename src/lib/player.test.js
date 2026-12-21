import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildHlsConfig, levelForQuality, splitHeaders } from './player.js';

describe('levelForQuality', () => {
  const levels = [
    { height: 0, bitrate: 64_000 }, // audio-only rendition
    { height: 360, bitrate: 800_000 },
    { height: 1080, bitrate: 5_000_000 },
    { height: 720, bitrate: 2_500_000 },
  ];

  it('returns -1 (automatic) for auto or single-level streams', () => {
    expect(levelForQuality(levels, 'auto')).toBe(-1);
    expect(levelForQuality([levels[1]], 'low')).toBe(-1);
  });

  it('locks to the lowest/highest video level, skipping audio-only ones', () => {
    expect(levelForQuality(levels, 'low')).toBe(1);
    expect(levelForQuality(levels, 'high')).toBe(2);
  });
});

describe('splitHeaders', () => {
  it('separates headers browsers refuse from ones that can be sent', () => {
    const { allowed, blocked } = splitHeaders({
      'User-Agent': 'VLC',
      Referer: 'https://a.example',
      'X-Token': 'abc',
      'Sec-Fetch-Mode': 'cors',
    });
    expect(allowed).toEqual({ 'X-Token': 'abc' });
    expect(blocked).toEqual(['User-Agent', 'Referer', 'Sec-Fetch-Mode']);
  });
});

describe('buildHlsConfig', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses conservative buffers and the worker', () => {
    const config = buildHlsConfig({ headers: {} }, 'auto');
    expect(config.enableWorker).toBe(true);
    // The ESM build needs an explicit worker, or transmuxing runs on the main thread.
    expect(config.workerPath).toMatch(/hls\.worker\.js/);
    expect(config.maxBufferLength).toBeLessThan(30);
    expect(config.backBufferLength).toBeLessThan(Infinity);
    expect(config.abrBandWidthUpFactor).toBeLessThan(config.abrBandWidthFactor);
    expect('startLevel' in config).toBe(false);
    expect('xhrSetup' in config).toBe(false);
  });

  it('seeds the bandwidth estimate from the Network Information API', () => {
    vi.stubGlobal('navigator', { connection: { downlink: 2, effectiveType: '4g', saveData: false } });
    expect(buildHlsConfig({}, 'auto').abrEwmaDefaultEstimate).toBe(1_400_000);
  });

  it('starts at the lowest level on slow links, data saver or a "low" lock', () => {
    vi.stubGlobal('navigator', { connection: { downlink: 0.2, effectiveType: '2g' } });
    expect(buildHlsConfig({}, 'auto').startLevel).toBe(0);
    vi.stubGlobal('navigator', { connection: { downlink: 10, effectiveType: '4g', saveData: true } });
    expect(buildHlsConfig({}, 'auto').startLevel).toBe(0);
    vi.unstubAllGlobals();
    expect(buildHlsConfig({}, 'low').startLevel).toBe(0);
  });

  it('asks a silent manifest only once, so a dead server fails fast', () => {
    expect(buildHlsConfig({}, 'auto').manifestLoadPolicy.default.timeoutRetry.maxNumRetry).toBe(0);
  });

  it('only installs xhrSetup when there are headers a browser can send', () => {
    expect('xhrSetup' in buildHlsConfig({ headers: { 'User-Agent': 'x' } }, 'auto')).toBe(false);
    const config = buildHlsConfig({ headers: { 'X-Token': 'abc' } }, 'auto');
    const xhr = { setRequestHeader: vi.fn() };
    config.xhrSetup(xhr);
    expect(xhr.setRequestHeader).toHaveBeenCalledWith('X-Token', 'abc');
  });
});

import { buildAttempts, engineOrder } from './player.js';

describe('engineOrder / buildAttempts', () => {
  it('tries the preferred engine first but always keeps the other', () => {
    expect(engineOrder({ url: 'https://a.example/x.mp4', prefer: 'hls' })).toEqual(['hls', 'native']);
    expect(engineOrder({ url: 'https://a.example/live.m3u8', prefer: 'native' })).toEqual(['native', 'hls']);
  });

  it('guesses from the URL and item kind when there is no preference', () => {
    expect(engineOrder({ url: 'https://a.example/live.m3u8' })).toEqual(['hls', 'native']);
    expect(engineOrder({ url: 'https://a.example/clip.webm' })).toEqual(['native', 'hls']);
    expect(engineOrder({ url: 'https://a.example/stream', kind: 'tv' })).toEqual(['hls', 'native']);
    expect(engineOrder({ url: 'https://a.example/stream', kind: 'radio' })).toEqual(['native', 'hls']);
    expect(engineOrder({ url: 'https://a.example/stream', kind: 'radio', hls: true })).toEqual(['hls', 'native']);
  });

  it('lists the main source first, then up to three backups', () => {
    const attempts = buildAttempts({
      url: 'https://a.example/1.m3u8',
      alternates: ['2', '3', '4', '5'].map((n) => ({ url: `https://a.example/${n}.m3u8`, headers: {} })),
    });
    expect(attempts).toHaveLength(8);
    expect(attempts.map((a) => `${a.sourceIndex}:${a.engine}`).slice(0, 3)).toEqual(['0:hls', '0:native', '1:hls']);
  });
});

describe('engineOrder for DASH and MPEG-TS', () => {
  it('picks dash for .mpd links and mpegts for .ts links, with the native player as the fallback', () => {
    expect(engineOrder({ url: 'https://a.example/live/manifest.mpd' })).toEqual(['dash', 'native']);
    expect(engineOrder({ url: 'https://a.example/live/user/pass/123.ts', kind: 'tv' })).toEqual(['mpegts', 'native']);
  });

  it('honours a detected or hinted engine on links with no useful extension', () => {
    expect(engineOrder({ url: 'https://a.example/stream', prefer: 'dash' })).toEqual(['dash', 'native']);
    expect(engineOrder({ url: 'https://a.example/stream', prefer: 'mpegts' })).toEqual(['mpegts', 'native']);
  });

  it('leaves every existing ordering untouched', () => {
    expect(engineOrder({ url: 'https://a.example/live.m3u8' })).toEqual(['hls', 'native']);
    expect(engineOrder({ url: 'https://a.example/clip.mp4' })).toEqual(['native', 'hls']);
    expect(engineOrder({ url: 'https://a.example/x', kind: 'radio' })).toEqual(['native', 'hls']);
  });

  it('keeps one attempt per engine for each source', () => {
    const attempts = buildAttempts({ url: 'https://a.example/1.mpd', alternates: [{ url: 'https://a.example/2.ts', headers: {} }] });
    expect(attempts.map((a) => `${a.sourceIndex}:${a.engine}`)).toEqual(['0:dash', '0:native', '1:mpegts', '1:native']);
  });
});

import { lazyLoader, pickRepresentation } from './player.js';

describe('lazyLoader (how dash.js and mpegts.js are fetched)', () => {
  it('imports once and shares the result', async () => {
    const importer = vi.fn(async () => 'engine');
    const load = lazyLoader(importer);
    await expect(Promise.all([load(), load()])).resolves.toEqual(['engine', 'engine']);
    await load();
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it('tries again after a failed import, so going back online recovers', async () => {
    const importer = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('engine');
    const load = lazyLoader(importer);
    await expect(load()).rejects.toThrow('offline');
    await expect(load()).resolves.toBe('engine');
    expect(importer).toHaveBeenCalledTimes(2);
  });
});

describe('pickRepresentation (DASH quality lock)', () => {
  const reps = [
    { id: 'a', index: 0, height: 0, bandwidth: 64_000 }, // audio-only
    { id: 'v360', index: 1, height: 360, bandwidth: 800_000 },
    { id: 'v1080', index: 2, height: 1080, bandwidth: 5_000_000 },
    { id: 'v720', index: 3, height: 720, bandwidth: 2_500_000 },
  ];

  it('returns null (automatic) for auto, single-representation or empty lists', () => {
    expect(pickRepresentation(reps, 'auto')).toBe(null);
    expect(pickRepresentation([reps[1]], 'low')).toBe(null);
    expect(pickRepresentation([], 'high')).toBe(null);
    expect(pickRepresentation(undefined, 'high')).toBe(null);
  });

  it('locks to the lowest/highest video representation, skipping audio-only ones', () => {
    expect(pickRepresentation(reps, 'low').id).toBe('v360');
    expect(pickRepresentation(reps, 'high').id).toBe('v1080');
  });
});

import { dashErrorMessage, mpegtsErrorMessage } from './player.js';

describe('dashErrorMessage', () => {
  const source = { url: 'https://a.example/x.mpd', headers: {} };

  it('explains a manifest that is not DASH', () => {
    for (const event of [{ error: { code: 10 } }, { error: { code: 32 } }, { error: 'manifestError' }]) {
      expect(dashErrorMessage(event, source, false).text).toMatch(/isn't a DASH stream/);
    }
  });

  it('reports network failures with the HTTP status when there is one', () => {
    const event = { error: 'download', event: { request: { status: 404 } } };
    expect(dashErrorMessage(event, source, false).text).toMatch(/404/);
    expect(dashErrorMessage({ error: { code: 11 } }, source, false).text).toMatch(/Couldn't connect/);
  });

  it('explains undecodable media, mixed content, and anything else', () => {
    expect(dashErrorMessage({ error: { code: 35 } }, source, false).text).toMatch(/couldn't be decoded/);
    expect(dashErrorMessage({ error: 'capability' }, source, false).text).toMatch(/couldn't be decoded/);
    expect(dashErrorMessage({ error: 'download' }, source, true).text).toMatch(/http:\/\//);
    expect(dashErrorMessage({}, source, false).text).toBe('Playback failed.');
  });
});

describe('mpegtsErrorMessage', () => {
  const ctx = {
    source: { url: 'https://a.example/1.ts', headers: {} },
    mixed: false,
    ErrorTypes: { NETWORK_ERROR: 'NetworkError', MEDIA_ERROR: 'MediaError', OTHER_ERROR: 'OtherError' },
    ErrorDetails: {
      NETWORK_EXCEPTION: 'Exception', NETWORK_STATUS_CODE_INVALID: 'HttpStatusCodeInvalid', NETWORK_TIMEOUT: 'ConnectingTimeout',
      NETWORK_UNRECOVERABLE_EARLY_EOF: 'UnrecoverableEarlyEof', MEDIA_MSE_ERROR: 'MediaMSEError',
      MEDIA_FORMAT_ERROR: 'FormatError', MEDIA_FORMAT_UNSUPPORTED: 'FormatUnsupported', MEDIA_CODEC_UNSUPPORTED: 'CodecUnsupported',
    },
  };

  it('uses the HTTP status for refused or missing streams', () => {
    expect(mpegtsErrorMessage('NetworkError', 'HttpStatusCodeInvalid', { code: 403 }, ctx).text).toMatch(/refused access \(403\)/);
    expect(mpegtsErrorMessage('NetworkError', 'HttpStatusCodeInvalid', { code: 404 }, ctx).text).toMatch(/wasn't found/);
  });

  it('says the stream stopped, or that it could not connect (CORS) for other network errors', () => {
    expect(mpegtsErrorMessage('NetworkError', 'UnrecoverableEarlyEof', {}, ctx).text).toMatch(/stopped sending data/);
    expect(mpegtsErrorMessage('NetworkError', 'Exception', {}, ctx).text).toMatch(/CORS/);
  });

  it('explains non-TS data and undecodable media, and falls back to a generic line', () => {
    expect(mpegtsErrorMessage('MediaError', 'FormatUnsupported', {}, ctx).text).toMatch(/isn't an MPEG-TS stream/);
    expect(mpegtsErrorMessage('MediaError', 'MediaMSEError', {}, ctx).text).toMatch(/couldn't be decoded/);
    expect(mpegtsErrorMessage('OtherError', 'x', {}, ctx).text).toBe('Playback failed.');
  });
});

import { isFatalDashError } from './player.js';

describe('isFatalDashError', () => {
  it('does not treat a broken subtitle track as a reason to stop playing', () => {
    expect(isFatalDashError({ error: 'cc', event: { message: 'bad cue' } })).toBe(false);
  });

  it('treats every other dash.js error as fatal', () => {
    expect(isFatalDashError({ error: 'download' })).toBe(true);
    expect(isFatalDashError({ error: { code: 10 } })).toBe(true);
    expect(isFatalDashError({})).toBe(true);
  });
});

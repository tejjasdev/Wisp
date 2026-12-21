import { afterEach, describe, expect, it, vi } from 'vitest';
import { addSubtitleTrack, listTracks, selectAudio, selectText } from './tracks.js';

const textTrack = (kind, label, language, mode = 'disabled') => ({ kind, label, language, mode });

describe('listTracks', () => {
  it('lists hls.js audio tracks and marks the active one', () => {
    const hls = { audioTracks: [{ name: 'English', lang: 'en' }, { name: 'Hindi', lang: 'hi' }], audioTrack: 1 };
    const { audio } = listTracks({}, hls);
    expect(audio).toEqual([
      { id: '0', label: 'English', lang: 'en', active: false },
      { id: '1', label: 'Hindi', lang: 'hi', active: true },
    ]);
  });

  it("falls back to the media element's own audio tracks", () => {
    const media = { audioTracks: [{ label: 'Main', language: 'en', enabled: true }, { label: '', language: 'fr', enabled: false }] };
    const { audio } = listTracks(media, null);
    expect(audio.map((t) => [t.id, t.label, t.active])).toEqual([['0', 'Main', true], ['1', 'fr', false]]);
  });

  it('returns empty lists in browsers without these APIs (no throw)', () => {
    expect(listTracks({}, null)).toEqual({ audio: [], text: [] });
    expect(listTracks({ textTracks: undefined, audioTracks: undefined }, undefined)).toEqual({ audio: [], text: [] });
  });

  it('lists only subtitle/caption tracks, with ids that index the full text track list', () => {
    const media = {
      textTracks: [textTrack('metadata', 'id3', ''), textTrack('subtitles', 'English', 'en', 'showing'), textTrack('captions', 'CC', 'en')],
    };
    expect(listTracks(media, null).text).toEqual([
      { id: '1', label: 'English', lang: 'en', active: true },
      { id: '2', label: 'CC', lang: 'en', active: false },
    ]);
  });

  it('strips control characters from track names and numbers unnamed tracks', () => {
    const media = { textTracks: [textTrack('subtitles', 'Eng\u0000lish\u202E', ''), textTrack('subtitles', '', '')] };
    const { text } = listTracks(media, null);
    expect(text[0].label).toBe('Eng lish');
    expect(text[1].label).toBe('Track 2');
  });
});

describe('selectAudio', () => {
  it('sets the hls.js audio track by index', () => {
    const hls = { audioTracks: [{}, {}], audioTrack: 0 };
    selectAudio({}, hls, '1');
    expect(hls.audioTrack).toBe(1);
  });

  it('enables exactly one native audio track', () => {
    const media = { audioTracks: [{ enabled: true }, { enabled: false }] };
    selectAudio(media, null, '1');
    expect(media.audioTracks.map((t) => t.enabled)).toEqual([false, true]);
  });
});

describe('selectText', () => {
  it('shows one subtitle track, hides the others and leaves metadata tracks alone', () => {
    const media = { textTracks: [textTrack('metadata', '', '', 'hidden'), textTrack('subtitles', 'A', 'en', 'showing'), textTrack('subtitles', 'B', 'fr')] };
    selectText(media, '2');
    expect(media.textTracks.map((t) => t.mode)).toEqual(['hidden', 'disabled', 'showing']);
  });

  it("'off' disables every subtitle track", () => {
    const media = { textTracks: [textTrack('subtitles', 'A', 'en', 'showing'), textTrack('captions', 'B', 'fr', 'showing')] };
    selectText(media, 'off');
    expect(media.textTracks.map((t) => t.mode)).toEqual(['disabled', 'disabled']);
  });
});

describe('addSubtitleTrack', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('appends a <track>, shows it and hides the other subtitle tracks', () => {
    const element = { track: { mode: 'disabled' } };
    vi.stubGlobal('document', { createElement: vi.fn(() => element) });
    const media = { textTracks: [textTrack('subtitles', 'Old', 'en', 'showing')], appendChild: vi.fn() };
    const result = addSubtitleTrack(media, { url: 'blob:abc', label: 'Mine' });
    expect(result).toBe(element);
    expect(element).toMatchObject({ kind: 'subtitles', label: 'Mine', src: 'blob:abc' });
    expect(media.appendChild).toHaveBeenCalledWith(element);
    expect(media.textTracks[0].mode).toBe('disabled');
    expect(element.track.mode).toBe('showing');
  });
});

// Audio and subtitle tracks, in one shape for every playback engine.
//
// Audio comes from hls.js when it is playing the stream (it manages alternate
// audio renditions itself), otherwise from the media element, where only some
// browsers expose `audioTracks` (Chrome behind a flag, Safari). Subtitles are
// always read from the element's text tracks, because hls.js renders its
// subtitle renditions into them too. Where an API is missing the lists are
// empty and the menu stays hidden.
//
// Track names come from the stream or a file the user picked, so they are
// cleaned like any other untrusted text.

import { cleanText } from './sanitize.js';

const SUBTITLE_KINDS = new Set(['subtitles', 'captions']);

const toArray = (list) => (list && typeof list.length === 'number' ? Array.from(list) : []);

function toTrack(raw, index, active) {
  const lang = cleanText(raw.language || raw.lang || '', 16);
  const label = cleanText(raw.label || raw.name || lang) || `Track ${index + 1}`;
  return { id: String(index), label, lang, active };
}

/** Lists audio and subtitle tracks: `{ audio: Track[], text: Track[] }`, where Track is `{ id, label, lang, active }`. */
export function listTracks(media, hls) {
  const hlsAudio = toArray(hls?.audioTracks);
  const audio = hlsAudio.length
    ? hlsAudio.map((track, index) => toTrack(track, index, index === hls.audioTrack))
    : toArray(media?.audioTracks).map((track, index) => toTrack(track, index, Boolean(track.enabled)));

  // Ids index the full text-track list so selectText can find a track again.
  const text = toArray(media?.textTracks)
    .map((track, index) => ({ track, index }))
    .filter(({ track }) => SUBTITLE_KINDS.has(track.kind))
    .map(({ track, index }) => toTrack(track, index, track.mode === 'showing'));

  return { audio, text };
}

export function selectAudio(media, hls, id) {
  const index = Number(id);
  if (toArray(hls?.audioTracks).length) {
    hls.audioTrack = index;
    return;
  }
  toArray(media?.audioTracks).forEach((track, i) => (track.enabled = i === index));
}

/** Shows the subtitle track with this id, or none for `'off'`. Other kinds of text track are left alone. */
export function selectText(media, id) {
  toArray(media?.textTracks).forEach((track, index) => {
    if (!SUBTITLE_KINDS.has(track.kind)) return;
    track.mode = id !== 'off' && String(index) === String(id) ? 'showing' : 'disabled';
  });
}

/** Adds a subtitle file (already a blob: or http(s) URL of WebVTT) as a <track> and shows it. */
export function addSubtitleTrack(media, { url, label }) {
  selectText(media, 'off');
  const element = document.createElement('track');
  element.kind = 'subtitles';
  element.label = label;
  element.src = url;
  element.default = true;
  media.appendChild(element);
  element.track.mode = 'showing';
  return element;
}

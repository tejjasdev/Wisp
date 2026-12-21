// Subtitle files the user adds. SRT is converted to WebVTT, which is what a
// <track> element understands. File contents are untrusted: only a small set
// of WebVTT-safe tags survive, and everything is later shown as cue text by
// the browser, never as page HTML.

import { cleanText } from './sanitize.js';

const BOM = /^\uFEFF/;
// h:mm:ss,mmm — hours are optional and milliseconds may be 1-3 digits.
const STAMP = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})`;
const TIMING = new RegExp(String.raw`^\s*${STAMP}\s*-->\s*${STAMP}`);
const ALLOWED_TAGS = new Set(['b', 'i', 'u', 'c', 'v', 'lang', 'ruby', 'rt']);

const pad = (value) => String(value).padStart(2, '0');

function stamp(match, offset) {
  const [hours = '0', minutes, seconds, millis] = match.slice(offset, offset + 4);
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}.${millis.padEnd(3, '0')}`;
}

function cleanCueLine(line) {
  return line
    .replace(/\{\\[^}]*\}/g, '') // ASS-style override codes such as {\an8}
    .replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, (tag, name) => (ALLOWED_TAGS.has(name.toLowerCase()) ? tag : ''));
}

/** Converts SRT text to WebVTT. Blocks without a timing line are skipped. */
export function srtToVtt(text) {
  const blocks = String(text).replace(BOM, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const cues = [];
  for (const block of blocks) {
    const lines = block.trim().split('\n');
    // The timing line is first, or second when the block starts with a cue number.
    const at = lines.findIndex((line, index) => index < 2 && TIMING.test(line));
    if (at < 0) continue;
    const match = TIMING.exec(lines[at]).slice(1);
    const body = lines.slice(at + 1).map(cleanCueLine).filter((line) => line.trim());
    if (!body.length) continue;
    cues.push(`${stamp(match, 0)} --> ${stamp(match, 4)}\n${body.join('\n')}\n`);
  }
  return `WEBVTT\n\n${cues.join('\n')}`;
}

/**
 * Decodes a subtitle file's bytes. Files.text() assumes UTF-8, but subtitle
 * files in the wild are often UTF-16 (with a byte-order mark) or an old
 * single-byte encoding, which would show as garbage.
 */
export function decodeSubtitleBytes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export const looksLikeVtt = (text) => /^\uFEFF?WEBVTT(?:[ \t\n\r]|$)/.test(text);

/**
 * Turns the text of a .srt or .vtt file into { vtt, label }.
 * Throws when the file contains no cues at all.
 */
export function subtitleFromText(text, filename = '') {
  const vtt = looksLikeVtt(text) ? text.replace(BOM, '') : srtToVtt(text);
  if (!vtt.includes('-->')) throw new Error('No subtitles found in this file.');
  const label = cleanText(filename.replace(/\.[^./\\]+$/, ''), 80) || 'Subtitles';
  return { vtt, label };
}

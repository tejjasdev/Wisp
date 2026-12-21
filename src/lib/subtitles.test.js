import { describe, expect, it } from 'vitest';
import { looksLikeVtt, srtToVtt, subtitleFromText } from './subtitles.js';

describe('srtToVtt', () => {
  it('converts a basic cue (CRLF, comma milliseconds, cue number)', () => {
    expect(srtToVtt('1\r\n00:00:01,500 --> 00:00:03,000\r\nHi\r\n')).toBe(
      'WEBVTT\n\n00:00:01.500 --> 00:00:03.000\nHi\n',
    );
  });

  it('strips a leading byte-order mark', () => {
    expect(srtToVtt('\uFEFF1\n00:00:01,000 --> 00:00:02,000\nHi\n')).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi\n',
    );
  });

  it('converts cues that have no cue numbers, and keeps multi-line text and several cues', () => {
    const out = srtToVtt('00:00:01,000 --> 00:00:02,000\nLine one\nLine two\n\n00:00:03,000 --> 00:00:04,000\nNext\n');
    expect(out).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nLine one\nLine two\n\n00:00:03.000 --> 00:00:04.000\nNext\n',
    );
  });

  it('keeps the tags WebVTT allows and removes every other tag', () => {
    const out = srtToVtt('1\n00:00:01,000 --> 00:00:02,000\n<i>soft</i> <font color="red">x</font><script>alert(1)</script>\n');
    expect(out).toContain('<i>soft</i>');
    expect(out).not.toContain('<font');
    expect(out).not.toContain('<script');
  });

  it('normalises short timestamps (no hours, one-digit milliseconds)', () => {
    expect(srtToVtt('00:01,5 --> 00:02,0\nHi\n')).toBe('WEBVTT\n\n00:00:01.500 --> 00:00:02.000\nHi\n');
  });

  it('returns just the header when there are no cues', () => {
    expect(srtToVtt('')).toBe('WEBVTT\n\n');
  });
});

describe('looksLikeVtt', () => {
  it('recognises a WebVTT header, with or without a BOM', () => {
    expect(looksLikeVtt('WEBVTT\n\n')).toBe(true);
    expect(looksLikeVtt('\uFEFFWEBVTT - title\n')).toBe(true);
    expect(looksLikeVtt('1\n00:00:01,000 --> 00:00:02,000\nHi')).toBe(false);
  });
});

describe('subtitleFromText', () => {
  it('converts SRT and labels it from the file name', () => {
    const { vtt, label } = subtitleFromText('1\n00:00:01,000 --> 00:00:02,000\nHi\n', 'English.srt');
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(label).toBe('English');
  });

  it('passes WebVTT through unchanged', () => {
    const text = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi\n';
    expect(subtitleFromText(text, 'a.b.vtt')).toEqual({ vtt: text, label: 'a.b' });
  });

  it('throws when the file holds no subtitles', () => {
    expect(() => subtitleFromText('', 'empty.srt')).toThrow('No subtitles found in this file.');
    expect(() => subtitleFromText('just some text', 'x.srt')).toThrow('No subtitles found in this file.');
  });
});

import { decodeSubtitleBytes } from './subtitles.js';

describe('decodeSubtitleBytes', () => {
  const text = 'Hi नमस्ते café';

  it('reads UTF-8, with or without a byte-order mark', () => {
    expect(decodeSubtitleBytes(new TextEncoder().encode(text))).toBe(text);
    expect(decodeSubtitleBytes(Uint8Array.from([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(text)]))).toBe(text);
  });

  it('reads UTF-16 little- and big-endian files that start with a byte-order mark', () => {
    const le = Buffer.from(text, 'utf16le');
    expect(decodeSubtitleBytes(Uint8Array.from([0xff, 0xfe, ...le]))).toBe(text);
    const be = Buffer.from(le).swap16();
    expect(decodeSubtitleBytes(Uint8Array.from([0xfe, 0xff, ...be]))).toBe(text);
  });

  it('falls back to Windows-1252 for old files that are not valid UTF-8', () => {
    expect(decodeSubtitleBytes(Uint8Array.from([0x63, 0x61, 0x66, 0xe9]))).toBe('café');
  });
});

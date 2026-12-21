import { useEffect, useRef, useState } from 'preact/hooks';
import { active } from '../playback.js';
import { castKind, promptCast } from '../lib/cast.js';
import { showToast } from '../state.js';
import { CastIcon, SubtitlesIcon } from './icons.jsx';

const EMPTY = { audio: [], text: [] };

/**
 * Audio-track and subtitle menu for the stream that is playing, plus a way to
 * add a .srt/.vtt file. The track lists are read when the menu opens (and after
 * each choice), because streams only report their tracks once they have loaded.
 */
export function TracksMenu() {
  const [open, setOpen] = useState(false);
  const [tracks, setTracks] = useState(EMPTY);
  const wrap = useRef(null);
  const fileInput = useRef(null);
  const refresh = () => setTracks(active.controller?.getTracks() ?? EMPTY);

  useEffect(() => {
    if (!open) return;
    refresh();
    const closeOnOutside = (event) => {
      if (!wrap.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      wrap.current?.querySelector('button')?.focus();
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const choose = (apply) => {
    apply();
    refresh();
  };

  const addFile = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = ''; // picking the same file again should still fire
    if (!file || !active.controller) return;
    try {
      const label = await active.controller.addSubtitle(file);
      refresh();
      showToast(`Subtitles on: ${label}`);
    } catch (err) {
      showToast(err.message || "Couldn't read this subtitle file", 5000);
    }
  };

  const noSubtitles = !tracks.text.some((track) => track.active);

  return (
    <div class="menu-wrap" ref={wrap}>
      <button type="button" class="ctl" aria-haspopup="menu" aria-expanded={open} aria-label="Audio and subtitles"
        title="Audio and subtitles" onClick={() => setOpen(!open)}>
        <SubtitlesIcon />
      </button>
      {open && (
        <div class="track-menu" role="menu" aria-label="Audio and subtitles">
          {tracks.audio.length > 1 && (
            <>
              <p class="track-heading">Audio</p>
              {tracks.audio.map((track) => (
                <button key={track.id} type="button" role="menuitemradio" aria-checked={track.active} class="track-item"
                  onClick={() => choose(() => active.controller?.setAudioTrack(track.id))}>
                  {track.label}
                </button>
              ))}
            </>
          )}
          <p class="track-heading">Subtitles</p>
          <button type="button" role="menuitemradio" aria-checked={noSubtitles} class="track-item"
            onClick={() => choose(() => active.controller?.setTextTrack('off'))}>
            Off
          </button>
          {tracks.text.map((track) => (
            <button key={track.id} type="button" role="menuitemradio" aria-checked={track.active} class="track-item"
              onClick={() => choose(() => active.controller?.setTextTrack(track.id))}>
              {track.label}
            </button>
          ))}
          <button type="button" role="menuitem" class="track-item track-add" onClick={() => fileInput.current?.click()}>
            Add subtitle file…
          </button>
          <input ref={fileInput} type="file" accept=".srt,.vtt,text/vtt,application/x-subrip" hidden onChange={addFile} />
        </div>
      )}
    </div>
  );
}

/** Shown only where the browser has the Remote Playback API or AirPlay. */
export function CastButton() {
  if (!castKind(active.media)) return null;
  const cast = async () => {
    try {
      const result = await promptCast(active.media);
      if (result === 'none') showToast('No cast devices found on this network');
      else if (result === 'unsupported') showToast("This stream can't be cast from the browser. Try casting the tab instead.", 5000);
    } catch {
      showToast("Couldn't open the cast menu");
    }
  };
  return (
    <button type="button" class="ctl" aria-label="Cast to a device" title="Cast to a device" onClick={cast}>
      <CastIcon />
    </button>
  );
}

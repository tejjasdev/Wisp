// Casting from the browser. Two APIs exist and neither needs a script from
// another site: the Remote Playback API (Chromium: Chromecast and friends) and
// AirPlay (Safari). Both are feature-detected, so the cast button only appears
// where one of them is available.
//
// Limit worth knowing: browsers only hand a plain media URL to a cast device.
// A stream that hls.js, dash.js or mpegts.js feeds into the element through
// Media Source Extensions has no URL to hand over, so the browser may refuse
// (reported here as 'unsupported'). Casting the whole tab still works.

/** 'remote' | 'airplay' | null */
export function castKind(media) {
  if (typeof media?.remote?.prompt === 'function') return 'remote';
  if (typeof media?.webkitShowPlaybackTargetPicker === 'function') return 'airplay';
  return null;
}

/**
 * Opens the browser's device picker. Resolves to
 * 'prompted' | 'dismissed' (user closed it) | 'none' (no devices found) | 'unsupported'.
 */
export async function promptCast(media) {
  const kind = castKind(media);
  if (!kind) return 'unsupported';
  try {
    if (kind === 'remote') await media.remote.prompt();
    else media.webkitShowPlaybackTargetPicker();
    return 'prompted';
  } catch (err) {
    if (err?.name === 'NotAllowedError') return 'dismissed';
    if (err?.name === 'NotFoundError') return 'none';
    if (err?.name === 'NotSupportedError') return 'unsupported';
    throw err;
  }
}

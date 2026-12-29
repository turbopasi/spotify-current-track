export const PLACEHOLDERS = ['song', 'artist', 'album', 'progress', 'duration'];

/** Fills the placeholders of a text format with the data of a track. */
export function formatTrack(track, textFormat) {
  const values = {
    song: track.song,
    artist: track.artist,
    album: track.album,
    progress: formatTime(track.progressMs),
    duration: formatTime(track.durationMs),
  };
  return textFormat.replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder);
}

export function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${Math.floor(totalSeconds / 60)}:${seconds}`;
}

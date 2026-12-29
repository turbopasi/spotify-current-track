import { LoginRequiredError } from './spotify-auth.js';

export const POLL_INTERVAL_MS = 5_000;
export const MIN_DELAY_MS = 1_000;
const TRACK_END_MARGIN_MS = 500;
const MAX_DELAY_MS = 24 * 60 * 60_000;

const HINTS = {
  invalid_client: 'Spotify does not know your app. Check SPOTIFY_CLIENT_ID in the .env file.',
  QUOTA_EXCEEDED: 'The request quota of your Spotify app is used up.',
  403: 'Spotify denied access. The owner of the app needs Premium, and other users must be added under "User Management" in the dashboard.',
};

/** Creates a function that asks Spotify once and returns the delay until the next request. */
export function createPoller({ fetchTrack, nowPlaying, history, openLogin, setProblem }) {
  // Never open a browser window later on: it could pop up in the middle of a stream.
  let mayOpenLogin = true;

  return async function poll() {
    try {
      const track = await fetchTrack();
      mayOpenLogin = false;
      nowPlaying.update(track);
      if (track) await history.add(track);
      setProblem(null);
      return delayAfter(track);
    } catch (error) {
      if (error instanceof LoginRequiredError) {
        nowPlaying.update(null);
        setProblem(error.message, { needsLogin: true });
        if (mayOpenLogin) openLogin();
        mayOpenLogin = false;
        return MIN_DELAY_MS;
      }
      const delay = clamp(error.retryAfterMs ?? POLL_INTERVAL_MS, POLL_INTERVAL_MS, MAX_DELAY_MS);
      const reason = HINTS[error.code] ?? HINTS[error.status] ?? `Update failed: ${error.message}`;
      setProblem(`${reason} Next try in ${Math.ceil(delay / 1000)} seconds.`);
      return delay;
    }
  };
}

// Ask right after the end of a track, so that the next one shows up quickly.
function delayAfter(track) {
  if (!track) return POLL_INTERVAL_MS;
  const untilEnd = track.durationMs - track.progressMs + TRACK_END_MARGIN_MS;
  return clamp(untilEnd, MIN_DELAY_MS, POLL_INTERVAL_MS);
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

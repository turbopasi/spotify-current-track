import { requestJson } from './request.js';
import { LoginRequiredError } from './spotify-auth.js';

const PLAYER_URL =
  'https://api.spotify.com/v1/me/player/currently-playing?additional_types=track,episode';
const MIN_COVER_WIDTH = 200;

/** Returns the song or podcast episode that is playing right now, or null. */
export async function fetchCurrentTrack(auth, fetchImpl) {
  try {
    return toTrack(await requestPlayer(auth, fetchImpl));
  } catch (error) {
    if (error.status !== 401) throw error;
  }

  // Spotify's advice for a 401: refresh and retry once, then ask for a new login.
  auth.discardAccessToken();
  try {
    return toTrack(await requestPlayer(auth, fetchImpl));
  } catch (error) {
    if (error.status !== 401) throw error;
    await auth.endSession();
    throw new LoginRequiredError('Spotify rejected the login. Please log in again.');
  }
}

async function requestPlayer(auth, fetchImpl) {
  const headers = { authorization: `Bearer ${await auth.getAccessToken()}` };
  return requestJson(PLAYER_URL, { headers }, fetchImpl);
}

function toTrack(playback) {
  const item = playback?.item; // Missing during ads.
  if (!item || !playback.is_playing) return null;

  // Episodes have a show instead of artists and an album.
  const artist = item.show?.name ?? item.artists?.map(({ name }) => name).join(', ');
  const album = item.show?.name ?? item.album?.name;
  return {
    id: item.uri,
    song: clean(item.name),
    artist: clean(artist),
    album: clean(album),
    coverUrl: pickCover(item.album?.images ?? item.images),
    progressMs: playback.progress_ms ?? 0,
    durationMs: item.duration_ms,
  };
}

// Titles are foreign input: control characters could manipulate the terminal.
function clean(text) {
  return (text ?? '').replace(/\p{Cc}+/gu, ' ');
}

// Images are sorted by size, largest first. The smallest one that is still sharp is enough.
function pickCover(images = []) {
  const image = images.findLast(({ width }) => width >= MIN_COVER_WIDTH) ?? images[0];
  return image?.url ?? null;
}

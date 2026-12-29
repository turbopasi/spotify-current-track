export const config = {
  clientId: 'a'.repeat(32),
  redirectUri: 'http://127.0.0.1:8888/callback',
  loginUrl: 'http://127.0.0.1:8888/login',
  overlayUrl: 'http://127.0.0.1:8888/overlay',
  textFormat: '{progress} - {song}',
  idleText: 'silence',
};

export const tokens = { access_token: 'access', expires_in: 3600 };

export const playback = {
  is_playing: true,
  progress_ms: 1000,
  item: {
    uri: 'spotify:track:1',
    name: 'Song',
    duration_ms: 200_000,
    artists: [{ name: 'A' }, { name: 'B' }],
    album: {
      name: 'Album',
      images: [640, 300, 64].map((width) => ({ url: `https://i.scdn.co/${width}`, width })),
    },
  },
};

export const track = {
  id: '1', song: 'Song', artist: 'Artist', album: 'Album', coverUrl: null,
  progressMs: 61_000, durationMs: 200_000,
};

export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

/** Answers requests with the given responses in order and records every call. */
export function fakeFetch(...responses) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, ...options });
    return responses.shift();
  };
  return { fetchImpl, calls };
}

export function memoryStore(session = null) {
  return {
    session,
    async load() {
      return this.session;
    },
    async save(value) {
      this.session = value;
    },
    async clear() {
      this.session = null;
    },
  };
}

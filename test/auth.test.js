import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { InvalidCallbackError, LoginRequiredError, SpotifyAuth } from '../src/spotify-auth.js';
import { fetchCurrentTrack } from '../src/spotify-player.js';
import { config, fakeFetch, json, memoryStore, playback, tokens } from './support/fakes.js';

const DAY_MS = 24 * 60 * 60_000;
const session = { clientId: config.clientId, refreshToken: 'refresh', authorizedAt: Date.now() };

async function setup({ stored = session, responses = [] }) {
  const { fetchImpl, calls } = fakeFetch(...responses);
  const store = memoryStore(stored);
  const auth = new SpotifyAuth(config, store, fetchImpl);
  await auth.init();
  return { auth, store, calls, fetchTrack: () => fetchCurrentTrack(auth, fetchImpl) };
}

const callbackFor = (loginUrl, params = { code: 'abc' }) =>
  new URLSearchParams({ state: new URL(loginUrl).searchParams.get('state'), ...params });

test('logs in with PKCE and without a client secret', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { auth, store, calls } = await setup({
    stored: null,
    responses: [json({ ...tokens, refresh_token: 'new' })],
  });
  const loginUrl = auth.startLogin();
  const query = new URL(loginUrl).searchParams;
  await auth.finishLogin(callbackFor(loginUrl));

  const { url, headers, body } = calls[0];
  const challenge = createHash('sha256').update(body.get('code_verifier')).digest('base64url');
  assert.equal(query.get('code_challenge'), challenge);
  assert.equal(query.get('code_challenge_method'), 'S256');
  assert.match(body.get('code_verifier'), /^[\w-]{43,128}$/);
  assert.equal(body.get('client_id'), config.clientId);
  assert.equal(body.get('redirect_uri'), query.get('redirect_uri'));
  assert.equal(url, 'https://accounts.spotify.com/api/token');
  assert.equal(headers, undefined);
  assert.equal(store.session.refreshToken, 'new');
  assert.equal(auth.daysLeft(), 180);
});

test('uses new random values for every login', async () => {
  const { auth } = await setup({});
  const [a, b] = [auth.startLogin(), auth.startLogin()].map((url) => new URL(url).searchParams);
  assert.notEqual(a.get('state'), b.get('state'));
  assert.notEqual(a.get('code_challenge'), b.get('code_challenge'));
});

test('rejects invalid callbacks without contacting Spotify', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const { auth, calls } = await setup({});
  const rejects = (query) => assert.rejects(auth.finishLogin(query), InvalidCallbackError);

  await rejects(new URLSearchParams({ code: 'abc' })); // No login was started.
  const loginUrl = auth.startLogin();
  await rejects(new URLSearchParams({ code: 'abc', state: 'wrong' }));
  await rejects(callbackFor(loginUrl)); // The wrong attempt has used up the login.
  await rejects(callbackFor(auth.startLogin(), { error: 'access_denied' }));

  const slowLogin = auth.startLogin();
  t.mock.timers.tick(11 * 60_000);
  await rejects(callbackFor(slowLogin));
  assert.equal(calls.length, 0);
});

test('reuses the access token and stores a rotated refresh token', async () => {
  const { auth, store, calls } = await setup({
    responses: [json({ ...tokens, refresh_token: 'rotated' })],
  });
  await auth.getAccessToken();
  await auth.getAccessToken();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.get('refresh_token'), 'refresh');
  assert.equal(store.session.refreshToken, 'rotated');
  assert.equal(store.session.authorizedAt, session.authorizedAt);
});

test('forgets the login on invalid_grant only', async () => {
  const { auth, store } = await setup({
    responses: [
      json({ error: 'server_error' }, 503),
      json({ error: 'invalid_client' }, 400),
      json({ error: 'invalid_grant' }, 400),
    ],
  });
  await assert.rejects(auth.getAccessToken(), { status: 503 });
  await assert.rejects(auth.getAccessToken(), { code: 'invalid_client' });
  assert.equal(store.session, session);
  await assert.rejects(auth.getAccessToken(), LoginRequiredError);
  assert.equal(store.session, null);
});

test('ignores the login of another Spotify app', async () => {
  const { auth } = await setup({ stored: { ...session, clientId: 'other' } });
  await assert.rejects(auth.getAccessToken(), LoginRequiredError);
});

test('counts the days until the login expires', async () => {
  const { auth } = await setup({ stored: { ...session, authorizedAt: Date.now() - 170.5 * DAY_MS } });
  assert.equal(auth.daysLeft(), 9);
});

test('retries once after a 401, then asks for a new login', async () => {
  const { fetchTrack, store } = await setup({
    responses: [
      json(tokens), json({}, 401), json(tokens), json(playback),
      json({}, 401), json(tokens), json({}, 401),
    ],
  });
  assert.equal((await fetchTrack()).song, 'Song');
  await assert.rejects(fetchTrack(), LoginRequiredError);
  assert.equal(store.session, null);
});

test('reads songs, episodes and pauses', async () => {
  const episode = {
    uri: 'spotify:episode:1', name: 'Episode', duration_ms: 9, show: { name: 'Show' },
    images: [{ url: 'https://i.scdn.co/e', width: 640 }],
  };
  const { fetchTrack } = await setup({
    responses: [
      json(tokens),
      json(playback),
      json({ is_playing: true, progress_ms: 1, item: episode }),
      json({ ...playback, is_playing: false }),
      json({ is_playing: true, item: null }),
      new Response(null, { status: 204 }),
      json({ ...playback, item: { ...playback.item, name: 'A\u001b[2J\nB' } }),
    ],
  });
  assert.deepEqual(await fetchTrack(), {
    id: 'spotify:track:1', song: 'Song', artist: 'A, B', album: 'Album',
    coverUrl: 'https://i.scdn.co/300', progressMs: 1000, durationMs: 200_000,
  });
  const { artist, album, coverUrl } = await fetchTrack();
  assert.deepEqual([artist, album, coverUrl], ['Show', 'Show', 'https://i.scdn.co/e']);
  assert.equal(await fetchTrack(), null);
  assert.equal(await fetchTrack(), null);
  assert.equal(await fetchTrack(), null);
  assert.equal((await fetchTrack()).song, 'A [2J B');
});

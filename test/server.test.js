import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get as httpGet } from 'node:http';
import { createServer } from 'node:net';
import test from 'node:test';

import { NowPlaying } from '../src/now-playing.js';
import { createLocalServer } from '../src/server.js';
import { SpotifyAuth } from '../src/spotify-auth.js';
import { config, fakeFetch, json, memoryStore, tokens, track } from './support/fakes.js';

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  await once(server, 'close');
  return port;
}

async function setup(t, ...responses) {
  const { fetchImpl } = fakeFetch(...responses);
  const nowPlaying = new NowPlaying();
  const auth = new SpotifyAuth(config, memoryStore(), fetchImpl);
  const port = await freePort();
  const server = createLocalServer({ auth, nowPlaying, port }).listen(port, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());

  const get = (path, options) =>
    fetch(`http://127.0.0.1:${port}${path}`, { redirect: 'manual', ...options });
  const login = async () => {
    const { searchParams } = new URL((await get('/login')).headers.get('location'));
    return searchParams.get('state');
  };
  return { get, login, nowPlaying, port };
}

test('completes the login and accepts each callback only once', async (t) => {
  const { get, login } = await setup(t, json({ ...tokens, refresh_token: 'r' }));
  const callback = `/callback?code=abc&state=${await login()}`;
  assert.equal((await get(callback)).status, 200);
  assert.equal((await get(callback)).status, 400);
});

test('answers cancelled and failed logins', async (t) => {
  const { get, login } = await setup(t, json({ error: 'invalid_grant' }, 400));
  const cancelled = await get(`/callback?error=access_denied&state=${await login()}`);
  assert.equal(cancelled.status, 400);
  assert.match(await cancelled.text(), /cancelled/);
  assert.equal((await get(`/callback?code=abc&state=${await login()}`)).status, 502);
});

test('serves the overlay and its data', async (t) => {
  const { get, nowPlaying } = await setup(t);
  for (const file of ['/overlay', '/overlay?theme=light', '/overlay.css', '/overlay.js', '/options.js']) {
    const response = await get(file);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-security-policy'), /default-src 'none'/);
  }
  assert.equal(await (await get('/now-playing')).json(), null);
  nowPlaying.update(track);
  assert.equal((await (await get('/now-playing')).json()).song, 'Song');
});

test('rejects foreign hosts, unknown paths and other methods', async (t) => {
  const { get, port } = await setup(t);
  const request = httpGet({ port, host: '127.0.0.1', path: '/now-playing', headers: { host: `evil.example:${port}` } });
  const [response] = await once(request, 'response');
  response.resume();
  assert.equal(response.statusCode, 403);
  assert.equal((await get('/token/session.json')).status, 404);
  assert.equal((await get('/constructor')).status, 404);
  assert.equal((await get('/login', { method: 'POST' })).status, 405);
});

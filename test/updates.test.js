import assert from 'node:assert/strict';
import test from 'node:test';

import { createDisplay } from '../src/display.js';
import { NowPlaying } from '../src/now-playing.js';
import { createPoller, MIN_DELAY_MS, POLL_INTERVAL_MS } from '../src/poller.js';
import { SpotifyError } from '../src/request.js';
import { LoginRequiredError } from '../src/spotify-auth.js';
import { config, track } from './support/fakes.js';

function setupPoller(...results) {
  const problems = [];
  const added = [];
  let logins = 0;
  const nowPlaying = new NowPlaying();
  const poll = createPoller({
    fetchTrack: async () => {
      const result = results.shift();
      if (result instanceof Error) throw result;
      return result;
    },
    nowPlaying,
    history: { add: async ({ id }) => added.push(id) },
    openLogin: () => logins++,
    setProblem: (message) => problems.push(message),
  });
  return { poll, problems, added, nowPlaying, logins: () => logins };
}

function setupDisplay({ daysLeft = 100, writeOutput } = {}) {
  const written = [];
  const nowPlaying = new NowPlaying();
  let shown = '';
  const display = createDisplay({
    config,
    nowPlaying,
    auth: { daysLeft: () => daysLeft },
    writeOutput: writeOutput ?? (async (text) => written.push(text)),
    show: (lines) => (shown = lines.join('\n')),
  });
  return { display, nowPlaying, written, shown: () => shown };
}

test('counts the progress between requests and hides ended tracks', (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const nowPlaying = new NowPlaying();
  nowPlaying.update({ ...track, progressMs: 1_000, durationMs: 5_000 });
  t.mock.timers.tick(2_000);
  assert.equal(nowPlaying.get().progressMs, 3_000);
  t.mock.timers.tick(5_000);
  assert.equal(nowPlaying.get().progressMs, 5_000);
  t.mock.timers.tick(10_000);
  assert.equal(nowPlaying.get(), null);
});

test('polls earlier when a track is about to end', async () => {
  const { poll, added } = setupPoller(
    track,
    { ...track, progressMs: 198_000 },
    { ...track, progressMs: 200_000 },
    null,
  );
  assert.equal(await poll(), POLL_INTERVAL_MS);
  assert.equal(await poll(), 2_500);
  assert.equal(await poll(), MIN_DELAY_MS);
  assert.equal(await poll(), POLL_INTERVAL_MS);
  assert.equal(added.length, 3);
});

test('opens the login page once at the start', async () => {
  const { poll, logins } = setupPoller(new LoginRequiredError('x'), new LoginRequiredError('x'));
  await poll();
  await poll();
  assert.equal(logins(), 1);
});

test('never opens the login page later on', async () => {
  const { poll, logins, nowPlaying } = setupPoller(track, new LoginRequiredError('x'));
  await poll();
  await poll();
  assert.equal(logins(), 0);
  assert.equal(nowPlaying.get(), null);
});

test('respects Retry-After and explains known errors', async () => {
  const { poll, problems } = setupPoller(
    new Error('offline'),
    new SpotifyError({ status: 429, code: 'QUOTA_EXCEEDED', retryAfterMs: 60_000 }),
    new SpotifyError({ status: 403 }),
  );
  assert.equal(await poll(), POLL_INTERVAL_MS);
  assert.equal(await poll(), 60_000);
  await poll();
  assert.match(problems[0], /offline/);
  assert.match(problems[1], /quota.*60 seconds/);
  assert.match(problems[2], /User Management/);
});

test('writes changed text only and the idle text during silence', async () => {
  const { display, nowPlaying, written } = setupDisplay();
  await display.refresh();
  await display.refresh();
  nowPlaying.update(track);
  await display.refresh();
  nowPlaying.update(null);
  await display.refresh();
  assert.deepEqual(written, ['silence', '1:01 - Song', 'silence']);
});

test('retries a failed write and reports it', async () => {
  let attempts = 0;
  const { display, shown } = setupDisplay({
    writeOutput: async () => {
      if (++attempts === 1) throw new Error('disk full');
    },
  });
  await display.refresh();
  assert.match(shown(), /disk full/);
  await display.refresh();
  assert.equal(attempts, 2);
});

test('shows login hints', async () => {
  const { display, shown } = setupDisplay({ daysLeft: 9 });
  await display.refresh();
  assert.match(shown(), /expires in 9 days/);
  display.setProblem('Please log in.', { needsLogin: true });
  await display.refresh();
  assert.match(shown(), /^Please log in\.\nOpen http:\/\/127\.0\.0\.1:8888\/login/);
});

import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createHistory } from '../src/history.js';
import { createSessionStore } from '../src/session-store.js';
import { saveClientId } from '../src/setup.js';
import { track } from './support/fakes.js';

async function temporaryDirectory(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'spotify-current-track-'));
  t.after(() => rm(directory, { recursive: true }));
  return directory;
}

test('saves, replaces and clears the session', async (t) => {
  const directory = await temporaryDirectory(t);
  const file = path.join(directory, 'token', 'session.json');
  const store = createSessionStore(file);
  assert.equal(await store.load(), null);
  await store.save({ refreshToken: 'a' });
  await store.save({ refreshToken: 'b' });
  assert.deepEqual(await store.load(), { refreshToken: 'b' });
  assert.deepEqual(await readdir(path.dirname(file)), ['session.json']);
  await writeFile(file, '{damaged');
  assert.equal(await store.load(), null);
  await store.clear();
  assert.deepEqual(await readdir(path.dirname(file)), []);
});

test('adds the client ID to .env and keeps other lines', async (t) => {
  const file = path.join(await temporaryDirectory(t), '.env');
  await saveClientId(file, 'one');
  assert.equal(await readFile(file, 'utf8'), 'SPOTIFY_CLIENT_ID=one\n');
  await writeFile(file, 'A=1\nSPOTIFY_CLIENT_ID=\nB=2');
  await saveClientId(file, 'two');
  assert.equal(await readFile(file, 'utf8'), 'A=1\nSPOTIFY_CLIENT_ID=two\nB=2');
});

test('lists every track once in a row', async (t) => {
  const directory = await temporaryDirectory(t);
  const history = createHistory(directory, new Date(2026, 0, 2, 3, 4, 5));
  await history.add(track);
  await history.add(track);
  await history.add({ ...track, id: '2', song: 'Next' });
  const content = await readFile(path.join(directory, '2026-01-02_03-04-05.txt'), 'utf8');
  assert.match(content, /^\d\d:\d\d:\d\d  Song - Artist\n\d\d:\d\d:\d\d  Next - Artist\n$/);
});

test('writes no history when it is switched off', async () => {
  await createHistory(null).add(track);
});

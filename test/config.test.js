import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createConfig, DEFAULT_SETTINGS, readSettings, saveSettings } from '../src/config.js';
import { formatTime, formatTrack } from '../src/format.js';
import { track } from './support/fakes.js';

const clientId = 'a'.repeat(32);

async function settingsFile(t, content) {
  const directory = await mkdtemp(path.join(tmpdir(), 'spotify-current-track-'));
  t.after(() => rm(directory, { recursive: true }));
  const file = path.join(directory, 'config.json');
  if (content !== undefined) await writeFile(file, content);
  return file;
}

test('uses the defaults without a file', async (t) => {
  const settings = await readSettings(await settingsFile(t));
  assert.deepEqual(settings, DEFAULT_SETTINGS);

  const root = path.resolve('root');
  const config = createConfig({ clientId, settings, rootDir: root });
  assert.equal(config.redirectUri, 'http://127.0.0.1:8888/callback');
  assert.equal(config.outputFile, path.join(root, 'output', 'song.txt'));
  assert.equal(formatTrack(track, config.textFormat), '1:01 / 3:20 - Song by Artist');
});

test('saves settings and reads them again', async (t) => {
  const file = await settingsFile(t);
  const settings = { ...DEFAULT_SETTINGS, history: false };
  await saveSettings(file, settings);
  assert.deepEqual(await readSettings(file), settings);
  assert.equal(createConfig({ clientId, settings, rootDir: '.' }).historyDir, null);
});

test('adds defaults to an incomplete file with a BOM', async (t) => {
  const settings = await readSettings(await settingsFile(t, '\uFEFF{"port": 9000}'));
  assert.deepEqual(settings, { ...DEFAULT_SETTINGS, port: 9000 });
});

test('rejects invalid files', async (t) => {
  const cases = [
    ['{"outputFile": "C:\\Stream\\song.txt"}', /not valid JSON.*"\/"/],
    ['[]', /not valid JSON/],
    ['{"prot": 1}', /Unknown setting "prot"/],
    ['{"port": "8888"}', /"port".*must be a number/],
    ['{"port": 70000}', /between 1 and 65535/],
    ['{"history": "off"}', /"history".*must be a boolean/],
    ['{"idleText": null}', /"idleText".*must be a string/],
    ['{"outputFile": ""}', /must not be empty/],
    ['{"textFormat": "{title}"}', /Unknown \{title\}/],
  ];
  for (const [content, message] of cases) {
    await assert.rejects(readSettings(await settingsFile(t, content)), message);
  }
});

test('rejects an invalid client ID', () => {
  const create = () => createConfig({ clientId: 'short', settings: DEFAULT_SETTINGS, rootDir: '.' });
  assert.throws(create, /SPOTIFY_CLIENT_ID/);
});

test('fills placeholders without interpreting the titles', () => {
  const text = formatTrack({ ...track, song: '{artist} $&' }, '{song} | {album}');
  assert.equal(text, '{artist} $& | Album');
});

test('formats times without rounding up to 60 seconds', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(59_900), '0:59');
  assert.equal(formatTime(3_600_000), '60:00');
});

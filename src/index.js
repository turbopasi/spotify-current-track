import { existsSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { openBrowser } from './browser.js';
import {
  ConfigError,
  createConfig,
  createRedirectUri,
  readSettings,
  saveSettings,
} from './config.js';
import { createDisplay } from './display.js';
import { createHistory } from './history.js';
import { NowPlaying } from './now-playing.js';
import { createPoller } from './poller.js';
import { createLocalServer } from './server.js';
import { createSessionStore } from './session-store.js';
import { askForClientId, saveClientId } from './setup.js';
import { SpotifyAuth } from './spotify-auth.js';
import { fetchCurrentTrack } from './spotify-player.js';

const DISPLAY_INTERVAL_MS = 1_000;
const rootDir = path.resolve(import.meta.dirname, '..');
const envFile = path.join(rootDir, '.env');
const settingsFile = path.join(rootDir, 'config.json');

async function main() {
  const config = await readConfig();
  await mkdir(path.dirname(config.outputFile), { recursive: true });

  const auth = new SpotifyAuth(config, createSessionStore(config.sessionFile));
  await auth.init();

  const nowPlaying = new NowPlaying();
  await listen(createLocalServer({ auth, nowPlaying, port: config.port }), config.port);

  const display = createDisplay({
    config,
    nowPlaying,
    auth,
    writeOutput: (text) => writeFile(config.outputFile, text),
    show: showStatus,
  });
  const poll = createPoller({
    fetchTrack: () => fetchCurrentTrack(auth),
    nowPlaying,
    history: createHistory(config.historyDir),
    openLogin: () => openBrowser(config.loginUrl),
    setProblem: display.setProblem,
  });

  resetOutputOnExit(config);
  await Promise.all([
    repeat(poll),
    repeat(async () => {
      await display.refresh();
      return DISPLAY_INTERVAL_MS;
    }),
  ]);
}

async function readConfig() {
  const settings = await readSettings(settingsFile);
  // Gives the user a file with all options to edit.
  if (!existsSync(settingsFile)) await saveSettings(settingsFile, settings);

  if (existsSync(envFile)) process.loadEnvFile(envFile);
  let clientId = process.env.SPOTIFY_CLIENT_ID;
  if (!clientId) {
    const redirectUri = createRedirectUri(settings.port);
    clientId = await askForClientId({ redirectUri, openUrl: openBrowser });
    await saveClientId(envFile, clientId);
  }
  return createConfig({ clientId, settings, rootDir });
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', (error) => {
      const inUse = `Port ${port} is in use. Is the app already running? If not, change "port" in config.json.`;
      reject(error.code === 'EADDRINUSE' ? new ConfigError(inUse) : error);
    });
    server.listen(port, '127.0.0.1', resolve);
  });
}

/** Runs a task forever. The task returns the delay until its next run. */
async function repeat(task) {
  while (true) await sleep(await task());
}

// Otherwise the last track would stay in the overlay after closing the app.
function resetOutputOnExit({ outputFile, idleText }) {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(signal, () => {
      try {
        writeFileSync(outputFile, idleText);
      } finally {
        process.exit(0);
      }
    });
  }
}

function showStatus(lines) {
  console.clear();
  console.log(lines.join('\n'));
}

main().catch((error) => {
  const label = error instanceof ConfigError ? 'Configuration error' : 'Unexpected error';
  console.error(`${label}: ${error.message}`);
  process.exit(1);
});

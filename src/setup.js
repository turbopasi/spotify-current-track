import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';

import { ConfigError, isClientId } from './config.js';

const DASHBOARD_URL = 'https://developer.spotify.com/dashboard';

/** Guides the user through the first start and returns the client ID of their Spotify app. */
export async function askForClientId({ redirectUri, openUrl }) {
  if (!process.stdin.isTTY) {
    throw new ConfigError('The client ID is missing. Add SPOTIFY_CLIENT_ID=... to the .env file.');
  }

  console.log(`Welcome! You need to connect your own Spotify app once.

1. Open ${DASHBOARD_URL} and create an app
2. Redirect URI:  ${redirectUri}
3. API to use:    Web API
4. Copy the client ID of the app. The client secret is not needed.
`);
  openUrl(DASHBOARD_URL);

  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    while (true) {
      const answer = (await terminal.question('Client ID: ')).trim();
      if (isClientId(answer)) return answer;
      console.log('That is not a client ID. It has 32 letters and digits.');
    }
  } finally {
    terminal.close();
  }
}

/** Sets the client ID in the .env file and leaves all other lines untouched. */
export async function saveClientId(envFile, clientId) {
  const content = await readFile(envFile, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const line = `SPOTIFY_CLIENT_ID=${clientId}`;
  const existing = /^SPOTIFY_CLIENT_ID=.*$/m;
  const separator = content && !content.endsWith('\n') ? '\n' : '';
  const updated = existing.test(content)
    ? content.replace(existing, line)
    : `${content}${separator}${line}\n`;
  await writeFile(envFile, updated);
}

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { PLACEHOLDERS } from './format.js';

export const DEFAULT_SETTINGS = Object.freeze({
  port: 8888,
  outputFile: 'output/song.txt',
  textFormat: '{progress} / {duration} - {song} by {artist}',
  idleText: '',
  history: true,
});

export class ConfigError extends Error {
  name = 'ConfigError';
}

/** Reads the settings file. Missing settings, or a missing file, result in the defaults. */
export async function readSettings(file) {
  const settings = { ...DEFAULT_SETTINGS, ...(await readJsonObject(file)) };
  validate(settings);
  return settings;
}

export async function saveSettings(file, settings) {
  await writeFile(file, `${JSON.stringify(settings, null, 2)}\n`);
}

/** Combines the client ID and valid settings into the config object the app works with. */
export function createConfig({ clientId, settings, rootDir }) {
  if (!isClientId(clientId)) {
    throw new ConfigError('SPOTIFY_CLIENT_ID in .env must be the 32-character ID of your app.');
  }
  const baseUrl = createBaseUrl(settings.port);

  return Object.freeze({
    clientId,
    port: settings.port,
    loginUrl: `${baseUrl}/login`,
    redirectUri: createRedirectUri(settings.port),
    overlayUrl: `${baseUrl}/overlay`,
    outputFile: path.resolve(rootDir, settings.outputFile),
    sessionFile: path.join(rootDir, 'token', 'session.json'),
    historyDir: settings.history ? path.join(rootDir, 'output', 'history') : null,
    textFormat: settings.textFormat,
    idleText: settings.idleText,
  });
}

export function createRedirectUri(port) {
  return `${createBaseUrl(port)}/callback`;
}

// Always the IP: Spotify rejects "localhost", and nothing is reachable from outside.
function createBaseUrl(port) {
  return `http://127.0.0.1:${port}`;
}

export function isClientId(value) {
  return /^[0-9a-z]{32}$/i.test(value);
}

async function readJsonObject(file) {
  let content;
  try {
    content = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }

  try {
    const value = JSON.parse(content.replace(/^\uFEFF/, '')); // Some editors add a BOM.
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // Reported below, together with valid JSON that is not an object.
  }
  throw new ConfigError(
    'config.json is not valid JSON. Check quotes and commas, and write paths with "/" instead of "\\".',
  );
}

function validate(settings) {
  for (const [name, value] of Object.entries(settings)) {
    if (!Object.hasOwn(DEFAULT_SETTINGS, name)) {
      const known = Object.keys(DEFAULT_SETTINGS).join(', ');
      throw new ConfigError(`Unknown setting "${name}" in config.json. Available: ${known}`);
    }
    const expected = typeof DEFAULT_SETTINGS[name];
    if (typeof value !== expected) {
      throw new ConfigError(`"${name}" in config.json must be a ${expected}.`);
    }
  }

  const { port, outputFile, textFormat } = settings;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError('"port" in config.json must be between 1 and 65535.');
  }
  if (!outputFile) throw new ConfigError('"outputFile" in config.json must not be empty.');

  for (const [placeholder, name] of textFormat.matchAll(/\{(\w+)\}/g)) {
    if (!PLACEHOLDERS.includes(name)) {
      const known = PLACEHOLDERS.map((entry) => `{${entry}}`).join(', ');
      throw new ConfigError(`Unknown ${placeholder} in "textFormat". Available: ${known}`);
    }
  }
}

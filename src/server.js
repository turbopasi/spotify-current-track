import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';

import { InvalidCallbackError } from './spotify-auth.js';

const OVERLAY_DIR = path.resolve(import.meta.dirname, '..', 'overlay');
const OVERLAY_FILES = {
  '/overlay': ['overlay.html', 'text/html'],
  '/overlay.css': ['overlay.css', 'text/css'],
  '/overlay.js': ['overlay.js', 'text/javascript'],
  '/options.js': ['options.js', 'text/javascript'],
};

const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; " +
    "img-src https://*.scdn.co https://*.spotifycdn.com; base-uri 'none'; form-action 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};

/** Creates the local web server for the Spotify login and the OBS overlay. */
export function createLocalServer({ auth, nowPlaying, port }) {
  const allowedHost = `127.0.0.1:${port}`;

  return createServer((request, response) => {
    handle(request, response).catch((error) => {
      console.error(`Request failed: ${error.message}`);
      sendText(response, 500, 'Something went wrong. See the console for details.');
    });
  });

  async function handle(request, response) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);

    // Keeps other websites from reading data through a domain that points to this computer.
    if (request.headers.host !== allowedHost) return sendText(response, 403, 'Forbidden.');
    if (request.method !== 'GET') return sendText(response, 405, 'Method not allowed.');

    const [pathname, query = ''] = request.url.split('?', 2);
    if (pathname === '/login') {
      return response.writeHead(302, { location: auth.startLogin() }).end();
    }
    if (pathname === '/callback') return finishLogin(new URLSearchParams(query), response);
    if (pathname === '/now-playing') {
      return send(response, 200, 'application/json', JSON.stringify(nowPlaying.get()));
    }
    if (Object.hasOwn(OVERLAY_FILES, pathname)) {
      const [file, type] = OVERLAY_FILES[pathname];
      return send(response, 200, type, await readFile(path.join(OVERLAY_DIR, file)));
    }
    sendText(response, 404, 'Not found.');
  }

  async function finishLogin(query, response) {
    try {
      await auth.finishLogin(query);
      sendText(response, 200, 'Success! You are logged in and can close this tab now.');
    } catch (error) {
      const isInvalid = error instanceof InvalidCallbackError;
      const reason = isInvalid ? error.message : `Login failed: ${error.message}.`;
      sendText(response, isInvalid ? 400 : 502, `${reason} Try again: http://${allowedHost}/login`);
    }
  }
}

function sendText(response, status, text) {
  send(response, status, 'text/plain', text);
}

function send(response, status, type, body) {
  response.writeHead(status, { 'content-type': `${type}; charset=utf-8` }).end(body);
}

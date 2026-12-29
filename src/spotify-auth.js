import { createHash, randomBytes } from 'node:crypto';

import { requestJson } from './request.js';

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SCOPE = 'user-read-currently-playing';

const LOGIN_TIMEOUT_MS = 10 * 60_000;
const EXPIRY_MARGIN_MS = 60_000;
const DAY_MS = 24 * 60 * 60_000;
const SESSION_LIFETIME_DAYS = 180;

export class LoginRequiredError extends Error {
  name = 'LoginRequiredError';
}

export class InvalidCallbackError extends Error {
  name = 'InvalidCallbackError';
}

/**
 * Authorization Code flow with PKCE, which Spotify recommends for apps that run on the
 * user's computer: there is no client secret that would have to be protected.
 */
export class SpotifyAuth {
  #config;
  #store;
  #fetch;
  #pendingLogin = null;
  #session = null;
  #accessToken = null;
  #accessTokenExpiresAt = 0;

  constructor(config, store, fetchImpl) {
    this.#config = config;
    this.#store = store;
    this.#fetch = fetchImpl;
  }

  async init() {
    const session = await this.#store.load();
    // A refresh token only works for the app it was issued to.
    if (session?.refreshToken && session.clientId === this.#config.clientId) {
      this.#session = session;
    }
  }

  /** Starts a login and returns the Spotify page the user has to visit. */
  startLogin() {
    const state = randomBytes(32).toString('base64url');
    const codeVerifier = randomBytes(64).toString('base64url');
    this.#pendingLogin = { state, codeVerifier, expiresAt: Date.now() + LOGIN_TIMEOUT_MS };

    const query = new URLSearchParams({
      client_id: this.#config.clientId,
      response_type: 'code',
      redirect_uri: this.#config.redirectUri,
      scope: SCOPE,
      state,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(codeVerifier).digest('base64url'),
    });
    return `${AUTHORIZE_URL}?${query}`;
  }

  /** Completes a login with the query parameters Spotify sent to the callback. */
  async finishLogin(query) {
    const pendingLogin = this.#pendingLogin;
    this.#pendingLogin = null; // Every login attempt gets exactly one callback.

    if (!pendingLogin || query.get('state') !== pendingLogin.state) {
      throw new InvalidCallbackError('This login is not valid.');
    }
    if (Date.now() > pendingLogin.expiresAt) {
      throw new InvalidCallbackError('This login took too long.');
    }
    if (!query.get('code')) {
      throw new InvalidCallbackError('The login was cancelled.');
    }

    const tokens = await this.#requestTokens({
      grant_type: 'authorization_code',
      code: query.get('code'),
      redirect_uri: this.#config.redirectUri,
      code_verifier: pendingLogin.codeVerifier,
    });
    await this.#applyTokens(tokens, Date.now());
  }

  async getAccessToken() {
    if (this.#accessToken && Date.now() < this.#accessTokenExpiresAt) return this.#accessToken;

    const session = this.#session;
    if (!session) throw new LoginRequiredError('Please log in to Spotify.');

    try {
      const tokens = await this.#requestTokens({
        grant_type: 'refresh_token',
        refresh_token: session.refreshToken,
      });
      // A login that finished in the meantime wins over this refresh.
      if (this.#session === session) await this.#applyTokens(tokens, session.authorizedAt);
    } catch (error) {
      // Only invalid_grant means that the login is gone. Anything else may be temporary.
      if (error.code !== 'invalid_grant') throw error;
      if (this.#session === session) await this.endSession();
    }
    return this.#accessToken ?? this.getAccessToken();
  }

  /** Forces a refresh on the next call, e.g. after Spotify rejected the access token. */
  discardAccessToken() {
    this.#accessToken = null;
  }

  async endSession() {
    this.#session = null;
    this.#accessToken = null;
    await this.#store.clear();
  }

  /** Days until Spotify asks for a new login, or null if nobody is logged in. */
  daysLeft() {
    if (!this.#session) return null;
    const age = Date.now() - this.#session.authorizedAt;
    return Math.max(0, Math.floor(SESSION_LIFETIME_DAYS - age / DAY_MS));
  }

  #requestTokens(params) {
    const body = new URLSearchParams({ ...params, client_id: this.#config.clientId });
    return requestJson(TOKEN_URL, { method: 'POST', body }, this.#fetch);
  }

  async #applyTokens({ access_token, expires_in, refresh_token }, authorizedAt) {
    this.#accessToken = access_token;
    this.#accessTokenExpiresAt = Date.now() + expires_in * 1000 - EXPIRY_MARGIN_MS;

    // Spotify may replace the refresh token at any time. The old one then stops working.
    if (refresh_token) {
      this.#session = { clientId: this.#config.clientId, refreshToken: refresh_token, authorizedAt };
      await this.#store.save(this.#session);
    }
  }
}

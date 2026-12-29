const TIMEOUT_MS = 10_000;

/** A failed Spotify request. Never contains credentials or the request itself. */
export class SpotifyError extends Error {
  name = 'SpotifyError';

  constructor({ status, code, retryAfterMs }) {
    super(`Spotify responded with status ${status}${code ? ` (${code})` : ''}`);
    this.status = status;
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Sends a request to Spotify and returns the JSON body, or null for "204 No Content". */
export async function requestJson(url, options, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new SpotifyError({
      status: response.status,
      code: await readErrorCode(response),
      retryAfterMs: readRetryAfter(response),
    });
  }
  return response.status === 204 ? null : response.json();
}

// The accounts service sends { error: "code" }, the Web API { error: { reason } }.
async function readErrorCode(response) {
  const body = await response.json().catch(() => null);
  const code = typeof body?.error === 'string' ? body.error : (body?.error?.reason ?? body?.reason);
  return /^\w{1,64}$/.test(code ?? '') ? code : undefined;
}

function readRetryAfter(response) {
  const seconds = Number(response.headers.get('retry-after') || NaN);
  return seconds >= 0 ? seconds * 1000 : undefined;
}

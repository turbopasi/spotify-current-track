const END_TOLERANCE_MS = 10_000;

/** Remembers the last known track and moves its progress forward between two requests. */
export class NowPlaying {
  #track = null;
  #updatedAt = 0;

  update(track) {
    this.#track = track;
    this.#updatedAt = Date.now();
  }

  /** The track with its progress right now, or null if nothing is playing. */
  get() {
    if (!this.#track) return null;
    const { progressMs, durationMs } = this.#track;
    const progress = progressMs + Date.now() - this.#updatedAt;

    // Without news from Spotify, a track must not stay visible long after its end.
    if (progress > durationMs + END_TOLERANCE_MS) return null;
    return { ...this.#track, progressMs: Math.min(progress, durationMs) };
  }
}

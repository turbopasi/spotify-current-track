import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Keeps the Spotify login in a local file that only the current user should read. */
export function createSessionStore(file) {
  return {
    async load() {
      try {
        return JSON.parse(await readFile(file, 'utf8'));
      } catch (error) {
        // A damaged file is as good as none: the user simply logs in again.
        if (error.code === 'ENOENT' || error instanceof SyntaxError) return null;
        throw error;
      }
    },

    async save(session) {
      const temporaryFile = `${file}.tmp`;
      await mkdir(path.dirname(file), { recursive: true });
      await rm(temporaryFile, { force: true });
      await writeFile(temporaryFile, JSON.stringify(session), { mode: 0o600 });
      await rename(temporaryFile, file);
    },

    async clear() {
      await rm(file, { force: true });
    },
  };
}

import assert from 'node:assert/strict';
import test from 'node:test';

import { readOptions } from '../overlay/options.js';

const defaults = {
  theme: 'dark', accent: null, width: 480, cover: true, progress: true, album: false,
};

test('uses defaults for missing and invalid options', () => {
  assert.deepEqual(readOptions(''), defaults);
  const invalid = '?theme=pink&accent=red;x&width=99999&cover=x&progress=&album=1';
  assert.deepEqual(readOptions(invalid), defaults);
});

test('reads all options', () => {
  const search = '?theme=light&accent=1DB954&width=600&cover=off&progress=off&album=on';
  assert.deepEqual(readOptions(search), {
    theme: 'light', accent: '#1DB954', width: 600, cover: false, progress: false, album: true,
  });
});

const THEMES = ['dark', 'light', 'clear'];
const DEFAULT_WIDTH = 480;
const MIN_WIDTH = 240;
const MAX_WIDTH = 1920;

/** Reads the overlay options from the URL. Invalid values fall back to the defaults. */
export function readOptions(search) {
  const query = new URLSearchParams(search);
  const width = Number(query.get('width'));
  const accent = query.get('accent') ?? '';

  return {
    theme: THEMES.includes(query.get('theme')) ? query.get('theme') : 'dark',
    accent: /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(accent) ? `#${accent}` : null,
    width: width >= MIN_WIDTH && width <= MAX_WIDTH ? width : DEFAULT_WIDTH,
    cover: query.get('cover') !== 'off',
    progress: query.get('progress') !== 'off',
    album: query.get('album') === 'on',
  };
}

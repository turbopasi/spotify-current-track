import { readOptions } from './options.js';

const UPDATE_INTERVAL_MS = 1_000;
const SCROLL_PIXELS_PER_SECOND = 30;
const SCROLL_PAUSE_SECONDS = 4;

const options = readOptions(location.search);
const element = (id) => document.getElementById(id);

function applyOptions() {
  const root = document.documentElement;
  root.dataset.theme = options.theme;
  root.style.setProperty('--width', `${options.width}px`);
  if (options.accent) root.style.setProperty('--accent', options.accent);
  document.querySelector('.bar').hidden = !options.progress;
  element('time').hidden = !options.progress;
}

async function update() {
  try {
    const response = await fetch('/now-playing');
    render(await response.json());
  } catch {
    render(null); // The app was closed.
  }
  setTimeout(update, UPDATE_INTERVAL_MS);
}

function render(track) {
  // The old content stays in place while the card fades out.
  element('card').classList.toggle('visible', Boolean(track));
  if (!track) return;

  // The cover comes first because it changes the space for the texts.
  showCover(track.coverUrl);
  setLine(element('song'), track.song);
  setLine(element('artist'), describeArtist(track));
  element('time').textContent = `${formatTime(track.progressMs)} / ${formatTime(track.durationMs)}`;
  element('progress').style.width = `${(track.progressMs / track.durationMs) * 100}%`;
}

function showCover(url) {
  const cover = element('cover');
  cover.hidden = !options.cover || !url;
  if (!cover.hidden && cover.src !== url) cover.src = url;
}

// Podcasts have the same name for both, which should not appear twice.
function describeArtist({ artist, album }) {
  return options.album && album && album !== artist ? `${artist} · ${album}` : artist;
}

/** Shows a text and lets it scroll if it does not fit. */
function setLine(line, text) {
  const content = line.firstElementChild;
  if (content.textContent === text) return; // Changing it would restart the animation.
  content.textContent = text;

  const overflow = content.offsetWidth - line.clientWidth;
  line.classList.toggle('scrolling', overflow > 0);
  line.style.setProperty('--scroll-distance', `${-overflow}px`);
  const seconds = overflow / SCROLL_PIXELS_PER_SECOND + SCROLL_PAUSE_SECONDS;
  line.style.setProperty('--scroll-time', `${seconds}s`);
}

function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${Math.floor(totalSeconds / 60)}:${seconds}`;
}

applyOptions();
update();

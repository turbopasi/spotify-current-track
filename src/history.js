import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

/** Writes every played track to a list. Each start of the app begins a new file. */
export function createHistory(directory, startedAt = new Date()) {
  if (!directory) return { async add() {} };

  const time = formatClock(startedAt).replaceAll(':', '-');
  const file = path.join(directory, `${formatDate(startedAt)}_${time}.txt`);
  let lastId = null;

  return {
    async add({ id, song, artist }) {
      if (id === lastId) return;
      await mkdir(directory, { recursive: true });
      await appendFile(file, `${formatClock(new Date())}  ${song} - ${artist}\n`);
      lastId = id;
    },
  };
}

function formatDate(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(pad).join('-');
}

function formatClock(date) {
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':');
}

function pad(number) {
  return String(number).padStart(2, '0');
}

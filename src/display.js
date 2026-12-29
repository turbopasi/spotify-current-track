import { formatTrack } from './format.js';

const LOGIN_WARNING_DAYS = 14;

/** Creates a function that brings the text file and the console up to date. */
export function createDisplay({ config, nowPlaying, auth, writeOutput, show }) {
  let problem = null;
  let lastText = null;

  return {
    setProblem(message, { needsLogin = false } = {}) {
      problem = message && { message, needsLogin };
    },

    async refresh() {
      const track = nowPlaying.get();
      const text = track ? formatTrack(track, config.textFormat) : config.idleText;
      const lines = track
        ? ['Currently playing:', text]
        : ['Looks like you are not playing anything at the moment.'];

      try {
        if (text !== lastText) await writeOutput(text);
        lastText = text;
      } catch (error) {
        lines.push('', `Could not write the text file: ${error.message}`);
      }

      if (problem?.needsLogin) {
        lines.splice(0, 2, problem.message, `Open ${config.loginUrl} in your browser.`);
      } else if (problem) {
        lines.push('', problem.message);
      }

      const daysLeft = auth.daysLeft();
      if (daysLeft !== null && daysLeft <= LOGIN_WARNING_DAYS) {
        lines.push('', `Your login expires in ${daysLeft} days. Renew it: ${config.loginUrl}`);
      }
      show([...lines, '', `Overlay: ${config.overlayUrl}`]);
    },
  };
}

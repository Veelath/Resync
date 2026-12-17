/** What Resy says while a scan runs: a new line every few seconds, so the wait feels less long. */
export const RESY_LINES = [
  'Please wait a little longer, I’m still processing everything!',
  'I’m reading your sections to see if they agree with each other.',
  'Good research takes a moment. So do I!',
  'Stretch your arms while I work. I’ll keep reading.',
  'Your citations are on my list too!',
  'No need to stare at the bar. I’ve got this!',
];

export function resyLine(elapsedMs: number, progress: number, sending: boolean, paused: boolean): string {
  if (sending) return 'Hi, I’m Resy! Send me your paper and please keep this page open.';
  if (paused) return 'Oops, I lost the server for a moment. Trying again!';
  const lines = progress >= 50 ? [...RESY_LINES, 'We’re past the halfway mark!'] : RESY_LINES;
  return lines[Math.floor(Math.max(0, elapsedMs) / 6000) % lines.length];
}

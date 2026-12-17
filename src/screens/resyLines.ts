/** What Resy says while a scan runs (design "Analyzing manuscript, with Resy"): a new line every few seconds, so the wait
 *  feels less long. */
export const RESY_LINES = [
  'Patience, young researcher. Good reports take a moment.',
  'Reading every. single. word. Please hold.',
  'Hang tight. I read faster than your adviser, promise.',
  'Checking if your Objectives and Conclusion are still on speaking terms.',
  'Counting your citations. No judging. Okay, a little judging.',
  'Your Introduction made promises. I’m checking if it kept them.',
  'I think I saw a comma doing something suspicious…',
  'Asking your Recommendation what it meant by that.',
  'Proofreading at the speed of a caffeinated librarian.',
  'Wait patiently, greatness takes a few seconds. ✨',
  'Still here! Just untangling Chapter 3.',
];
/** Said only when the scan is well along, so they are never untrue. */
export const RESY_LATE_LINES = [
  'Breathe in… breathe out… your report is almost ready.',
  'Almost there!',
];
const LINE_MS = 3200;

export function resyLine(elapsedMs: number, progress: number, sending: boolean, paused: boolean): string {
  if (sending) return 'Hi, I’m Resy! Send me your paper and please keep this page open.';
  if (paused) return 'Oops, I lost the server for a moment. Trying again!';
  const lines = progress >= 75 ? [...RESY_LINES, ...RESY_LATE_LINES] : RESY_LINES;
  return lines[Math.floor(Math.max(0, elapsedMs) / LINE_MS) % lines.length];
}

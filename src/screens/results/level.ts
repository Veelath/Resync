// The levels of the score card design: Strong 90, Excellent 95, Perfect 100. The names are presentation only; the score itself
// is unchanged. Below 90 the two older names stay.
export const LEVELS = [{ name: 'Strong', at: 90 }, { name: 'Excellent', at: 95 }, { name: 'Perfect', at: 100 }] as const;
export const TRACK_START = 0;

export const levelName = (score: number): string => [...LEVELS].reverse().find(level => score >= level.at)?.name ?? (score >= 70 ? 'Solid' : 'Needs revision');

/** How far along the track the score is, in percent. It starts at 0; the levels (90 to 100) get the second half of the bar so
 *  their markers stay readable, which means the bar is not drawn to one scale. */
export const trackPercent = (score: number): number => {
  const first = LEVELS[0].at;
  return Math.max(0, Math.min(100, score < first ? score / first * 50 : 50 + (score - first) / (100 - first) * 50));
};

const points = (count: number) => `${count} ${count === 1 ? 'point' : 'points'}`;

/** "6 points to Perfect. 1 point from Excellent." */
export function nextGoal(score: number): string {
  if (score >= 100) return 'Max level! Perfectly aligned.';
  const next = LEVELS.find(level => score < level.at)!;
  const toPerfect = `${points(100 - score)} to Perfect.`;
  return next.at === 100 ? toPerfect : `${toPerfect} ${points(next.at - score)} from ${next.name}.`;
}

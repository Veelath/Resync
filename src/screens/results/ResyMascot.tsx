/** Resy, the Resync mascot, as drawn in the score card design (decoration only). */
export type Mood = 'sad' | 'happy' | 'joyful';
/** Below 90 Resy is sad, 90 to 94 happy, 95 and up the happiest. With no score Resy just smiles. */
export const moodFor = (score?: number): Mood => score == null ? 'happy' : score >= 95 ? 'joyful' : score >= 90 ? 'happy' : 'sad';

export function ResyMascot({ width = 84, score }: { width?: number; score?: number }) {
  const mood = moodFor(score);
  return (
    <svg data-mood={mood} className="masc bob" width={width} height={width * 1.25} viewBox="0 0 120 150" aria-hidden="true">
    <path d="M47 128 L45 141" stroke="#2B25C8" strokeWidth="4" strokeLinecap="round"/><path d="M73 128 L75 141" stroke="#2B25C8" strokeWidth="4" strokeLinecap="round"/><ellipse cx="42" cy="143" rx="8" ry="4.5" fill="#2B25C8"/><ellipse cx="78" cy="143" rx="8" ry="4.5" fill="#2B25C8"/>
    <g className={mood === 'sad' ? undefined : 'wv'} transform={mood === 'sad' ? 'rotate(-55 24 80)' : undefined}><path d="M24 80 Q12 70 9 56" stroke="#2B25C8" strokeWidth="4" fill="none" strokeLinecap="round"/><circle cx="9" cy="54" r="6" fill="#fff" stroke="#2B25C8" strokeWidth="3.5"/></g><path d="M96 88 Q106 92 110 100" stroke="#2B25C8" strokeWidth="4" fill="none" strokeLinecap="round"/><g transform="rotate(-35 112 102)"><rect x="104" y="96" width="26" height="7" rx="2" fill="#FFC53D" stroke="#2B25C8" strokeWidth="2.5"/><path d="M130 96 l7 3.5 -7 3.5z" fill="#FFE2B8" stroke="#2B25C8" strokeWidth="2"/><rect x="101" y="96" width="5" height="7" rx="1.5" fill="#FF8FAB" stroke="#2B25C8" strokeWidth="2"/></g><circle cx="111" cy="101" r="6" fill="#fff" stroke="#2B25C8" strokeWidth="3.5"/>
    <path d="M30 30 h50 l20 20 v68 a12 12 0 0 1 -12 12 h-58 a12 12 0 0 1 -12 -12 v-76 a12 12 0 0 1 12 -12z" fill="#fff" stroke="#2B25C8" strokeWidth="4" strokeLinejoin="round"/>
    <path d="M80 30 v12 a8 8 0 0 0 8 8 h12" fill="#DCDAFF" stroke="#2B25C8" strokeWidth="4" strokeLinejoin="round"/>
    <path d="M58 30 q-2 -10 6 -14 q8 -4 12 4" stroke="#2B25C8" strokeWidth="4" fill="none" strokeLinecap="round"/><path d="M73 13 l5 8 -9 1z" fill="#2B25C8"/>
    {mood !== 'sad' && <><ellipse cx="37" cy="85" rx="6.5" ry="4" fill="#FF8FAB" opacity=".75"/><ellipse cx="83" cy="85" rx="6.5" ry="4" fill="#FF8FAB" opacity=".75"/></>}
    {mood === 'joyful'
      ? <path d="M40 74 q6 -9 12 0 M68 74 q6 -9 12 0" stroke="#14132B" strokeWidth="3.5" fill="none" strokeLinecap="round"/>
      : <><ellipse cx="46" cy="72" rx="4" ry="5.5" fill="#14132B"/><ellipse cx="74" cy="72" rx="4" ry="5.5" fill="#14132B"/><circle cx="47.5" cy="70" r="1.6" fill="#fff"/><circle cx="75.5" cy="70" r="1.6" fill="#fff"/></>}
    {mood === 'sad' && <><path d="M39 63 l12 -5 M81 63 l-12 -5" stroke="#14132B" strokeWidth="3" strokeLinecap="round"/><path d="M80 80 q5 8 0 10 q-5 -2 0 -10z" fill="#8FB8F5"/></>}
    {mood === 'joyful'
      ? <path d="M48 82 q12 18 24 0 z" fill="#14132B" stroke="#14132B" strokeWidth="3" strokeLinejoin="round"/>
      : <path d={mood === 'sad' ? 'M52 92 q8 -9 16 0' : 'M53 84 q7 7 14 0'} stroke="#14132B" strokeWidth="3.5" fill="none" strokeLinecap="round"/>}
    <path d="M40 106 h40 M40 115 h26" stroke="#DCDAFF" strokeWidth="4" strokeLinecap="round"/></svg>
  );
}

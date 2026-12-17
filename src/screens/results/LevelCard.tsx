// The score as a level badge with a track of goals (design "B. Level Up"). It only draws the score it is given.
import { LEVELS, TRACK_START, levelName, trackPercent } from './level';
import { ResyMascot } from './ResyMascot';

const ICONS = [
  'M5 21V4M5 4h11l-2 4 2 4H5',
  'M12 3.5l2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.9l6-.9z',
  'M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8',
];
const CONFETTI = [[9, '#E3C27A', -29], [22, '#A9C1F5', 18], [35, '#9CC9B5', -12], [48, '#D9B3C4', 26], [61, '#A9C1F5', -22], [74, '#E3C27A', 14], [86, '#9CC9B5', -16]] as const;

export function LevelCard({ score, noScore, provisional }: { score: number; noScore: boolean; provisional: boolean }) {
  return (
    <div className="rp-level">
      {!noScore && score >= 100 && CONFETTI.map(([left, color, drift], index) => <span key={left} aria-hidden="true" className="rp-confetti"
        style={{ left: `${left}%`, background: color, animationDelay: `${index * 0.18}s`, ['--dx' as string]: `${drift}px` }} />)}
      <div className="rp-level-top">
        <div className="rp-shield">{noScore ? '–' : score}</div>
        <div className="rp-level-text">
          {provisional && <span className="rp-badge">Provisional</span>}
          {noScore && <span className="rp-level-label">OVERALL SCORE</span>}
          <span className="rp-level-name">{noScore ? 'No score' : levelName(score)}</span>
          {noScore && <span className="rp-level-goal">Not every pairing could be checked.</span>}
        </div>
      </div>
      <div className="rp-mascot"><ResyMascot score={noScore ? undefined : score} /></div>
      {!noScore && <div className="rp-track" aria-hidden="true">
        <i style={{ width: `${trackPercent(score)}%` }} />
        {LEVELS.map((level, index) => <span key={level.name} className={`rp-mark ${score >= level.at ? 'is-done' : ''}`} style={{ left: `${trackPercent(level.at)}%` }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[index]} /></svg>
          <span>{level.name}<br />{level.at}</span>
        </span>)}
        <b>{TRACK_START}</b>
      </div>}
    </div>
  );
}

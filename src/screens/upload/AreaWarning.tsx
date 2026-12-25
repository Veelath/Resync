import type { AreaGap } from '../../lib/areaCheck';

/** The pre-scan notice: which score areas have nothing to compare, with one button that adds the recommended sections. */
export function AreaWarning({ gaps, recommended, onAdd, disabled }: { gaps: AreaGap[]; recommended: string[]; onAdd: (names: string[]) => void; disabled?: boolean }) {
  if (!gaps.length) return null;
  return <div className="uf-areas" role="status" data-testid="area-warning">
    {recommended.length
      ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {recommended.map(name => <button key={name} type="button" className="uf-areas-add" disabled={disabled} onClick={() => onAdd([name])}>+ Add <span>{name}</span></button>)}
        </div>
      // No single addition helps: say what each area is missing.
      : gaps.map(gap => <p key={gap.key}>{gap.need}</p>)}
  </div>;
}

import type { AreaGap } from '../../lib/areaCheck';

/** The pre-scan notice: which score areas have nothing to compare, with one button that adds the recommended sections. */
export function AreaWarning({ gaps, recommended, onAdd, disabled }: { gaps: AreaGap[]; recommended: string[]; onAdd: (names: string[]) => void; disabled?: boolean }) {
  if (!gaps.length) return null;
  const areas = gaps.map(gap => gap.label).join(', ');
  return <div className="uf-areas" role="status" data-testid="area-warning">
    <p><b>Not checkable yet:</b> {areas}</p>
    {recommended.length
      ? <button type="button" className="uf-areas-add" disabled={disabled} onClick={() => onAdd(recommended)}>+ Add <span>{recommended.join(', ')}</span></button>
      // No single addition helps: say what each area is missing.
      : gaps.map(gap => <p key={gap.key}>{gap.need}</p>)}
  </div>;
}

import type { V7ScanResponse } from '../../services/v7Result';
import React from 'react';
import { LockKeyhole } from 'lucide-react';
import { matchedRecommendations, recommendationRanges } from './highlights';
import { inconsistencyTone, severityOf, severityTones } from './RecommendationsList';
import { hasTableHeader, isListLine, isSubheading, leadLabel, manuscriptBlocks, sectionHeading } from '../../lib/manuscriptBlocks';
import './manuscript.css';

export function AlignmentLegend() {
  return <div className="text-sm text-[#4b5563]">
    <ul className="flex flex-wrap gap-x-6 gap-y-1">
      {Object.entries(severityTones).map(([label, tone]) => <li key={label} className="flex items-center gap-2">
        <span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: tone.background, borderBottom: `2px solid ${tone.border}` }} aria-hidden="true" />
        <span><strong className="font-semibold text-[#0b0f3d]">{label}:</strong> {tone.description}</span>
      </li>)}
      <li className="flex items-center gap-2"><span className="size-3 shrink-0 rounded-sm" style={{ backgroundColor: inconsistencyTone.background, borderBottom: `2px solid ${inconsistencyTone.border}` }} aria-hidden="true" /><span><strong className="font-semibold text-[#0b0f3d]">Inconsistency:</strong> {inconsistencyTone.description}</span></li>
    </ul>
    <p className="mt-2">Click a highlighted recommendation passage to see its suggested revision.</p>
  </div>;
}

function PaperHeading({ name }: { name: string }) {
  const chapter = name.match(/^(chapter\s+(?:[ivxlcdm]+|\d+))\b[\s:.-]*(.*)$/i);
  return <h2 tabIndex={-1} className="manuscript-heading">{chapter ? <><span className="block">{chapter[1]}</span>{chapter[2] && <span className="block">{chapter[2]}</span>}</> : name}</h2>;
}

/** A table of the paper, drawn as rows and columns. A row that repeats one longer text in every column was a single merged cell. */
function PaperTable({ rows }: { rows: string[][]; key?: number }) {
  if (!rows.some(row => row.some(cell => cell.trim()))) return null;
  const header = hasTableHeader(rows);
  return <div className="manuscript-table-wrap"><table className="manuscript-table"><tbody>
    {rows.map((row, rowIndex) => {
      const merged = row.length > 1 && row[0].length > 12 && row.every(cell => cell === row[0]);
      const Cell = header && rowIndex === 0 ? 'th' : 'td';
      return <tr key={rowIndex}>{(merged ? row.slice(0, 1) : row).map((cell, column) => <Cell key={column} colSpan={merged ? row.length : undefined}>{cell}</Cell>)}</tr>;
    })}
  </tbody></table></div>;
}

export function ManuscriptSections({ result, onHighlight, locked, unlockControl, revealed }: { result: V7ScanResponse; onHighlight?: (id: string, pair: number) => void; locked?: boolean; unlockControl?: React.ReactNode; revealed?: boolean }) {
  const linked = matchedRecommendations(result.manuscript_sections ?? [], result.recommendations);
  const withheld = result.manuscript_sections?.slice(1) ?? [];
  const fallback = { heading: 'The manuscript continues', paragraphs: Array(3).fill('Quiet lines continue across the page. Soft words fill this space while the full report waits to be opened. '.repeat(4)) };
  return <div className="manuscript-body keep-light">
    {result.manuscript_sections?.slice(0, locked ? 1 : undefined).map((section, index) => {
      const text = section.text ?? '';
      const ranges = recommendationRanges(section, linked);
      return <section key={`${index}-${section.name}`} data-section-index={index} className={`scroll-mt-6 ${revealed && index > 0 ? 'report-reveal' : ''}`}>
        <PaperHeading name={sectionHeading(section)} />
        {section.text != null && (() => {
          const renderLine = (match: RegExpMatchArray, base = 0) => {
            const start = base + match.index!;
            const end = start + match[0].length;
            const pieces: React.ReactNode[] = [];
            let cursor = start;
            const inLine = ranges.filter(item => item.start >= start && item.end <= end);
            const label = leadLabel(text.slice(start, end));
            if (label && !inLine.some(item => item.start < start + label.length)) {   // "Design:" in bold, unless a highlight starts inside it
              pieces.push(<strong key="label" className="manuscript-label">{label}</strong>);
              cursor = start + label.length;
            }
            for (const range of inLine) {
              const pair = result.manuscript_flow.find(item => item.order === range.pair);
              const severity = pair ? severityOf(pair, true) : 'Moderate';
              const tone = severityTones[severity && severity !== 'None' ? severity : 'Moderate'];
              pieces.push(text.slice(cursor, range.start));
              pieces.push(<button key={`${range.pair}-${range.id}`} id={`highlight-${range.pair}-${range.id}`} type="button" onClick={() => onHighlight?.(range.id, range.pair)}
                aria-label={`Show recommendation for: ${text.slice(range.start, range.end)}`}
                className="manuscript-highlight" style={{ backgroundColor: '#fff2a8', color: tone.ink, textDecorationColor: tone.border }}>{text.slice(range.start, range.end)}</button>);
              cursor = range.end;
            }
            pieces.push(text.slice(cursor, end));
            return pieces;
          };
          const renderParagraphs = (body: string, base: number) => {
          const lines = [...body.matchAll(/[^\r\n]+/g)];
          const rendered: React.ReactNode[] = [];
          for (let line = 0; line < lines.length;) {
            const cells = lines[line][0].split(' | ');
            let tableEnd = line;
            if (cells.length > 1) while (tableEnd < lines.length && lines[tableEnd][0].split(' | ').length === cells.length && (tableEnd === line || lines[tableEnd].index! - (lines[tableEnd - 1].index! + lines[tableEnd - 1][0].length) <= 2)) tableEnd++;
            if (tableEnd - line >= 2) {   // a report without table data: the rows are the "a | b" lines of its text
              rendered.push(<PaperTable key={line} rows={lines.slice(line, tableEnd).map(item => item[0].trim().split(' | '))} />);
              line = tableEnd;
              continue;
            }
            let end = line;
            while (end < lines.length && lines[end][0].trim().length > 0 && lines[end][0].trim().length <= 60 &&
              !/[.!?;:]$/.test(lines[end][0].trim()) &&
              (end === line || lines[end].index! - (lines[end - 1].index! + lines[end - 1][0].length) <= 2)) end++;
            if (end - line >= 3) {
              const shown = lines.slice(line, end).map(item => item[0].trim());
              const isTitle = shown.every(text => /[A-Z]/.test(text) && text === text.toUpperCase());   // a title page block: all capitals
              rendered.push(<div key={line} className={isTitle ? 'manuscript-compact-block manuscript-title-block' : 'manuscript-compact-block'}>{lines.slice(line, end).map((item, offset) => <p key={line + offset}>{base < 0 ? item[0] : renderLine(item, base)}</p>)}</div>);
              line = end;
            } else {
              const raw = lines[line][0];
              const content = base < 0 ? raw : renderLine(lines[line], base);
              if (/@/.test(raw)) rendered.push(<p key={line} className="manuscript-contact">{content}</p>);
              else if (isListLine(raw)) rendered.push(<p key={line} className="manuscript-list">{content}</p>);
              else if (isSubheading(raw)) rendered.push(<h3 key={line} className="manuscript-subheading">{content}</h3>);
              else rendered.push(<p key={line}>{content}</p>);
              line++;
            }
          }
          return rendered;
          };
          const blocks = manuscriptBlocks(section);
          if (blocks === null) return renderParagraphs(text, 0);
          let cursor = 0;
          const locate = (value: string) => {
            const at = value ? text.indexOf(value, cursor) : -1;
            if (at >= 0) cursor = at + value.length;
            return at;
          };
          return blocks.map((block, blockIndex) => {
            if (block.type === 'paragraph') return <React.Fragment key={blockIndex}>{renderParagraphs(block.text, locate(block.text))}</React.Fragment>;
            return <PaperTable key={blockIndex} rows={block.rows} />;
          });
        })()}
      </section>;
    })}
    {locked && <div className="locked-manuscript relative -mx-5 overflow-clip px-5 sm:mx-0 sm:px-0">
      <p className="sr-only">The rest of the manuscript is locked. Unlock the full report to read it.</p>
      <div className="locked-manuscript-copy" aria-hidden="true">
        {(withheld.length ? withheld : [{ name: '', text: null }]).map((section, index) => {
          const placeholder = section.placeholder ?? fallback;
          return <section key={index}>
            <PaperHeading name={placeholder.heading} />
            <div>{placeholder.paragraphs.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}</div>
          </section>;
        })}
      </div>
      <div className="locked-manuscript-overlay">
        <div className="locked-manuscript-card w-full max-w-[360px] rounded-2xl border border-[#dfe5f5] bg-white p-5 text-center shadow-[0_16px_48px_#0b0f3d24] sm:p-6">
          <LockKeyhole className="mx-auto mb-3 size-6 text-[#0b0f3d]" aria-hidden="true" />
          <p className="mb-4 text-sm font-semibold text-[#0b0f3d]">{result.access?.locked_counts.sections} more sections, {result.access?.locked_counts.recommendations} {result.access?.locked_counts.recommendations === 1 ? 'recommendation' : 'recommendations'}, {result.access?.locked_counts.citations} {result.access?.locked_counts.citations === 1 ? 'citation' : 'citations'}</p>
          {unlockControl}
        </div>
      </div>
    </div>}
  </div>;
}

export function ManuscriptViewer({ result, reason }: { result: V7ScanResponse; reason?: string }) {
  const passages = [
    ...result.inconsistencies.filter(finding => finding.evidence_verified).flatMap(finding =>
      finding.evidence_quotes.map(quote => ({
        section: quote.section, text: quote.text,
        label: `Finding · ${finding.section_a} → ${finding.section_b}`,
      }))),
    ...result.manuscript_flow.flatMap(pair => [
      ...pair.culprit_sentences.section_a.map(culprit => ({ section: pair.section_a, text: culprit.sentence, label: `Pair · ${pair.section_a} → ${pair.section_b}` })),
      ...pair.culprit_sentences.section_b.map(culprit => ({ section: pair.section_b, text: culprit.sentence, label: `Pair · ${pair.section_a} → ${pair.section_b}` })),
    ]),
  ].filter(passage => passage.text.trim());
  const sections = result.sections_analyzed.map(name => ({ name, passages: passages.filter(passage => passage.section === name) }))
    .filter(section => section.passages.length);

  return <div className="space-y-6">
    <p className="text-sm text-gray-600">{/^https?:\/\/docs\.google\.com\//i.test(result.doc_url)
      ? reason === 'private' ? "The document is not shared with 'Anyone with the link can view', so only the passages the analysis refers to are shown."
        : "We couldn't load the document text right now, so only the passages the analysis refers to are shown."
      : "The full text of uploaded files isn't kept, so only the passages the analysis refers to are shown."}</p>
    {sections.length ? sections.map(section => <section key={section.name} className="border-t border-gray-100 pt-5 space-y-4">
      <h2 className="font-bold text-gray-900">{section.name}</h2>
      {section.passages.map((passage, index) => <div key={index} className="space-y-1">
        <p className="text-xs font-semibold text-gray-500">{passage.label}</p>
        <p className="font-serif text-sm sm:text-base leading-8 text-gray-800"><mark className="bg-rose-200 rounded px-0.5">{passage.text}</mark></p>
      </div>)}
    </section>) : <p className="text-sm text-gray-600">No passages were flagged in this manuscript.</p>}
  </div>;
}

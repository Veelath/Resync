import assert from 'node:assert/strict';
import test from 'node:test';
import { coverageReport, kindOf } from './coverage';
import type { LedgerRow, V7ScanResponse } from '../../services/v7Result';

const row = (order: number, result: string, kind: string, extra: object = {}) =>
  ({ order, section_a: 'Aim', section_b: `S${order}`, result, basis: { kind, sources: [] }, ...extra }) as unknown as LedgerRow;

test('a pairing is validated, a design rule or a cross-check', () => {
  assert.equal(kindOf(row(1, 'aligned', 'literature', { cross_check: false })), 'validated');
  assert.equal(kindOf(row(1, 'problem', 'design-decision', { cross_check: false })), 'rule');
  assert.equal(kindOf(row(1, 'aligned', 'design-decision'), { section_a: 'objectives', section_b: 'methodology' }), 'validated');
  assert.equal(kindOf(row(1, 'problem', 'design-decision', { cross_check: true })), 'cross');
  assert.equal(kindOf(row(1, 'outside_lists', 'design-decision')), 'cross');   // a report saved before cross-checks were marked
});

test('the coverage summary lists every section, excluded ones with their reason, and counts from the ledger', () => {
  const result = {
    manuscript_sections: [{ name: 'Aim', text: 'short' }],
    manuscript_flow: [],
    pairing: { excluded_sections: [{ name: 'References', reason: 'Reference list: its entries are checked in the citation audit.' }, { name: 'Matrix Cont’d', reason: 'Joined to "Aim": its text is read as part of it.' }, { name: 'Matrix Summary', reason: 'Joined to "Aim": its text is read as part of it.' }] },
    scoring: { ledger: [row(1, 'aligned', 'literature', { cross_check: false }), row(2, 'problem', 'design-decision', { cross_check: true, reviewed: true }),
      row(3, 'outside_lists', 'design-decision', { cross_check: true, reviewed: false })] },
  } as unknown as V7ScanResponse;
  const report = coverageReport(result);
  assert.deepEqual(report.sections.map(s => [s.name, s.status]), [['Aim', 'scanned'], ['Matrix Summary', 'scanned'], ['References', 'citations']]);
  assert.match(report.sections[0].note, /includes “Matrix Cont’d”/);
  assert.deepEqual([report.validated, report.rules, report.crossDone, report.crossNotDone, report.conflicts, report.notChecked], [1, 0, 1, 1, 1, 1]);
});

test('every section is listed in the order of the manuscript', () => {
  const read = (name: string) => ({ name, text: 'text' });
  const result = { manuscript_flow: [], scoring: { ledger: [] }, manuscript_sections: [read('terms'), read('theory'), read('studies'), read('method')],
    pairing: { excluded_sections: [{ name: 'references', reason: 'Reference list: x' },
      { name: 'literature', reason: 'Chapter heading: scanned through theory, studies.' },
      { name: 'matrix', reason: 'Joined to "studies": its text is read as part of it.' },
      { name: 'matrix notes', reason: 'Joined to "studies": its text is read as part of it.' }] } } as unknown as V7ScanResponse;
  assert.deepEqual(coverageReport(result).sections.map(section => section.name),
    ['terms', 'literature', 'theory', 'studies', 'matrix', 'matrix notes', 'method', 'references']);
});

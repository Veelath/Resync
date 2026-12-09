import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ObjectiveTraceBox } from './PairAnalysisTab';
import type { ObjectiveTrace } from '../../services/v7Result';

test('the objective trace says how many objectives are never answered', () => {
  const trace: ObjectiveTrace = { sections: { methods: ['methodology'], results: ['results'], conclusion: ['conclusion'] }, aims: [
    { kind: 'general', number: null, text: 'the relationship between leadership styles and learning engagement', section: 'objectives', terms: [], found: { methods: true, results: true, conclusion: true }, answered: true },
    { kind: 'specific', number: '1.3', text: 'marital status', section: 'objectives', terms: [], found: { methods: true, results: false, conclusion: false }, answered: false }] };
  const markup = renderToStaticMarkup(createElement(ObjectiveTraceBox, { trace, sections: [] }));
  assert.match(markup, /Objectives traced through your paper/);
  assert.match(markup, /1 objective is never answered/);
  assert.equal(renderToStaticMarkup(createElement(ObjectiveTraceBox, { trace: undefined, sections: [] })), '');   // older reports: nothing shown
});

test('with only some sections chosen, the trace does not claim the Results or the Conclusion answered every objective', () => {
  const trace: ObjectiveTrace = { sections: { methods: [], results: [], conclusion: [] }, aims: [
    { kind: 'general', number: null, text: 'the effect of guidance on confidence', section: 'objectives', terms: [], found: { methods: null, results: null, conclusion: null }, answered: null }] };
  const markup = renderToStaticMarkup(createElement(ObjectiveTraceBox, { trace, sections: [], chosenOnly: true }));
  assert.match(markup, /Nothing found missing in the sections you chose/);
  assert.doesNotMatch(markup, /answered in the Results or the Conclusion/);
});

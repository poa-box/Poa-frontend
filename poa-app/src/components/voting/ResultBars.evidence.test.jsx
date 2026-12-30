import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChakraProvider } from '@chakra-ui/react';
import { describe, expect, it } from 'vitest';
import { ResultBars } from '@/components/voting/ResultBars';
import { proposalTallyView } from '@/lib/voting/hostProjection';

const render = (options, props = {}) => renderToStaticMarkup(<ChakraProvider><ResultBars options={options} {...props} /></ChakraProvider>);
describe('vote total evidence display', () => {
  it('explains wholly unavailable totals once while keeping all choices', () => {
    const html = render(['North', 'South', 'West'].map(name => ({ name, tallyUnavailable: true })));
    expect(html.match(/Votes unavailable/g)).toHaveLength(1);
    for (const name of ['North', 'South', 'West']) expect(html).toContain(name);
    expect(html).not.toContain('>0%<');
  });

  it('retains precision for rounding drift and does not break a tie to force 100%', () => {
    const show = values => render(values.map((percentage, i) => ({ name: String(i), percentage, votes: 3 })));
    const ballot = show([39.6, 38.7, 21.7]);
    for (const value of ['39.6%', '38.7%', '21.7%']) expect(ballot).toContain(value);
    expect(ballot).not.toContain('Percentages are rounded.');
    const tied = show([100 / 3, 100 / 3, 100 / 3]);
    expect(tied.match(/33.3%/g)).toHaveLength(3);
    expect(tied).toContain('Percentages are rounded.');
    expect(show([0, 0])).not.toContain('Percentages are rounded.');
  });

  it('labels partial percentages and displays unavailable totals without inventing zero percent', () => {
    expect(render([{ name: 'Agree', percentage: 75, approximate: true, votes: 3 }])).toContain('~75%');
    const unknown = render([{ name: 'Agree', percentage: null, tallyUnavailable: true, votes: 0 }]);
    expect(unknown).toContain('Votes unavailable');
    expect(unknown).toContain('—');
    expect(unknown).not.toContain('>0%<');
  });

  it('keeps known counts and percentages independent and preserves genuine zeroes', () => {
    const html = render([
      { name: 'Count only', votes: 2 },
      { name: 'Percentage only', percentage: 75 },
      { name: 'Known zero', displayVotes: '0', percentage: 0 },
      { name: 'Fallback', displayVotes: ' ', votes: 1, percentage: '25' },
    ]);
    expect(html).toContain('>2 voters<');
    expect(html).toContain('>1 voter<');
    expect(html).toContain('>—<');
    expect(html).toContain('Votes unavailable');
    expect(html).toContain('>75%<');
    expect(html.match(/>0 voters</g)).toHaveLength(1);
    expect(html.match(/>0%</g)).toHaveLength(1);
  });

  it('omits malformed totals and bars, even when a stale count is present on an unavailable tally', () => {
    const rows = [undefined, null, '', ' ', false, NaN, Infinity, -1, 'undefined'].map((value, i) => ({
      name: String(i), votes: value, displayVotes: value, percentage: value,
    }));
    const html = render([...rows, { name: 'Bad range', votes: 0.5, percentage: 101 },
      { name: 'Unavailable', votes: 4, percentage: 50, tallyUnavailable: true }]);
    expect(html.match(/Votes unavailable/g)).toHaveLength(1);
    expect(html).not.toMatch(/>\d+ voters?</);
    expect(html).not.toContain('style="width:');
    expect(html).not.toContain('>0%<');
  });

  it('distinguishes weighted results, voters per option and a personal split', () => {
    const split = { optionIndexes: [0, 1], optionWeights: [25, 75], classRawPowers: ['100', '0'] };
    const tally = proposalTallyView({ numOptions: 2, votes: [
      split, { optionIndexes: [0], optionWeights: [100], classRawPowers: ['0', '100'] },
    ] }, 'Hybrid', [{ slicePct: 60 }, { slicePct: 40 }]);
    const options = tally.scores.map((percentage, i) => ({
      name: String(i), percentage, votes: tally.voterCounts[i], displayVotes: String(tally.voterCounts[i]),
    }));
    const html = render(options, { userIndexes: split.optionIndexes, userWeights: split.optionWeights });
    expect(html).toMatch(/25% of your vote.*2 voters.*55%/);
    expect(html).toMatch(/75% of your vote.*1 voter.*45%/);
    const unavailable = render(options.map(option => ({ ...option, tallyUnavailable: true })),
      { userIndexes: split.optionIndexes, userWeights: split.optionWeights });
    expect(unavailable).toContain('25% of your vote');
    expect(unavailable).toContain('75% of your vote');
    expect(unavailable).not.toContain('>55%<');
    expect(unavailable).not.toContain('>2 voters<');
  });

  it('previews a known zero ahead of missing data while respecting the recorded winner', () => {
    const rows = [{ name: 'Unknown' }, { name: 'Known', votes: 0, percentage: 0 }];
    expect(render(rows, { maxRows: 1 })).toContain('>Known<');
    expect(render(rows, { maxRows: 1, winningIndex: 0, winnerConfirmed: true })).toContain('>Unknown<');
  });
});

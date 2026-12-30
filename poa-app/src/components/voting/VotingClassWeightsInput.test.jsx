import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { resolveTokenLabel } from '@/util/tokenLabel';
import VotingClassWeightsInput, { redistributeWeights } from '@/components/voting/VotingClassWeightsInput';

const po = vi.hoisted(() => ({ participationTokenAddress: '0xa1' }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => po }));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());

const classes = [
  { classIndex: 2, strategy: 'DIRECT', slicePct: 80 },
  { classIndex: 4, strategy: 'PARTICIPATION', slicePct: 20, asset: '0xA1' },
];
const render = (value) => renderToStaticMarkup(
  <VotingClassWeightsInput currentClasses={classes} value={value} onChange={vi.fn()} />
);

describe('voting power split', () => {
  it.each([
    [undefined, 'UNIT', 'Shares'],
    [false, 'UNIT', 'Shares'],
    [true, 'MiXeD', 'MiXeD'],
    [true, ' ', 'Shares'],
  ])('explains the split for useTokenSymbol=%s and symbol "%s"', (useTokenSymbol, symbol, label) => {
    po.tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol });
    const html = render(classes);
    expect(html).toContain('One vote each');
    expect(html).toContain('Weighted by ' + label);
  });

  it('matches the previous split by class index even when the order changes', () => {
    const html = render([{ ...classes[1], slicePct: 21 }, { ...classes[0], slicePct: 79 }]);
    expect(html).toMatch(/20% →.*21%.*80% →.*79%/);
  });

  it('does not describe an external asset as organization Shares', () => {
    po.tokenLabel = 'Shares';
    const html = render([{ ...classes[1], asset: '0xb2', slicePct: 100 }]);
    expect(html).toContain('Weighted by balance');
    expect(html).not.toContain('Weighted by Shares');
  });
});

describe('voting group sliders', () => {
  it.each([
    [[80, 20], 55, [55, 45]],
    [[25, 25, 25, 25], 99, [97, 1, 1, 1]],
    [[10, 85, 3, 1, 1], 95, [95, 2, 1, 1, 1]],
    [[100, 0, 0], 35, [35, 33, 32]],
  ])('redistributes %j when the first group moves to %i', (weights, requested, expected) => {
    const groups = weights.map((slicePct, classIndex) => ({ classIndex, slicePct }));
    expect(redistributeWeights(groups, 0, requested)).toEqual(expected.map((slicePct, classIndex) => ({ classIndex, slicePct })));
    expect(groups.map(group => group.slicePct)).toEqual(weights);
  });
});

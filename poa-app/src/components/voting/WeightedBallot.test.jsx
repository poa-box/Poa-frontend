import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { requireValidVoteWeights } from '@poa-box/core/governance/validation';
import { evenWeights, WeightedBallot, weightedPairs } from '@/components/voting/WeightedBallot';

describe('splitting a ballot', () => {
  it('allocates all points with at most one point of rounding between choices', () => {
    for (let count = 2; count <= 100; count++) {
      const { optionIndexes, optionWeights } = weightedPairs(evenWeights(count));
      expect(optionIndexes).toHaveLength(count);
      expect(Math.max(...optionWeights) - Math.min(...optionWeights)).toBeLessThanOrEqual(1);
      expect(() => requireValidVoteWeights(optionWeights, optionIndexes)).not.toThrow();
    }
    expect(weightedPairs(evenWeights(6)).optionWeights).toEqual([17, 17, 17, 17, 16, 16]);
  });

  it('omits zero allocations and preserves the option order', () => {
    expect(weightedPairs({ 4: 30, 1: 70, 2: 0 })).toEqual({ optionIndexes: [1, 4], optionWeights: [70, 30] });
  });

  it('names the controls, supports individual points and disables editing while voting', () => {
    const options = [{ name: 'First' }, { name: 'Second' }];
    const render = disabled => renderToStaticMarkup(<WeightedBallot options={options} value={{ 0: 99 }} disabled={disabled} />);
    const enabled = render(false);
    expect(enabled).toContain('aria-label="Allocate points to First"');
    expect(enabled).toContain('step="1"');
    expect(enabled).toContain('aria-label="Add remaining points to Second"');
    expect(render(true).match(/<(button|input)\b[^>]*>/g).every(s => s.includes('disabled'))).toBe(true);
  });
});

import { VOTING_STRATEGY } from '@/features/deployer/context/deployerReducer';
import { parseDecimalAmountToRaw } from '@poa-box/core/amounts';

export const isEqual = row => row.strategy === VOTING_STRATEGY.DIRECT;

export function weightBounds(classes, index) {
  const others = classes.filter((_, i) => i !== index);
  const available = others.reduce((left, row) => left - (row.locked ? row.slicePct : 1), 100);
  if (classes[index]?.locked) return [classes[index].slicePct, classes[index].slicePct];
  return [others.some(row => !row.locked) ? 1 : available, available];
}

// Allocate whole percentage points proportionally, reserving one for each remaining class.
export function redistribute(classes, fixedIndex = -1) {
  let left = 100;
  const flexible = [];
  const result = classes.map((row, i) => {
    if (row.locked || i === fixedIndex) left -= row.slicePct;
    else flexible.push(i);
    return { ...row };
  });
  let total = flexible.reduce((sum, i) => sum + classes[i].slicePct, 0);
  flexible.sort((a, b) => classes[a].slicePct - classes[b].slicePct);
  flexible.forEach((i, position) => {
    const remaining = flexible.length - position;
    const proportional = total ? left * classes[i].slicePct / total : left / remaining;
    const weight = Math.max(1, Math.min(left - remaining + 1, Math.round(proportional)));
    result[i].slicePct = weight;
    left -= weight;
    total -= classes[i].slicePct;
  });
  return result;
}

export function classConfig(classes) {
  const direct = classes.filter(isEqual);
  const equal = direct.reduce((sum, row) => sum + row.slicePct, 0);
  // The deployment adapter compares the first direct class with democracyWeight
  // for two-class drafts and rebuilds mismatched drafts from the simple slider.
  return {
    classes,
    mode: equal === 100 ? 'DIRECT' : 'HYBRID',
    democracyWeight: classes.length === 2 && direct.length === 2 ? direct[0].slicePct : equal,
    participationWeight: 100 - equal,
    quadraticEnabled: classes.some(row => !isEqual(row) && row.quadratic),
  };
}

// 100, 25 and 25 are perfect squares, so the ratios stay exact for square-root voting.
// VotingMath.pickWinnerNSlices truncates each contribution to four decimal places.
export function sampleVote(classes, threshold, minimum) {
  const powers = [0, 0, 0];
  let yes = 0;
  let no = 0;
  for (const row of classes) {
    const min = typeof row.minBalance === 'number'
      ? row.minBalance : BigInt(parseDecimalAmountToRaw(row.minBalance || '0', 18));
    const weights = [100, 25, 25].map(balance => {
      if (isEqual(row)) return 1;
      if (typeof min === 'number' ? balance < min : BigInt(balance) * 10n ** 18n < min) return 0;
      return row.quadratic ? Math.sqrt(balance) : balance;
    });
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    if (!total) continue;
    const points = row.slicePct * 10000;
    yes += Math.floor(weights[0] * points / total);
    no += Math.floor((weights[1] + weights[2]) * points / total);
    weights.forEach((weight, i) => { powers[i] += weight * row.slicePct / total; });
  }
  const voters = powers.filter(Boolean).length;
  const outcome = !voters ? 'No eligible votes' : voters < minimum ? 'Too few voters'
    : yes === no ? 'Tie' : Math.max(yes, no) < threshold * 10000 ? 'Below the support threshold'
      : yes > no ? 'Yes wins' : 'No wins';
  return { yes: yes / 10000, no: no / 10000, powers, voters, outcome };
}

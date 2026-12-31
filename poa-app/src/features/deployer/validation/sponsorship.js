import { parseDecimalAmountToRaw } from '@poa-box/core/amounts';
import { validatePaymasterConfig } from '@/features/deployer/validation/schemas';

export const limits = [
  ['maxFeePerGas', 'Maximum fee per unit', 9],
  ['maxPriorityFeePerGas', 'Priority fee per unit', 9],
  ['maxCallGas', 'Action units', 0],
  ['maxVerificationGas', 'Verification units', 0],
  ['maxPreVerificationGas', 'Preparation units', 0],
];

export function sponsorshipIssue({ paymaster, roles }) {
  if (!paymaster.enabled) return '';
  const fields = [
    ['fundingAmountEth', 'Starting deposit', 18],
    ['budgetCapEth', 'Role spending cap', 18],
    ...limits,
  ];
  for (const [key, label, decimals] of fields) {
    try {
      const amount = BigInt(parseDecimalAmountToRaw(paymaster[key] || '0', decimals));
      const bits = key === 'budgetCapEth' ? 128n : decimals ? 256n : 32n;
      if (amount >= 2n ** bits) return `${label} is too large.`;
    } catch {
      return `Check ${label.toLowerCase()}. Enter a nonnegative ${decimals ? 'amount with up to ' + decimals + ' decimal places' : 'whole number'}.`;
    }
  }
  if (!validatePaymasterConfig(paymaster, roles.length).isValid || !Number.isFinite(Number(paymaster.budgetEpochValue))) {
    return 'Set both a role spending cap and a period of 1 hour to 365 days, or clear both fields. Check your operator role too.';
  }
  return '';
}

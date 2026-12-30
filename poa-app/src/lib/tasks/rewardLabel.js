import { requireRawUint } from '@poa-box/core/amounts';
import { formatTokenAmount } from '@/util/formatToken';

/** Prefer exact raw rewards for both task previews and lessons. Older rows have only a display value. */
export function rewardLabel({ payoutRaw, payout }) {
  if (payoutRaw == null) return payout ?? '—';
  let raw;
  try { raw = requireRawUint(payoutRaw); } catch { return '—'; }
  return formatTokenAmount(raw, 18, 18).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

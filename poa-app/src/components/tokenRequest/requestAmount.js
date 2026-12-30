import { formatExactAmount } from '@/util/formatToken';

// Other clients can request fractional amounts. Reviewers need to see exactly
// what they are approving, including a positive amount below one display unit.
export function requestAmount(raw) {
  const exact = formatExactAmount(raw);
  if (exact === '0' || exact.startsWith('-')) return null;
  return exact;
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { readDepositFunds } from '@/services/web3/domain/depositFunds';
import { parseTokenAmount } from '@/util/formatToken';

// TreasuryPage keys the form by session and destination. A detached form
// cannot proceed from an approval to a second action.
export function useDepositSubmission() {
  const submitting = useRef(false);
  useEffect(() => () => { submitting.current = false; }, []);
  return submitting;
}

export function useDepositFunds({ enabled, chainId, account, asset, spender }) {
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const scope = useMemo(() => enabled && account && chainId
    ? { chainId, account, asset, spender, attempt } : null, [enabled, chainId, account, asset, spender, attempt]);
  useEffect(() => {
    if (!scope) return;
    let active = true;
    readDepositFunds(scope).then(
      data => { if (active) setResult({ scope, ...data }); },
      () => { if (active) setResult({ scope, failed: true }); },
    );
    return () => { active = false; };
  }, [scope]);

  const current = scope && result?.scope === scope ? result : null;
  return {
    ...current,
    loading: !!scope && !current,
    retry: () => setAttempt(previous => previous + 1),
    approved: allowance => setResult(previous => previous?.scope === scope ? { ...previous, allowance } : previous),
  };
}

// A failed or pending read is never a confirmed zero balance.
export function depositAmount(amount, decimals, balance) {
  if (!amount || balance == null) return {};
  try {
    const raw = parseTokenAmount(amount, decimals);
    if (BigInt(raw) === 0n) return { error: 'Enter an amount greater than zero.' };
    if (BigInt(raw) > BigInt(balance)) return { error: 'Amount exceeds your balance.' };
    return { raw };
  } catch {
    return { error: `Use a positive number with up to ${decimals} decimal places.` };
  }
}

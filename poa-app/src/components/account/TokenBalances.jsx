import React from 'react';
import { Button, Image, Skeleton } from '@chakra-ui/react';
import { PiCoinVerticalBold } from 'react-icons/pi';
import { NETWORKS } from '@/config/networks';
import { formatTokenAmount } from '@/util/formatToken';
import { assetActionsAvailable, knownRawAmount } from '@/services/web3/domain/accountFinancialEvidence';
import styles from '@/features/application/pages/Account.module.css';

// Keep small, positive holdings distinct from zero without rounding up to a
// spendable amount. Raw balances stay untouched for transfer and cashout.
function displayBalance(token) {
  const raw = knownRawAmount(token.balance);
  if (raw === null) return 'Unavailable';
  const value = formatTokenAmount(raw, token.decimals, 6);
  if (BigInt(raw) > 0n && value === '0.000000') return '<0.000001';
  return value.replace(/(\.\d{2}\d*?)0+$/, '$1');
}

function TokenBalances({ balances = [], nativeBalances = {}, errors = [], coverage, isLoading, onRetry, onSend, onCashOut }) {
  const incomplete = coverage !== 'complete' || errors.length > 0;
  const needsFees = balances.some(token => knownRawAmount(nativeBalances[token.chainId]) === '0');
  const retry = onRetry && <Button variant="link" color="var(--commons-link)" size="sm" onClick={onRetry}>Refresh balances</Button>;
  return (
    <section>
      <div className={styles.heading}><h2>Balances</h2>{!isLoading && !incomplete && needsFees && retry}</div>
      {isLoading ? (
        <Skeleton height="65px" mt={4} borderRadius="lg" />
      ) : balances.length === 0 && !incomplete ? (
        <p className={styles.empty}>No balances found for transfers. Funds for network fees are separate.</p>
      ) : (
        <>
          {incomplete && <div className={styles.notice}>
            <p role="status">Some balances are unavailable. Refresh before continuing.</p>
            {retry}
          </div>}
          {balances.map((token) => {
            const nativeBalance = nativeBalances[token.chainId];
            const feeBalance = knownRawAmount(nativeBalance);
            const canAct = assetActionsAvailable({ token, nativeBalance, errors, coverage });
            const fallback = <PiCoinVerticalBold size={28} aria-hidden />;
            return (
              <div key={`${token.chainId}-${token.address}`} className={styles.asset}>
                <div className={styles.assetName}>
                  {token.logo ? <Image src={token.logo} alt="" boxSize="32px" borderRadius="full" fallback={fallback} /> : fallback}
                  <div>
                    <strong>{token.symbol}</strong>
                    <p>{[token.name, token.chainName].filter(Boolean).join(' · ')}</p>
                  </div>
                </div>
                <span className={styles.amount}>
                  {displayBalance(token)}
                </span>
                {feeBalance === null && <p>Network fee balance unavailable</p>}
                {feeBalance === '0' && <p>To continue, add {token.nativeCurrency?.symbol || 'funds'} for network fees.</p>}
                <div className={styles.actions}>
                  <Button size="sm" colorScheme="blue" variant="outline" isDisabled={!canAct}
                    onClick={() => { if (canAct) onSend(token); }}>Send</Button>
                  {onCashOut && token.symbol === 'USDC' && token.chainId === NETWORKS.arbitrum.chainId && (
                    <Button size="sm" colorScheme="green" variant="outline" isDisabled={!canAct}
                      onClick={() => { if (canAct) onCashOut(token); }}>Cash Out</Button>
                  )}
                </div>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}

export default TokenBalances;

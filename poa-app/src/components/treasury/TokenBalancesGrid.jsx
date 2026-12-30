import React from 'react';
import { Image, Skeleton, VStack } from '@chakra-ui/react';
import { FiAward, FiChevronRight, FiExternalLink } from 'react-icons/fi';
import { formatTokenAmount } from '@/util/formatToken';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { usePOContext } from '@/context/POContext';
import styles from '@/components/treasury/Treasury.module.css';

// Show the underlying quantity, not a second dollar figure truncated to cents.
function amount(value, token) {
  if (value == null) return 'Unavailable';
  const text = formatTokenAmount(value, token.decimals, 6);
  if (Number(text) === 0 && BigInt(value) > 0n) return '<0.000001';
  return text.replace(/(\.\d{2}\d*?)0+$/, '$1');
}
const visible = token => token.balance == null || BigInt(token.balance) > 0n;

function Holding({ token, pool, onFundBounties }) {
  const { logo, symbol, name, projectUrl, balance, committed, shortfall, isStable } = token;
  const fallback = <span className={styles.coin} aria-hidden>{symbol?.[0]}</span>;
  return (
    <div className={styles.asset}>
      <div className={styles.row}>
        <div className={styles.rowName}>
          {logo ? <Image src={logo} alt="" boxSize="32px" borderRadius="full" flexShrink={0} fallback={fallback} /> : fallback}
          <div>
            <span className={styles.rowTitle}>
              {symbol}
              {projectUrl && (
                <a href={projectUrl} target="_blank" rel="noopener noreferrer" aria-label={`${symbol} project site`}>
                  <FiExternalLink aria-hidden />
                </a>
              )}
            </span>
            <small>{name}{!isStable && !pool && ' · No dollar estimate'}</small>
          </div>
        </div>
        <span className={styles.purpose}>{pool ? 'Task rewards' : isStable ? 'Treasury funds' : 'Other assets'}</span>
        <span className={balance == null ? styles.unknown + ' ' + styles.quantity : styles.quantity}>
          {balance === '0' && isStable ? '0.00' : amount(balance, token)}
        </span>
      </div>
      {pool && committed == null && <div className={styles.poolAlert}>Task reward promises unavailable</div>}
      {pool && BigInt(shortfall || '0') > 0n && (
        <div className={styles.poolAlert}>
          <p>Open tasks promise {amount(committed, token)} {symbol}. The pool needs {amount(shortfall, token)} {symbol} more to cover them.</p>
          {onFundBounties && <button className={styles.link} type="button" onClick={onFundBounties}>Top up</button>}
        </div>
      )}
    </div>
  );
}

export default function TokenBalancesGrid({
  totalSupply, onPTClick, isLoading, isUnavailable, erc20Balances = [], bountyPool = [], onFundBounties,
}) {
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const holdings = erc20Balances.filter(visible).sort((a, b) => Number(b.isStable) - Number(a.isStable));
  // A pool with no cash still matters if live tasks promise a reward.
  const pools = bountyPool.filter(t => visible(t) || t.committed == null || BigInt(t.committed) > 0n);
  const supply = formatTokenAmount(totalSupply || '0', 18, 0);
  const showSupply = Number(supply) > 0;
  if (isLoading && !holdings.length && !pools.length) {
    return (
      <VStack py={3} spacing={3} align="stretch" aria-label="Loading holdings" role="status">
        <Skeleton height="48px" borderRadius="md" />
        <Skeleton height="48px" borderRadius="md" />
      </VStack>
    );
  }

  return (
    <>
      {isUnavailable ? <p className={styles.empty}>Treasury holdings are unavailable.</p> :
        !holdings.length && !pools.length && !showSupply && <p className={styles.empty}>Nothing in the treasury yet</p>}
      {holdings.map(t => <Holding key={t.address} token={t} />)}
      {pools.map(t => <Holding key={`pool-${t.address}`} token={t} pool onFundBounties={onFundBounties} />)}
      {showSupply && (
        <button type="button" onClick={onPTClick} className={styles.supply} aria-label={`${tokenLabel} participation details`}>
          <span className={styles.rowName}>
            <span className={styles.coin}><FiAward aria-hidden size={18} /></span>
            <span>
              <span className={styles.rowTitle}>{tokenLabel}<FiChevronRight aria-hidden /></span>
              <small>Earned by contributing</small>
            </span>
          </span>
          <span className={styles.purpose}>Participation</span>
          <span className={styles.quantity}>{supply}</span>
        </button>
      )}
    </>
  );
}

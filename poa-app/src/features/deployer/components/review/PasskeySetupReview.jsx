import { NETWORKS } from '@/config/networks';
import styles from '@/features/deployer/components/review/Review.module.css';

/** Keep the founder's initial deposit unless they explicitly choose to defer it. */
export function PasskeySetupReview({ passkey, chainId, paymaster, onDefer }) {
  if (!passkey?.accountAddress || chainId !== NETWORKS.gnosis.chainId) return null;
  if (paymaster?.enabled && Number(paymaster.fundingAmountEth) > 0) {
    return <>
      <p>Depositing {paymaster.fundingAmountEth} xDAI for member fees now means you also pay for setup.
        Fund later to see if Poa can cover setup.</p>
      <button type="button" className={styles.edit} onClick={onDefer}>Fund later</button>
    </>;
  }
  return <p>Poa may cover setup within its daily budget. Check the fee in the preview.</p>;
}

import React from 'react';
import { PiMedal } from 'react-icons/pi';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { useDeployer } from '@/features/deployer/context/DeployerContext';
import { validateRewardLimits } from '@/features/deployer/utils/rewardLimits';
import ToolToggle from '@/features/deployer/steps/ToolToggle';
import styles from './DecisionSettings.module.css';

export function RewardLimits() {
  const { state, actions } = useDeployer();
  const { features, organization } = state;
  const limits = features.rewardLimits;
  const label = resolveTokenLabel({ useTokenSymbol: organization.useTokenSymbol, symbol: organization.tokenSymbol });
  const update = value => actions.toggleFeature('rewardLimits', value);
  const errors = validateRewardLimits(state);
  const lastLimits = React.useRef(null);
  function toggle(enabled) {
    if (!enabled) lastLimits.current = limits;
    update(enabled ? (lastLimits.current || { epochCap: '', delegatedAwardCap: '', creatorRewardCap: '' }) : null);
  }
  function field(key, title) {
    return <label className={styles.field}>
      <span>{title} ({label})</span>
      <input className={styles.control} inputMode="decimal" value={limits[key] || ''}
        onChange={event => update({ ...limits, [key]: event.target.value })} />
    </label>;
  }

  return (
    <section>
      <ToolToggle icon={PiMedal} heading="Rewards for contributions" title={`Enable ${label} rewards at launch`}
        hint={limits ? `Members can earn ${label} from day one.` :
          `Starting tasks need ${label} rewards. Turning them on later takes a vote.`}
        enabled={!!limits} onChange={toggle} />
      {limits && <div className={`${styles.stack} ${styles.line}`}>
        <div className={styles.grid}>
          {field('epochCap', 'Total per seven days')}
          {field('delegatedAwardCap', 'Maximum per reward')}
          {(features.educationHubEnabled || !!limits.creatorRewardCap)
            && field('creatorRewardCap', 'Maximum per lesson')}
        </div>
        <p>Each reward must fit the seven-day total. {features.educationHubEnabled &&
          'A lesson limit lets creators offer rewards without a vote.'}</p>
      </div>}
      {errors.length > 0 && <p className={styles.warning} role="status">{errors[0]}</p>}
    </section>
  );
}

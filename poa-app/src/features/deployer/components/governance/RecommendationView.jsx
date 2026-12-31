import React, { useEffect, useMemo, useRef } from 'react';
import { PiScales, PiUsersThree } from 'react-icons/pi';
import { NavigationButtons } from '@/features/deployer/components/common';
import { applyVariationSettings } from '@/features/deployer/templates';
import { joiningRule, taskRules } from '@/features/deployer/utils/recommendationExplanations';
import { resolveTokenLabel } from '@/util/tokenLabel';
import styles from './Tailoring.module.css';

export function RecommendationView({ template, variationKey, existingDraft, organization, onConfirm, onBack }) {
  const config = useMemo(() => applyVariationSettings(template, variationKey, existingDraft),
    [template, variationKey, existingDraft]);
  const variation = template.variations[variationKey];
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus?.(); }, []);

  return (
    <div className={styles.root}>
      <p className={styles.label}>{template.name} · {variation.name}</p>
      <h1 tabIndex={-1} ref={heading}>Suggested voting rules</h1>
      <p className={styles.subhead}>{variation.reasoning}</p>
      <VotingSummary voting={config.voting} organization={organization} />
      {existingDraft && (
        <p className={styles.tip}>
          This replaces your voting weights and support thresholds. Minimum voters, roles and permissions stay the same.
        </p>
      )}
      <NavigationButtons showBack={false} secondaryAction={{ label: 'Edit answers', onClick: onBack }} onNext={onConfirm} nextLabel="Use these rules" />
      <TeamSummary config={config} existingDraft={existingDraft} />
    </div>
  );
}

export default RecommendationView;

export function VotingSummary({ voting, organization }) {
  const label = resolveTokenLabel({ useTokenSymbol: organization?.useTokenSymbol, symbol: organization?.tokenSymbol });
  return (
      <section className={styles.panel}>
        <h2><PiScales aria-hidden /> How proposals are decided</h2>
        <div className={styles.bar} aria-hidden>
          <span style={{ width: voting.democracyWeight + '%' }} />
        </div>
        <div className={styles.legend}>
          <span><strong>{voting.democracyWeight}%</strong> Equal votes</span>
          <span><strong>{voting.participationWeight}%</strong> Based on {label}</span>
        </div>
        <dl className={styles.rows}>
          <div><dt>Support needed to pass</dt><dd>{voting.hybridQuorum}%</dd></div>
          <div><dt>Minimum voters for proposals</dt><dd>{voting.hybridVoterQuorum || 'No minimum'}</dd></div>
          <div><dt>Minimum voters for polls</dt><dd>{voting.ddVoterQuorum || 'No minimum'}</dd></div>
        </dl>
        {voting.participationWeight > 0 && (
          <p>{voting.democracyWeight === voting.hybridQuorum
            ? `Until voters earn ${label}, everyone voting must agree to reach ${voting.hybridQuorum}%.`
            : `Before voters earn ${label}, proposals can reach up to ${voting.democracyWeight}% support.`}</p>
        )}
        <p>Polls count votes equally and need {voting.ddQuorum}% of votes cast. Ties have no winner.</p>
      </section>
  );
}

export function TeamSummary({ config, existingDraft }) {
  const { roles, permissions, features } = config;
  const eligible = indices => roles.filter((_, i) => indices?.includes(i)).map(role => role.name).join(', ') || 'None';
  return (
      <section className={styles.panel}>
        <h2><PiUsersThree aria-hidden /> {existingDraft ? 'Your current team' : 'Your starting team'}</h2>
        <h3>How people join</h3>
        <dl className={styles.rows}>
          {roles.map((role, i) => (
            <div key={role.id || i}>
              <dt>{role.name}</dt>
              <dd>{joiningRule(role, roles, permissions.quickJoinRoles?.includes(i))}</dd>
            </div>
          ))}
        </dl>
        <h3>Across the organization</h3>
        <dl className={styles.rows}>
          <div><dt>Create proposals</dt><dd>{eligible(permissions.hybridProposalCreatorRoles)}</dd></div>
          <div><dt>Vote on proposals</dt><dd>{roles.filter(role => role.canVote).map(role => role.name).join(', ') || 'None'}</dd></div>
          <div><dt>Create polls</dt><dd>{eligible(permissions.ddCreatorRoles)}</dd></div>
          <div><dt>Vote in polls</dt><dd>{eligible(permissions.ddVotingRoles)}</dd></div>
          <div><dt>Approve reward requests</dt><dd>{eligible(permissions.tokenApproverRoles)}</dd></div>
          {taskRules(config).map(([action, names]) => (
            <div key={action}><dt>{action}</dt><dd>{names}</dd></div>
          ))}
          <div><dt>Education hub</dt><dd>{features.educationHubEnabled ? 'On' : 'Off'}</dd></div>
        </dl>
        <p>Projects can have their own task rules.</p>
      </section>
  );
}

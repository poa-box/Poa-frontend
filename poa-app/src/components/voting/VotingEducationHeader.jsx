import React, { useId, useState } from 'react';
import { FiChevronDown, FiChevronUp } from 'react-icons/fi';
import { useVotingIntro } from '@/hooks/useVotingIntro';
import { useVotingPower } from '@/hooks/useVotingPower';
import { useRoleNames } from '@/hooks/useRoleNames';
import { useUserContext } from '@/context/UserContext';
import { usePOContext } from '@/context/POContext';
import { useVotingContext } from '@/context/VotingContext';
import { useTour } from '@/features/tour';
import { VotePowerReceipt } from '@/components/voting/VotePowerReceipt';
import { VotingIntroNudge } from '@/components/voting/VotingIntroNudge';
import { DecisionSummary, BindingPrinciple, activeWeights } from '@/components/voting/HowWeDecide';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import styles from '@/components/voting/Voting.module.css';

// Only show the arithmetic example for the model it actually describes.
// The people and amounts in this example are hypothetical, never an estimate
// based on the whole membership, which may include ineligible members.
function WeightExample({ membership, contribution }) {
  const equalPart = Number(membership.slicePct) / 5;
  const balancePart = Number(contribution.slicePct) / 10;
  return (
    <div className={styles.example}>
      <h3>Example · Ana’s vote</h3>
      <p>Suppose five people vote as members. Ana casts one of those votes and has 10% of
        the contribution weight cast{contribution.quadratic ? ' after square-root weighting' : ''}.</p>
      <dl className={styles.math}>
        <div><dt>Membership · 1 of 5 × {membership.slicePct}%</dt><dd>{equalPart.toFixed(1)}%</dd></div>
        <div><dt>Contributions · 10% × {contribution.slicePct}%</dt><dd>{balancePart.toFixed(1)}%</dd></div>
        <div><dt>Ana’s share of the decision</dt><dd>{(equalPart + balancePart).toFixed(1)}%</dd></div>
      </dl>
    </div>
  );
}

function VotingGroups({ classes, tokenLabel }) {
  const { getRoleNames } = useRoleNames();
  return classes.map((cls, index) => {
    const roles = cls.hatIds?.length ? getRoleNames(cls.hatIds).join(', ') : '';
    const balance = cls.ownBalance ? `your ${tokenLabel} balance` : 'the qualifying balance';
    const rule = cls.strategy === 'DIRECT' ? 'Each eligible voter counts equally.'
      : cls.strategy !== 'ERC20_BAL' ? 'Check the rules for this voting group.'
      : cls.quadratic ? `Weight is based on the square root of ${balance}.`
      : `Weight is proportional to ${balance}.`;
    return (
      <p key={cls.classIndex ?? index}>
        <strong>{cls.slicePct}%{roles && ` · ${roles}`}</strong> {rule}
      </p>
    );
  });
}

export function VotingEducationContent({ selectedTab, PTVoteType, summaryVisible = false }) {
  const { hasMemberRole, userData } = useUserContext();
  const { tokenLabel = DEFAULT_TOKEN_LABEL, participationTokenAddress } = usePOContext();
  const { votingClasses } = useVotingContext();
  const classes = activeWeights(votingClasses, participationTokenAddress);
  const direct = classes.find(cls => cls.strategy === 'DIRECT');
  const balance = classes.find(cls => cls.ownBalance);
  const mixed = classes.length === 2 && direct && balance;
  const otherGroups = classes.length > 0 && !mixed && (classes.length > 1 || (!direct && !balance));
  const pollOnly = selectedTab === 1 || PTVoteType === 'Direct Democracy';

  return (
    <div className={styles.details} data-tour="voting-hybrid-detail">
      {!pollOnly && PTVoteType === 'Hybrid' && (
        <>
          {classes.length > 1 && (
            <>
              <h3>How Blended voting works</h3>
              <p>You vote once. Your choice counts in each group you qualify for, and the weighted results are added together.</p>
            </>
          )}
          {!summaryVisible && <BindingPrinciple classes={classes} tokenLabel={tokenLabel} />}
          {otherGroups ? (
            <VotingGroups classes={classes} tokenLabel={tokenLabel} />
          ) : balance?.quadratic && (
            <p>With this weighting, four times the balance gives twice the influence in that portion.</p>
          )}
          {mixed && <WeightExample membership={direct} contribution={balance} />}
        </>
      )}
      {!pollOnly && PTVoteType === 'Participation' && (
        <p>Your {tokenLabel} balance determines your voting weight.
          {userData?.participationTokenBalance && ` You have ${userData.participationTokenBalance} ${tokenLabel}.`}</p>
      )}
      {pollOnly && !summaryVisible && <p>Each eligible member has one vote. The result tells the group where members stand.</p>}
      <h3>Taking part</h3>
      <p>Open a vote to check the choices, eligible roles and deadline. Your vote is public.</p>
      <h3>How a choice wins</h3>
      <p>Quorum is the minimum number of voters needed. The leading choice must also meet the support
        requirement in <a href="#our-rules" className={styles.inlineLink}>Our rules</a>. Anyone can count the votes after the deadline.</p>
      {!pollOnly && hasMemberRole && PTVoteType === 'Hybrid' && classes.length > 0 && (
        <>
          <h3>Your estimated weight</h3>
          <p>The actual result depends on who votes and the rules that apply to that decision.</p>
          <div className={styles.receipt}>
            <VotePowerReceipt variant="full" hideExplainer />
          </div>
        </>
      )}
    </div>
  );
}

/** Keep the essentials visible. Members can open the math and their own
 * breakdown without moving the list of votes on desktop. */
export default function VotingEducationHeader({ selectedTab, PTVoteType, modalOpen = false, voteGate }) {
  const { orgId } = usePOContext();
  const { totalSharePct } = useVotingPower();
  const { isAccountReady, userDataLoading, hasMemberRole } = useUserContext();
  const accountPending = isAccountReady === false || userDataLoading;
  const [expanded, setExpanded] = useState(false);
  const { currentStepDef, isActive: isTourActive } = useTour();
  const tourWantsDetail = isTourActive && currentStepDef?.id === 'voting-hybrid-detail';
  const showDetail = expanded || tourWantsDetail;
  const id = useId();
  const binding = voteGate?.hasBinding ?? (PTVoteType === 'Hybrid');
  const { nudge, dismiss, markLearned } = useVotingIntro(orgId, {
    suppressed: isTourActive || modalOpen || !binding,
  });

  function toggle() {
    if (!showDetail) markLearned();
    setExpanded(!showDetail);
  }

  return (
    <DecisionSummary voteGate={voteGate}>
      {binding && accountPending && <p role="status">Getting your voting details ready…</p>}
      {binding && !accountPending && hasMemberRole && totalSharePct != null && (
        <p>Your estimated weight on binding votes is <strong>{totalSharePct.toFixed(1)}%</strong>.</p>
      )}
      <VotingIntroNudge variant={showDetail ? null : nudge} onDismiss={dismiss}>
        <button
          type="button"
          className={styles.action}
          aria-controls={id}
          aria-expanded={showDetail}
          onClick={toggle}
        >
          {showDetail ? 'Hide explanation' : 'How it works'}
          {showDetail ? <FiChevronUp aria-hidden="true" /> : <FiChevronDown aria-hidden="true" />}
        </button>
      </VotingIntroNudge>
      <div id={id} hidden={!showDetail}>
        {showDetail && <VotingEducationContent selectedTab={selectedTab} PTVoteType={PTVoteType} summaryVisible />}
      </div>
    </DecisionSummary>
  );
}

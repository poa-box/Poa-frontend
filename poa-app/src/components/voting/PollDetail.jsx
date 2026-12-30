/**
 * PollDetail — ONE lifecycle-aware detail surface.
 *
 * Replaces pollModal.jsx AND CompletedPollModal.jsx. A single modal/bottom-sheet
 * that adapts its body to the poll lifecycle. The ballot stays visible through
 * signing and submission. Celebration and local results follow confirmation.
 *
 *   - Per-option tallies are hidden until the viewer has voted or the poll
 *     closed. Turnout (TurnoutMeter) is always visible; SupportMeter is
 *     post-vote/closed only.
 *   - "Blended voting" never "Hybrid" — copy comes from votingVocabulary.
 *
 * The voting type, copy link and close button stay reachable while the
 * proposal scrolls. A confirmation is required before counting.
 *
 * Props:
 *   poll               transformed proposal (from VotingContext)
 *   isOpen             bool
 *   onClose            () => void — caller strips ?poll via router.replace
 *   onVote             (contractAddress, proposalId, optionIndexes, weights, onStateChange) =>
 *                      Promise<{ success:boolean }> — use useVoteActions().
 *                      REQUIRED to render the ballot: without a callable
 *                      handler the modal is read-only, because a cast with
 *                      nowhere to go would celebrate a vote it never sent.
 *                      Only `success === true` confirms; see txOutcome.
 *   onFinalize         (contractAddress, proposalId, isHybrid, poll) =>
 *                      Promise<{ success:boolean }> — same contract as onVote:
 *                      the confirm dialog only closes on success.
 *   contractAddress    string — voting contract for this poll's type
 */

import { useWeb3ServicesContext } from '@/context/Web3ServicesContext';
import { useAuthorityEvidence } from '@/hooks/accessV2/useAuthorityEvidence';
import { apolloProtocolQuery } from '@/lib/graphql/coreQuery';
import { getNetworkByChainId } from '@/config/networks';
import { useMountedProposalDetail } from '@/hooks/useMountedProposalDetail';
import { useNow } from '@/hooks/useNow';
import { nowMs } from '@/util/deadlineUtils';
import { mountedProposalView } from '@/lib/voting/hostProjection';
import { requireRawUint } from '@poa-box/core/amounts';
import { useShareLink } from '@/hooks/useShareLink';
import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalBody,
  ModalHeader,
  ModalCloseButton,
  VStack,
  Text,
  Button,
  IconButton,
  Radio,
  RadioGroup,
  Tooltip,
  Switch,
  FormControl,
  FormLabel,
  useClipboard,
  AlertDialog,
  AlertDialogOverlay,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogBody,
  AlertDialogFooter,
  VisuallyHidden,
} from '@chakra-ui/react';
import { FiLink, FiCheck, FiLock, FiChevronDown, FiChevronUp, FiUsers } from 'react-icons/fi';
import { BallotMark, BindingPrinciple, activeWeights, WeightBar } from '@/components/voting/HowWeDecide';
import { commonsDialogProps, commonsChoiceGroupStyles, commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import styles from '@/components/voting/PollDetail.module.css';
import { useAuth } from '@/context/authState';
import { useUserContext } from '@/context/UserContext';
import { useVotingContext } from '@/context/VotingContext';
import { bindPowerEvidence, proposalRawPowerPreview } from '@/lib/voting/powerAdapter';
import { useRoleNames } from '@/hooks/useRoleNames';
import { useOrgName } from '@/hooks/useOrgName';
import { useActivationGate } from '@/hooks/accessV2/useActivationGate';
import { usePOContext } from '@/context/POContext';
import {
  displayName,
  ELIGIBILITY_LABEL,
  COMPLETED_ELIGIBILITY_LABEL,
  FINALIZE_VERB,
  FINALIZE_EXPLAINER,
  FINALIZE_CONFIRM_TITLE,
  FINALIZE_CONFIRM_BODY,
  YOU_VOTED_CHIP,
  BALLOT_PUBLIC_NOTE,
  RESTRICTION_PROVENANCE,
  FINALIZE_SUBQUORUM,
  earlyResultCaption,
  executionStatus,
  outcomeHeadline,
  confirmedWinningOption,
} from '@/config/votingVocabulary';
import { txConfirmed } from '@/lib/voting/txOutcome';
import { isTransactionCancellation, transactionMemberMessage } from '@/hooks/transactionNotificationLifecycle';
import { VotePowerReceipt } from './VotePowerReceipt';
import { TurnoutMeter } from './meters/TurnoutMeter';
import { SupportMeter } from './meters/SupportMeter';
import { ResultBars } from './ResultBars';
import { WeightedBallot, weightedPairs } from './WeightedBallot';
import { VoteCelebration } from './VoteCelebration';
import { VoterRoster } from './VoterRoster';
import {
  lifecycleVariant,
  turnoutInputs,
  leadingOption,
  hasEmptyTally,
  voterGroupLabel,
  relativeTime,
  shortDate,
  voterEligibility,
  computeVoterRoster,
} from './votingDisplay';

function eligibilityMessage({ waiting, signedIn, member, activation, verdict, canVote }) {
  if (waiting) return 'Checking your eligibility…';
  if (!signedIn) return 'Sign in to check your eligibility. Votes are public.';
  if (!member) return 'Only existing members can take part. Votes are public.';
  if (activation.blocked) return activation.message;
  if (verdict.indeterminate) return canVote ? 'Eligibility is checked when you cast your vote.' : 'Checking your eligibility…';
  if (verdict.eligible) return canVote ? "You're eligible ✓" : 'Voting is unavailable here.';
  if (verdict.reason === 'no_voting_hat') return "Your roles can't cast this vote.";
  if (verdict.reason === 'no_class_power') return 'You have no voting power under this proposal’s rules.';
  return 'You need one of the selected roles to vote.';
}

function TimeRemaining({ deadline }) {
  // Use the same 30s clock as the board. Only this label needs a ticking clock.
  useNow();
  return <strong>{relativeTime(deadline)}</strong>;
}

function VoteDates({ poll, deadline, windowClosed }) {
  const opened = shortDate(poll.startTimestamp);
  if (!opened && !deadline) return null;
  const end = deadline && new Date(deadline * 1000);
  const time = date => date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const sameDay = opened && opened === shortDate(deadline);
  return (
    <div className={styles.timeline}>
      {opened && <span>Opened {opened}{sameDay && `, ${time(new Date(Number(poll.startTimestamp) * 1000))}`}</span>}
      {end && (
        <span>
          {windowClosed ? 'Ended' : 'Closes'} {!sameDay && `${shortDate(deadline)}, `}{time(end)}
          {!windowClosed && <TimeRemaining deadline={deadline} />}
        </span>
      )}
    </div>
  );
}

// Measure line wrapping rather than guessing from the character count.
// Short descriptions should never end in a no-op "Show more" button.
function ProposalDescription({ text }) {
  // Payouts append a machine-readable reference to the saved description.
  // Keep both values available without altering the metadata used for claims.
  const payout = useMemo(() => text.match(/\sMerkle tree: ipfs:\/\/(Qm[1-9A-HJ-NP-Za-km-z]{44}) Root: (0x[\da-fA-F]{64})\s*$/), [text]);
  const ref = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || expanded) return undefined;
    const measure = () => setClipped(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [text, expanded]);
  return (
    <div>
      <p className={expanded ? styles.description : `${styles.description} ${styles.preview}`} ref={ref}>{payout ? text.slice(0, payout.index) : text}</p>
      {(clipped || expanded) && (
        <button type="button" className={styles.more} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? <>Show less <FiChevronUp aria-hidden /></> : <>Show more <FiChevronDown aria-hidden /></>}
        </button>
      )}
      {payout && (
        <details className={styles.rules}>
          <summary>Payout reference</summary>
          <dl className={styles.reference}>
            <dt>File ID</dt><dd>{payout[1]}</dd>
            <dt>Verification code</dt><dd>{payout[2]}</dd>
          </dl>
        </details>
      )}
    </div>
  );
}

/**
 * Copy-deep-link button — clipboards a link that re-opens THIS poll.
 *
 * Builds the URL from the poll id instead of snapshotting window.location:
 * opening a card fires a shallow `router.push` that writes ?poll= and then
 * opens the modal, and Next's push resolves asynchronously — so a mount-time
 * `window.location.href` read copied the bare board URL (no ?poll=), and never
 * refreshed when the user opened a different poll from the same page.
 *
 * origin + pathname still come from the live location so the deployed site's
 * trailing slash and any IPFS-gateway path prefix survive, and the link stays
 * on whichever surface the user copied from (/voting or /votes — both mount
 * usePollNavigation and resolve ?poll= against the same proposal arrays).
 */
function CopyLinkButton({ poll }) {
  const userDAO = useOrgName();
  const scope = usePOContext();
  const pathname = typeof window === 'undefined' ? '/voting/' : window.location.pathname;
  const href = useShareLink(pathname, { org: userDAO, poll: poll?.id }, scope);

  const { onCopy, hasCopied } = useClipboard(href);
  return (
    <Tooltip label={hasCopied ? 'Link copied' : 'Copy link'} placement="bottom" hasArrow bg="gray.700">
      <IconButton
        aria-label={hasCopied ? 'Link copied' : 'Copy link to this vote'}
        icon={hasCopied ? <FiCheck /> : <FiLink />}
        size="md"
        variant="ghost"
        color={hasCopied ? 'green.700' : 'var(--commons-muted)'}
        _hover={{ bg: 'blackAlpha.100', color: 'var(--commons-ink)' }}
        isDisabled={!href}
        onClick={onCopy}
      />
    </Tooltip>
  );
}

export function PollDetail({
  poll: feedPoll,
  isOpen,
  onClose,
  onVote,
  onFinalize,
  contractAddress,
}) {
  const { accountAddress, isAuthHydrated, isAuthenticated, isPasskeyUser, sessionGeneration } = useAuth();
  const mountedDetail = useMountedProposalDetail({ poll: feedPoll, isOpen, contractAddress });
  const poll = useMemo(() => mountedProposalView(feedPoll, mountedDetail,
    isAuthHydrated && isAuthenticated ? accountAddress : null),
  [feedPoll, mountedDetail, isAuthHydrated, isAuthenticated, accountAddress]);
  const { graphUsername, hasMemberRole, userDataLoading } = useUserContext();
  const { addOptimisticVote, ddVotingHats, proposalPowerEvidenceById, registerProposalPowerEvidence } = useVotingContext();
  const { resolveSubjectName } = useRoleNames();
  const { executorContractAddress, poMembers, leaderboardData, participationTokenAddress, orgChainId, orgId, subgraphUrl, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();

  // ── Ballot / celebration local state ────────────────────────────────────────
  const [selectedOption, setSelectedOption] = useState('');
  const [isWeighted, setIsWeighted] = useState(false);
  const [weights, setWeights] = useState({}); // { index: weight }
  const ballotKey = JSON.stringify([orgChainId, orgId, subgraphUrl, contractAddress, poll?.id, accountAddress, sessionGeneration]);
  const openBallot = useRef(null);
  openBallot.current = isOpen && isAuthHydrated && isAuthenticated ? ballotKey : null;
  const activeCasts = useRef(new Set());
  const [castProgress, setCastProgress] = useState({});
  const [castOutcome, setCastOutcome] = useState(null);
  const [unconfirmedCasts, setUnconfirmedCasts] = useState({});
  const progress = castProgress[ballotKey];
  const unconfirmed = unconfirmedCasts[ballotKey];
  const outcome = castOutcome?.key === ballotKey ? castOutcome : null;
  const progressMessage = {
    preparing: 'Preparing your vote…',
    awaiting_signature: isPasskeyUser ? 'Confirm with your passkey…' : 'Confirm in your wallet…',
    pending: 'Sending your vote…',
    confirming: 'Waiting for your vote to be confirmed…',
  }[progress];

  const [confirmingBallot, setConfirmingBallot] = useState(null);
  const [finalizing, setFinalizing] = useState(false);
  const [countError, setCountError] = useState(null);
  const cancelRef = React.useRef();

  // Reset transient state whenever the modal opens onto a (new) poll.
  useEffect(() => {
    if (isOpen) {
      setSelectedOption('');
      setIsWeighted(false);
      setWeights({});
      setCastOutcome(null);
    }
  }, [isOpen, ballotKey]);

  // The feed's expiry flag is a snapshot. Wake this open detail at its deadline
  // using the app clock, without polling readers or ticking a hidden modal.
  const [deadlineClock, setDeadlineClock] = useState(nowMs);
  const deadline = useMemo(() => {
    try {
      const seconds = Number(requireRawUint(poll?.endTimestamp));
      return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
    } catch {
      return null;
    }
  }, [poll?.endTimestamp]);
  const deadlineKnown = deadline !== null;
  useEffect(() => {
    if (!isOpen || !poll?.isOngoing || deadline === null) return undefined;
    const remaining = deadline * 1000 - nowMs();
    if (remaining <= 0) return undefined;
    // Long windows must not overflow the browser's signed 32-bit timer delay.
    const timer = setTimeout(() => setDeadlineClock(nowMs()), Math.min(remaining, 2147483647));
    return () => clearTimeout(timer);
  }, [isOpen, poll?.id, poll?.isOngoing, deadline, deadlineClock]);
  const variant = lifecycleVariant(poll && { ...poll, endTimestamp: deadline, isExpired: false }, nowMs());
  const roster = useMemo(() => computeVoterRoster(poll, leaderboardData), [poll, leaderboardData]);
  const turnout = turnoutInputs(poll, deadlineKnown && variant !== 'awaiting-finalize' ? poMembers : null);
  const leader = useMemo(() => leadingOption(poll), [poll]);

  // This surface always uses the proposal's own evidence. Supplying an empty
  // observation keeps eligibility indeterminate while it loads, without
  // computing an organization-wide estimate for every detail view.
  const powerEvidence = proposalPowerEvidenceById?.[poll?.id];
  const verdict = useMemo(() => voterEligibility(poll, [], {
    powerEvidence: bindPowerEvidence(powerEvidence || {},
      { chainId: orgChainId, orgId, account: accountAddress, contract: contractAddress }),
    userDataReady: !userDataLoading,
  }), [poll, powerEvidence, userDataLoading, orgChainId, orgId, accountAddress, contractAddress]);
  const eligible = verdict.eligible;

  // Restricted ballots can replace the versioned organization classes entirely.
  const ballotPower = poll?.type === 'Hybrid' ? proposalPowerEvidenceById?.[poll.id] : null;
  const detailProposal = mountedDetail?.detail?.data?.proposal?.value;
  const ballotClasses = ballotPower?.proposal?.data?.classes
    ?? (mountedDetail?.classes?.state === 'known' && detailProposal?.id === poll?.id
      && detailProposal?.proposalId === String(poll?.proposalId) ? mountedDetail.classes.value : null);

  // ELECTORATE ACTIVATION GATE (access v2). Both voting modules reject a voter whose membership
  // activated AFTER the proposal was created, and `announceWinner`-style silence is not the
  // failure mode here — `vote()` REVERTS. Without this, a member who joined mid-proposal was told
  // "You're eligible ✓", pressed Cast vote, and got a bare revert toast.
  //
  // Additive and silent everywhere else: legacy orgs, an org whose rows have not arrived, and a
  // poll with no creation timestamp all return `blocked: false` (see lib/accessV2/ballotGate).
  const activation = useActivationGate(poll?.type === 'Hybrid' ? { ...poll,
    proposalCreatedAt: proposalPowerEvidenceById?.[poll.id]?.proposal?.data?.createdAt } : null);

  // NOTE: no early return before this point — every hook above and below must
  // run on EVERY render (React hooks-order rule). All poll derivations here are
  // null-tolerant; the single `if (!poll) return null` lives after the last hook.
  const isBinding = poll?.type === 'Hybrid';
  const closed = !!poll && !poll.isOngoing;
  const awaitingCount = deadlineKnown && variant === 'awaiting-finalize';
  // Back/Forward can replace a ballot while this dialog remains mounted.
  // Never carry the count confirmation to a different vote or account.
  const confirmingCount = isOpen && awaitingCount && confirmingBallot === ballotKey;
  useEffect(() => {
    if (!confirmingCount) {
      setConfirmingBallot(null);
      setCountError(null);
    }
  }, [confirmingCount]);
  const hasVoted = !!poll?.userHasVoted;
  // ONE source of truth for "the voting window is over". `poll.isExpired` is
  // frozen at transform time, so mixing it with the ticking `variant` would let
  // the modal offer the ballot and "Count the votes" at the same time.
  const windowClosed = !poll || awaitingCount || closed;
  // "Voting ended" counts as closed for visibility: no bandwagon risk remains,
  // and hiding standings on an ended-but-uncounted vote reads as broken.
  const showResults = hasVoted || windowClosed;
  // Visitors (no account) and non-members see everything but can't cast —
  // the read surface is public, the ballot is membership's.
  const canAct = isAuthHydrated && isAuthenticated && !!accountAddress && hasMemberRole;
  // A ballot is only honest if there is somewhere for the cast to go. A surface
  // that mounts PollDetail without wiring onVote gets the read-only view.
  const canCast = typeof onVote === 'function';

  // Only a member considering a live ballot needs a fresh authority snapshot
  // and a personal power read. Counting and viewing use their own public data.
  const needsPower = isOpen && deadlineKnown && !windowClosed && !hasVoted && canAct && canCast && !!contractAddress;
  const canVote = needsPower && eligible && !activation.blocked;
  const { services: readServices, requestRuntime: requestReadRuntime } = useWeb3ServicesContext();
  const roleCreation = readServices?.roleCreation;
  useEffect(() => {
    if (needsPower) return requestReadRuntime();
    return undefined;
  }, [needsPower, requestReadRuntime]);
  const authorityObservation = useAuthorityEvidence();
  const powerSnapshot = authorityObservation.snapshot;
  const powerAuthority = authorityObservation.scope.contract;
  const powerPollId = poll?.id;
  const powerProposalId = poll?.proposalId;
  const powerPollType = poll?.type;
  const { refetch: refreshAuthorityPower, getObservation } = authorityObservation;
  useEffect(() => {
    if (needsPower) refreshAuthorityPower().catch(() => {});
  }, [needsPower, refreshAuthorityPower, ballotKey]);
  useEffect(() => {
    if (!needsPower || !powerPollId) return undefined;
    registerProposalPowerEvidence(powerPollId, {});
    // The refresh above invalidates the store synchronously. The previous
    // render's snapshot must not start a second, already obsolete power read.
    if (!powerSnapshot || !roleCreation || getObservation().snapshot !== powerSnapshot) return undefined;
    let current = true;
    const readPower = powerPollType === 'Direct Democracy' ? roleCreation.getDDPowerEvidence.bind(roleCreation) : roleCreation.getProposalPowerEvidence.bind(roleCreation);
    readPower({
      query: apolloProtocolQuery, authority: powerSnapshot, proposalId: String(powerProposalId),
      rpcEndpoint: getNetworkByChainId(orgChainId)?.rpcUrl,
      scope: { chainId: orgChainId, orgId, account: accountAddress, contract: contractAddress,
        contracts: { membershipAuthority: powerAuthority, executor: executorContractAddress } },
    }).then(evidence => { if (current) registerProposalPowerEvidence(powerPollId, evidence); })
      .catch(() => { if (current) registerProposalPowerEvidence(powerPollId, {}); });
    return () => { current = false; };
  }, [needsPower, ballotKey, powerPollId, powerProposalId, powerPollType, powerSnapshot, roleCreation, getObservation,
    accountAddress, orgChainId, orgId, contractAddress, powerAuthority,
    executorContractAddress, registerProposalPowerEvidence]);

  // A miswire otherwise degrades into a silent dead end: a member who is told
  // "You're eligible ✓" on a live poll, with no ballot and no reason given.
  // Say so where a developer will see it, in dev only.
  if (process.env.NODE_ENV !== 'production' && !canCast
      && deadlineKnown && !windowClosed && eligible && !hasVoted && canAct) {
    console.error(
      '[PollDetail] eligible member has no ballot: this surface rendered PollDetail '
      + 'without a callable `onVote`. Wire it with useVoteActions().'
    );
  }

  const restrictedRolesText = voterGroupLabel({
    isBinding, restricted: poll?.isHatRestricted, subjectIds: poll?.restrictedHatIds, pollRoles: ddVotingHats, resolveSubjectName,
  });

  // ── Vote validity ───────────────────────────────────────────────────────────
  const weightedUsed = Object.values(weights).reduce((s, w) => s + (Number(w) || 0), 0);
  const voteValid = isWeighted ? weightedUsed === 100 : selectedOption !== '';

  const handleCast = async () => {
    if (!voteValid || !canVote || openBallot.current !== ballotKey || unconfirmed || activeCasts.current.has(ballotKey)) return;

    const { optionIndexes, optionWeights } = isWeighted ? weightedPairs(weights) : {
      optionIndexes: [Number(selectedOption)],
      optionWeights: [100],
    };
    const userVote = { optionIndexes, optionWeights };
    const classRawPowers = poll.type === 'Hybrid' ? proposalRawPowerPreview(bindPowerEvidence(
      proposalPowerEvidenceById?.[poll.id], { chainId: orgChainId, orgId, account: accountAddress, contract: contractAddress },
    )) : undefined;
    const proposalId = poll.proposalId || String(poll.id).split('-')[1];
    const setProgress = state => setCastProgress(previous => ({ ...previous, [ballotKey]: state }));
    const stillShowing = () => openBallot.current === ballotKey;
    const showError = error => {
      const message = isTransactionCancellation(error)
        ? 'Vote signing was cancelled. You can try again.'
        : transactionMemberMessage(error, 'Your vote could not be confirmed.');
      if (error?.category === 'submission_unknown') {
        setUnconfirmedCasts(previous => ({ ...previous, [ballotKey]: message }));
      } else if (stillShowing()) {
        setCastOutcome({ key: ballotKey, error: message });
      }
    };

    activeCasts.current.add(ballotKey);
    setCastOutcome(null);
    setProgress('preparing');
    try {
      const result = await onVote(contractAddress, proposalId, optionIndexes, optionWeights, state => {
        if (state === 'awaiting_signature' || state === 'pending' || state === 'confirming') setProgress(state);
      });
      if (!txConfirmed(result)) {
        showError(result?.error);
        return;
      }
      // The manager has verified the receipt. Bridge only the indexing delay.
      addOptimisticVote(poll.id, {
        voter: accountAddress,
        voterUsername: graphUsername || '',
        ...userVote,
        ...(classRawPowers ? { classRawPowers } : {}),
      });
      if (stillShowing()) setCastOutcome({ key: ballotKey, userVote });
    } catch (error) {
      showError(error);
    } finally {
      activeCasts.current.delete(ballotKey);
      setCastProgress(previous => {
        const next = { ...previous };
        delete next[ballotKey];
        return next;
      });
    }
  };

  // ── Finalize (count the votes) ──────────────────────────────────────────────
  const handleFinalize = useCallback(async () => {
    if (!onFinalize || !poll || !confirmingCount || finalizing) return;
    const proposalId = poll.proposalId || String(poll.id).split('-')[1];
    setFinalizing(true);
    setCountError(null);
    const showCountError = error => setCountError({
      key: ballotKey,
      message: isTransactionCancellation(error)
        ? 'Counting was cancelled.'
        : transactionMemberMessage(error, 'The count could not be confirmed. Check the result before trying again.'),
    });
    try {
      // Dismiss the confirm ONLY when the count actually landed. Closing on a
      // revert (sub-quorum, a failed executor batch, gas budget) left the user
      // looking at the same "Count the votes" button with the outcome buried in
      // a corner toast — the finalize twin of the cast bug this modal had.
      const result = await onFinalize(contractAddress, proposalId, isBinding, poll);
      if (txConfirmed(result)) {
        setConfirmingBallot(current => current === ballotKey ? null : current);
      } else {
        showCountError(result?.error);
      }
    } catch (error) {
      showCountError(error);
    } finally {
      setFinalizing(false);
    }
  }, [onFinalize, poll, contractAddress, isBinding, confirmingCount, ballotKey, finalizing]);

  // ── userVote indexes/weights for result markers ─────────────────────────────
  const userIndexes = poll?.userVote?.optionIndexes || [];
  const userWeights = poll?.userVote?.optionWeights || [];

  // All hooks have run — NOW it's safe to bail when no poll is selected.
  if (!poll) return null;

  const winningIndex = closed ? confirmedWinningOption(poll) : leader?.index;
  const tallyNote = poll.tallyComplete === false
    ? (poll.tallyKnown === false ? 'Vote totals could not yet be verified.' : 'Based on the votes received so far.')
    : null;

  // Use the actual proposal's weights, never the organization's current defaults.
  const classes = isBinding && Array.isArray(ballotClasses) ? activeWeights(ballotClasses, participationTokenAddress) : [];
  const emptyTally = awaitingCount && hasEmptyTally(poll, turnout);
  const stage = closed ? 'Closed' : awaitingCount ? 'Awaiting count' : deadlineKnown ? 'Open' : null;
  const waitingForIdentity = !isAuthHydrated || (isAuthenticated && userDataLoading);
  const RoleIcon = poll.isHatRestricted ? FiLock : FiUsers;

  return (
    <Modal isOpen={isOpen} onClose={onClose} isCentered motionPreset="none" scrollBehavior="inside" size="2xl">
      <ModalOverlay bg="rgba(15,21,40,.42)" />
      <ModalContent
        {...commonsDialogProps}
        maxW="700px"
        overflow="hidden"
        mx={{ base: 2, md: 4 }}
        my={{ base: 2, md: 5 }}
        maxH={{ base: 'calc(100dvh - 1rem)', md: 'calc(100dvh - 2.5rem)' }}
      >
        <div className={styles.toolbar}>
          <BallotMark className={styles.mark} />
          <span className={styles.kind}>{isBinding ? 'Binding vote' : 'Poll'}</span>
          <span className={styles.stage}>{stage}</span>
          <div className={styles.actions}>
            <CopyLinkButton poll={poll} />
            <ModalCloseButton position="static" />
          </div>
        </div>
        <ModalBody key={ballotKey} px={{ base: 4, md: 6 }} py={5}>
          <ModalHeader p={0} mb={3}>
            <Text as="h2" fontSize={{ base: 'xl', md: '2xl' }} lineHeight={1.2}>{poll.title}</Text>
          </ModalHeader>
          {outcome?.userVote ? (
            <VoteCelebration
              poll={poll}
              userVote={outcome.userVote}
              turnout={{ ...turnout, awaitingCount }}
              winningIndex={winningIndex}
              tallyNote={tallyNote}
              onDone={onClose}
            />
          ) : (
            <div className={styles.content}>
              <div>
                <div className={styles.metadata}>
                  {poll.proposerUsername && <span>Proposed by {poll.proposerUsername}</span>}
                  {hasVoted && <span className={styles.voted}>{YOU_VOTED_CHIP}</span>}
                </div>
                <VoteDates poll={poll} deadline={deadline} windowClosed={windowClosed} />
                {!closed && !deadlineKnown && (
                  <Text role="status" fontSize="sm" color="var(--commons-muted)">
                    The voting deadline is still being verified.
                  </Text>
                )}
              </div>

              {closed && <OutcomeBanner poll={poll} />}
              {poll.description && <ProposalDescription text={poll.description} />}
              {(poll.actionSummaries?.length || 0) > 0 && (
                <div>
                  <h3>Proposed changes</h3>
                  <ul className={styles.list}>
                    {poll.actionSummaries.map((line, i) => <li key={i}>{line}</li>)}
                  </ul>
                </div>
              )}

              {/* Participation is public. The standings stay hidden until the viewer votes or voting ends. */}
              <div className={styles.section}>
                <VStack align="stretch" spacing={3}>
                  <TurnoutMeter {...turnout} awaitingCount={awaitingCount} variant="full" light />
                  {showResults && !closed && leader && poll.thresholdPct > 0 && (
                    <SupportMeter
                      supportPct={leader.percentage}
                      thresholdPct={poll.thresholdPct}
                      leaderName={leader.option?.name}
                      votedCount={turnout.voted}
                    />
                  )}
                  <VoterRoster roster={roster} live={deadlineKnown && !windowClosed} />
                </VStack>
              </div>
              <div>
                {(!closed || poll.isHatRestricted) && (
                  <div className={styles.eligibility}>
                    <RoleIcon aria-hidden="true" size={16} />
                    <div>
                      <strong>{windowClosed ? COMPLETED_ELIGIBILITY_LABEL : ELIGIBILITY_LABEL}</strong>{' '}
                      {restrictedRolesText}
                      {poll.isHatRestricted && <span className={styles.muted}> · {RESTRICTION_PROVENANCE}</span>}
                      {deadlineKnown && !windowClosed && !hasVoted && (
                        <Text fontSize="sm" role="status" color={canVote && !verdict.indeterminate ? 'green.800' : 'var(--commons-muted)'}>
                          {eligibilityMessage({
                            waiting: waitingForIdentity, signedIn: isAuthenticated && !!accountAddress,
                            member: hasMemberRole, activation, verdict, canVote,
                          })}
                        </Text>
                      )}
                    </div>
                  </div>
                )}
                {!isBinding && !windowClosed && !hasVoted && (
                  <p className={styles.pollRule}>{!canVote && 'Each eligible member has one vote. '}This poll shows what people prefer without making a change.</p>
                )}
                {isBinding && !canVote && (
                  <details className={styles.rules}>
                    <summary>How votes {closed ? 'were counted' : 'count'} · {displayName(poll.type)}</summary>
                    {classes.length ? (
                      <>
                        <WeightBar classes={classes} />
                        <BindingPrinciple classes={classes} tokenLabel={tokenLabel} />
                      </>
                    ) : <p>Voting weights for this proposal are unavailable.</p>}
                  </details>
                )}
              </div>
              {((!showResults && !canVote) || emptyTally) && poll.options?.length > 0 && (
                <div className={styles.section}>
                  <h3>Choices</h3>
                  <ul className={styles.list}>
                    {poll.options.map((option, i) => <li key={option.id || i}>{option.name}</li>)}
                  </ul>
                </div>
              )}

              {/* e. VotePowerReceipt (compact) — only when the viewer can still vote */}
              {canVote && (
                <VotePowerReceipt variant="compact" hideRestriction restrictedHatIds={poll.restrictedHatIds}
                  proposalClasses={ballotClasses} balances={ballotPower?.balances}
                  votingType={poll.type} />
              )}

              {/* f. Ballot zone (live + eligible + !voted) — NO results here */}
              {canVote && (
                <VStack align="stretch" spacing={3} className={styles.section}>
                  <h3>Your vote</h3>
                  {(poll.options || []).length >= 2 && (
                    <FormControl display="flex" alignItems="center" justifyContent="space-between" isDisabled={Boolean(progress)}>
                      <FormLabel htmlFor="weighted-mode" mb={0} fontSize="sm" color="var(--commons-ink)">
                        Split my vote across options
                      </FormLabel>
                      <Switch
                        id="weighted-mode"
                        isChecked={isWeighted}
                        colorScheme="purple"
                        onChange={(e) => {
                          const on = e.target.checked;
                          setIsWeighted(on);
                          // Preserve a single pick as 100% at that index when
                          // switching INTO weighted mode; clear when leaving.
                          if (on && selectedOption !== '') {
                            setWeights({ [parseInt(selectedOption, 10)]: 100 });
                          } else if (!on) {
                            const only = Object.entries(weights).find(([, w]) => Number(w) === 100);
                            setSelectedOption(only ? only[0] : '');
                            setWeights({});
                          }
                        }}
                      />
                    </FormControl>
                  )}

                  {isWeighted ? (
                    <WeightedBallot options={poll.options} value={weights} onChange={setWeights} disabled={Boolean(progress)} />
                  ) : (
                    <RadioGroup sx={commonsChoiceGroupStyles} aria-label="Choose one option" value={selectedOption} onChange={setSelectedOption}>
                      <VStack align="stretch" spacing={2}>
                        {poll.options?.map((option, index) => (
                          <Radio
                            key={option.id || index}
                            spacing={3}
                            id={`opt-${index}`}
                            value={String(index)}
                            isDisabled={Boolean(progress)}
                          >
                            <Text as="span" fontSize="sm">{option.name}</Text>
                          </Radio>
                        ))}
                      </VStack>
                    </RadioGroup>
                  )}

                  {unconfirmed || outcome?.error ? (
                    <Text role="alert" fontSize="sm" color="orange.800">{unconfirmed || outcome.error}</Text>
                  ) : (
                    <Text fontSize="sm" color="var(--commons-muted)" textAlign="center">{BALLOT_PUBLIC_NOTE}</Text>
                  )}
                  <Button
                    onClick={handleCast}
                    isDisabled={!voteValid || Boolean(progress) || Boolean(unconfirmed)}
                    {...commonsPrimaryProps}
                    minH="48px"
                  >
                    {progressMessage || (isWeighted && weightedUsed < 100
                      ? `Allocate ${100 - weightedUsed} more points to vote`
                      : 'Cast vote')}
                  </Button>
                  <VisuallyHidden role="status">{progressMessage}</VisuallyHidden>
                  {!voteValid && !isWeighted && (
                    <Text fontSize="xs" color="var(--commons-muted)" textAlign="center" mt={-1}>
                      Choose an option to cast your vote
                    </Text>
                  )}
                </VStack>
              )}
              {!canVote && progressMessage && <Text role="status" fontSize="sm" color="var(--commons-ink)">{progressMessage}</Text>}
              {!canVote && !hasVoted && (unconfirmed || outcome?.error) && (
                <Text role="alert" fontSize="sm" color="orange.800">{unconfirmed || outcome.error}</Text>
              )}

              {/* g. Results zone (voted || closed) */}
              {showResults && !emptyTally && (
                <VStack align="stretch" spacing={3}>
                  <Text as="h3">
                    {awaitingCount ? 'Provisional results' : 'Results'}
                  </Text>
                  <ResultBars
                    tallyNote={tallyNote}
                    earlyCaption={
                      !windowClosed && turnout.voted > 0 && turnout.voted < 3
                        ? earlyResultCaption(turnout.voted)
                        : null
                    }
                    options={poll.options}
                    winningIndex={winningIndex}
                    winnerConfirmed={closed && winningIndex != null}
                    userIndexes={userIndexes}
                    userWeights={userWeights}
                    size="md"
                    light
                  />
                </VStack>
              )}

              {awaitingCount && onFinalize && (
                <div className={styles.section}>
                  <div className={styles.count}>
                    <p>{isBinding ? FINALIZE_EXPLAINER : 'Anyone can count the votes to record the result of this poll.'}</p>
                    <Button {...commonsPrimaryProps} onClick={() => { setCountError(null); setConfirmingBallot(ballotKey); }} isDisabled={finalizing}>
                      {FINALIZE_VERB}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </ModalBody>
      </ModalContent>

      {/* Finalize confirm dialog */}
      <AlertDialog
        isOpen={confirmingCount}
        scrollBehavior="inside"
        leastDestructiveRef={cancelRef}
        closeOnEsc={!finalizing}
        closeOnOverlayClick={!finalizing}
        onClose={() => setConfirmingBallot(null)}
        isCentered
      >
        <AlertDialogOverlay>
          <AlertDialogContent {...commonsDialogProps}>
            <AlertDialogHeader fontSize="lg" fontWeight="800">
              {FINALIZE_CONFIRM_TITLE}
            </AlertDialogHeader>
            <AlertDialogBody fontSize="sm" color="var(--commons-ink)">
              <Text fontWeight="600" mb={2}>{poll.title}</Text>
              {isBinding ? FINALIZE_CONFIRM_BODY : 'Counting permanently records the result of this poll. This can’t be undone.'}
              {turnout.voted < (poll.quorum || 0) && (
                <Text mt={2} color="orange.800">{FINALIZE_SUBQUORUM}</Text>
              )}
              {countError?.key === ballotKey && (
                <Text mt={3} color="red.700" role="alert">{countError.message}</Text>
              )}
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={cancelRef} onClick={() => setConfirmingBallot(null)} variant="ghost" isDisabled={finalizing}>
                Cancel
              </Button>
              <Button
                onClick={handleFinalize}
                ml={3}
                {...commonsPrimaryProps}
                isLoading={finalizing}
                loadingText="Counting…"
              >
                {FINALIZE_VERB}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </Modal>
  );
}

/** h. Outcome banner — recorded winner + execution-status explanation. */
function OutcomeBanner({ poll }) {
  const status = executionStatus(poll);
  const statusOnly = status.key === 'no_quorum' || status.key === 'unknown';
  return (
    <section className={styles.result} data-state={status.key}>
      <div className={styles.resultTitle}>
        <h3>{statusOnly ? status.label : outcomeHeadline(poll)}</h3>
        {!statusOnly && <span>{status.label}{status.canRetry && ' · can be retried'}</span>}
      </div>
      <p>{status.explain}</p>
    </section>
  );
}

export default PollDetail;

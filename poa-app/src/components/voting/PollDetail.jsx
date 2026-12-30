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
 * Layout: desktop modal maxW 640px; mobile (base) full-screen bottom-sheet
 * (slideInBottom, drag-handle, safe-area padding, 48px primary button).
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
  ModalCloseButton,
  Box,
  HStack,
  VStack,
  Text,
  Badge,
  Button,
  IconButton,
  Radio,
  RadioGroup,
  Collapse,
  Icon,
  Tooltip,
  Switch,
  FormControl,
  FormLabel,
  useBreakpointValue,
  useClipboard,
  AlertDialog,
  AlertDialogOverlay,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogBody,
  AlertDialogFooter,
  VisuallyHidden,
} from '@chakra-ui/react';
import { LinkIcon, ChevronDownIcon, ChevronUpIcon, CheckIcon } from '@chakra-ui/icons';
import { PiLockKey } from 'react-icons/pi';
import GlassBack from './GlassBack';
import { useAuth } from '@/context/authState';
import { useUserContext } from '@/context/UserContext';
import { useVotingContext } from '@/context/VotingContext';
import { bindPowerEvidence, proposalRawPowerPreview } from '@/lib/voting/powerAdapter';
import { useVotingPower } from '@/hooks/useVotingPower';
import { useRoleNames } from '@/hooks/useRoleNames';
import { useOrgName } from '@/hooks/useOrgName';
import { useActivationGate } from '@/hooks/accessV2/useActivationGate';
import { usePOContext } from '@/context/POContext';
import {
  displayName,
  BINDING_BADGE,
  POLL_BADGE,
  ELIGIBILITY_LABEL,
  COMPLETED_ELIGIBILITY_LABEL,
  FINALIZE_VERB,
  FINALIZE_EXPLAINER,
  FINALIZE_CONFIRM_TITLE,
  FINALIZE_CONFIRM_BODY,
  YOU_VOTED_CHIP,
  BALLOT_PUBLIC_NOTE,
  TYPE_EXPLAINER,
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
  relativeTime,
  shortDate,
  voterEligibility,
  computeVoterRoster,
  VOTE_PALETTE,
} from './votingDisplay';

const { amethyst, amethystBright, leaderText } = VOTE_PALETTE;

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
        aria-label="Copy link to this poll"
        icon={hasCopied ? <CheckIcon /> : <LinkIcon />}
        size="sm"
        variant="ghost"
        color={hasCopied ? 'green.300' : 'gray.300'}
        _hover={{ bg: 'whiteAlpha.100', color: 'white' }}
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
  const { userData, graphUsername, hasMemberRole, userDataLoading } = useUserContext();
  const { addOptimisticVote, ddVotingHats, votingClassesByVersion, proposalPowerEvidenceById, registerProposalPowerEvidence } = useVotingContext();
  const { classBreakdown } = useVotingPower();
  const { getRoleNamesString } = useRoleNames();
  const { poMembers, leaderboardData, participationTokenAddress, orgChainId, orgId, subgraphUrl } = usePOContext();

  const { services: readServices, requestRuntime: requestReadRuntime } = useWeb3ServicesContext();
  const roleCreation = readServices?.roleCreation;
  useEffect(() => {
    if (isOpen && isAuthHydrated && isAuthenticated) return requestReadRuntime();
    return undefined;
  }, [isOpen, isAuthHydrated, isAuthenticated, requestReadRuntime]);
  const authorityObservation = useAuthorityEvidence();
  const { executorContractAddress } = usePOContext();
  const powerSnapshot = authorityObservation.snapshot;
  const powerAuthority = authorityObservation.scope.contract;
  const powerPollId = poll?.id;
  const powerProposalId = poll?.proposalId;
  const powerPollType = poll?.type;
  const refreshAuthorityPower = authorityObservation.refetch;
  useEffect(() => {
    if (isOpen) refreshAuthorityPower().catch(() => {});
  }, [isOpen, refreshAuthorityPower]);
  useEffect(() => {
    if (powerPollId && isOpen) registerProposalPowerEvidence(powerPollId, {});
    if (!isOpen || !powerPollId || !powerSnapshot
        || !roleCreation || !isAuthHydrated || !isAuthenticated || !accountAddress) return undefined;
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
  }, [isOpen, powerPollId, powerProposalId, powerPollType, powerSnapshot, roleCreation, isAuthHydrated,
    isAuthenticated, accountAddress, orgChainId, orgId, contractAddress, powerAuthority,
    executorContractAddress, registerProposalPowerEvidence]);

  const isMobile = useBreakpointValue({ base: true, md: false });

  // ── Ballot / celebration local state ────────────────────────────────────────
  const [selectedOption, setSelectedOption] = useState('');
  const [isWeighted, setIsWeighted] = useState(false);
  const [weights, setWeights] = useState({}); // { index: weight }
  const [descOpen, setDescOpen] = useState(false);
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
  const cancelRef = React.useRef();

  // Reset transient state whenever the modal opens onto a (new) poll.
  useEffect(() => {
    if (isOpen) {
      setSelectedOption('');
      setIsWeighted(false);
      setWeights({});
      setDescOpen(false);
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
  // Roster gives an EXACT eligible denominator (restricted polls narrow to the
  // actual hat holders) — prefer it over the poMembers approximation.
  const turnout = useMemo(() => {
    const base = turnoutInputs(poll, poMembers);
    if (!roster.exact) return base;
    return { ...base, eligible: roster.eligibleCount, approximate: false };
  }, [poll, poMembers, roster]);
  const leader = useMemo(() => leadingOption(poll), [poll]);

  // Truthful eligibility: per-poll restriction hats AND the contract-level
  // gate (DD votingHats / Hybrid class power). The old restriction-only check
  // said "You're eligible ✓" to members whose vote would revert Unauthorized
  // (DD) or record permanently weightless (Hybrid). Indeterminate (data still
  // loading / RPC failure) fails open with neutral copy.
  const verdict = useMemo(
    () => voterEligibility(poll, userData?.hatIds || [], {
      ddVotingHats,
      classBreakdown,
      // vote() enforces the proposal's SNAPSHOT class config, not the current
      // one — judge eligibility against the version this proposal recorded.
      proposalClasses: poll?.type === 'Hybrid' && poll?.classesVersion != null
        ? votingClassesByVersion?.[poll.classesVersion] || null
        : null,
      userBalance: userData?.participationTokenBalanceWei,
      balanceAsset: participationTokenAddress,
      powerEvidence: bindPowerEvidence(proposalPowerEvidenceById?.[poll?.id] || {},
        { chainId: orgChainId, orgId, account: accountAddress, contract: contractAddress }),
      userDataReady: !userDataLoading,
    }),
    [poll, userData, ddVotingHats, classBreakdown, votingClassesByVersion, userDataLoading, participationTokenAddress, proposalPowerEvidenceById, orgChainId, orgId, accountAddress, contractAddress]
  );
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
  const isBlended = poll?.type === 'Hybrid';
  const closed = !!poll && !poll.isOngoing;
  const awaitingCount = deadlineKnown && variant === 'awaiting-finalize';
  // Back/Forward can replace a ballot while this dialog remains mounted.
  // Never carry the count confirmation to a different vote or account.
  const confirmingCount = isOpen && awaitingCount && confirmingBallot === ballotKey;
  useEffect(() => {
    if (!confirmingCount) setConfirmingBallot(null);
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
  const canVote = deadlineKnown && !windowClosed && eligible && !hasVoted && canAct && canCast && !!contractAddress && !activation.blocked;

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

  const restrictedRolesText =
    poll?.isHatRestricted && (poll?.restrictedHatIds || []).length > 0
      ? getRoleNamesString(poll.restrictedHatIds)
      : 'All members';

  const descLong = (poll?.description || '').length > 280;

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
    try {
      // Dismiss the confirm ONLY when the count actually landed. Closing on a
      // revert (sub-quorum, a failed executor batch, gas budget) left the user
      // looking at the same "Count the votes" button with the outcome buried in
      // a corner toast — the finalize twin of the cast bug this modal had.
      if (txConfirmed(await onFinalize(contractAddress, proposalId, isBinding, poll))) {
        setConfirmingBallot(current => current === ballotKey ? null : current);
      }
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

  const contentSx = isMobile
    ? {
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        top: 'auto',
        margin: 0,
        maxWidth: '100%',
        width: '100%',
        borderRadius: '24px 24px 0 0',
        maxHeight: '92vh',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }
    : { maxWidth: '640px', borderRadius: '24px' };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isCentered={!isMobile}
      motionPreset={isMobile ? 'slideInBottom' : 'scale'}
      scrollBehavior="inside"
      size={isMobile ? 'full' : 'xl'}
    >
      <ModalOverlay bg="blackAlpha.700" />
      <ModalContent bg="transparent" position="relative" sx={contentSx} overflow="hidden" color="white" zIndex={1}>
        <GlassBack solid />
        {isMobile && (
          // Drag-handle affordance for the bottom sheet.
          <Box w="40px" h="4px" borderRadius="full" bg="whiteAlpha.400" mx="auto" mt={3} mb={1} />
        )}

        {/* Modal chrome. Copy-link used to sit at the right edge of the badge
            row inside the body, which put it diagonally UNDER the absolutely
            positioned X — the two 32px targets overlapped by 20×16px and the
            copy button won hit-testing over the X's bottom-left corner. Both
            controls now share one top-right cluster on a single baseline.

            The X renders at every breakpoint: it used to be desktop-only, but
            `size="full"` gives the mobile sheet a 100vh min-height that beats
            contentSx's 92vh max-height, so there is no overlay left to tap and
            the drag handle is decorative — a mobile member had no way out. */}
        <HStack
          position="absolute"
          top={{ base: 3, md: 2 }}
          insetEnd={3}
          spacing={2}
          zIndex={2}
        >
          <CopyLinkButton poll={poll} />
          <ModalCloseButton position="static" color="gray.300" />
        </HStack>

        <ModalBody px={{ base: 5, md: 6 }} py={{ base: 4, md: 6 }}>
          {outcome?.userVote ? (
            <VoteCelebration
              poll={poll}
              userVote={outcome.userVote}
              turnout={turnout}
              winningIndex={winningIndex}
              tallyNote={tallyNote}
              onDone={onClose}
            />
          ) : (
            <VStack align="stretch" spacing={5}>
              {/* a. Header — the inline-end padding reserves the corner the
                  copy/close cluster floats in, so badges never run under it
                  (the row wraps, and the "You voted" chip is conditional). */}
              <VStack align="stretch" spacing={2}>
                <HStack spacing={2} flexWrap="wrap" align="flex-start" pe={{ base: 8, md: 16 }}>
                  <Badge
                    px={2}
                    py={0.5}
                    borderRadius="md"
                    textTransform="none"
                    fontSize="2xs"
                    fontWeight="700"
                    bg={isBinding ? VOTE_PALETTE.amethystSoft : 'rgba(66, 153, 225, 0.16)'}
                    color={isBinding ? leaderText : '#90CDF4'}
                    border="1px solid"
                    borderColor={isBinding ? VOTE_PALETTE.amethystBorder : 'rgba(66, 153, 225, 0.3)'}
                  >
                    {isBinding ? BINDING_BADGE : POLL_BADGE}
                  </Badge>
                  <Badge
                    px={2}
                    py={0.5}
                    borderRadius="md"
                    textTransform="none"
                    fontSize="2xs"
                    fontWeight="600"
                    bg="whiteAlpha.100"
                    color="gray.200"
                  >
                    {displayName(poll.type)}
                  </Badge>
                  {hasVoted && (
                    <Badge
                      px={2}
                      py={0.5}
                      borderRadius="md"
                      textTransform="none"
                      fontSize="2xs"
                      fontWeight="700"
                      bg="rgba(72, 187, 120, 0.16)"
                      color="green.200"
                      border="1px solid rgba(72, 187, 120, 0.3)"
                    >
                      {YOU_VOTED_CHIP}
                    </Badge>
                  )}
                </HStack>

                <Text fontSize={{ base: 'xl', md: '2xl' }} fontWeight="800" color="white" lineHeight="1.2">
                  {poll.title}
                </Text>

                <Text fontSize="2xs" color="gray.400">
                  {TYPE_EXPLAINER}
                </Text>
                <Text fontSize="xs" color="gray.300">
                  {poll.proposerUsername && (
                    <Text as="span" color="#C6B4F5" fontWeight="600">by {poll.proposerUsername} · </Text>
                  )}
                  opened {shortDate(poll.startTimestamp)} · closes {shortDate(poll.endTimestamp)}
                  {deadlineKnown && !windowClosed && (
                    <Text as="span" color={leaderText}> ({relativeTime(poll.endTimestamp)})</Text>
                  )}
                </Text>
                {!closed && !deadlineKnown && (
                  <Text role="status" fontSize="xs" color="gray.400">
                    The voting deadline is still being verified.
                  </Text>
                )}
              </VStack>

              {/* b. Description (collapsible) */}
              {poll.description && (
                <Box>
                  <Collapse startingHeight={descLong ? 108 : 'auto'} in={descOpen || !descLong}>
                    <Text fontSize="sm" color="gray.100" lineHeight="1.6" whiteSpace="pre-wrap">
                      {poll.description}
                    </Text>
                  </Collapse>
                  {descLong && (
                    <Button
                      variant="ghost"
                      size="xs"
                      color={leaderText}
                      _hover={{ bg: 'whiteAlpha.100' }}
                      rightIcon={descOpen ? <ChevronUpIcon /> : <ChevronDownIcon />}
                      onClick={() => setDescOpen((v) => !v)}
                      mt={1}
                    >
                      {descOpen ? 'Show less' : 'Show more'}
                    </Button>
                  )}
                </Box>
              )}

              {/* What this proposal enacts, in plain language (from metadata). */}
              {(poll.actionSummaries?.length || 0) > 0 && (
                <Box borderRadius="xl" p={4} position="relative" overflow="hidden" zIndex={1}>
                  <GlassBack light />
                  <Text
                    fontSize="xs"
                    fontWeight="bold"
                    color="purple.300"
                    mb={2}
                    textTransform="uppercase"
                    letterSpacing="wide"
                  >
                    What this enacts
                  </Text>
                  <VStack align="stretch" spacing={1.5}>
                    {poll.actionSummaries.map((line, i) => (
                      <HStack key={i} align="flex-start" spacing={2}>
                        <Box w="5px" h="5px" borderRadius="full" bg={amethyst} mt="7px" flexShrink={0} />
                        <Text fontSize="sm" color="gray.100" lineHeight="1.55">
                          {line}
                        </Text>
                      </HStack>
                    ))}
                  </VStack>
                </Box>
              )}

              {/* c. Turnout and a live support meter; closed results use the recorded verdict below. */}
              <Box borderRadius="xl" p={4} position="relative" overflow="hidden" zIndex={1}>
                <GlassBack light />
                <VStack align="stretch" spacing={4}>
                  <TurnoutMeter
                    voted={turnout.voted}
                    eligible={turnout.eligible}
                    quorum={turnout.quorum}
                    approximate={turnout.approximate}
                    settled={turnout.settled}
                    hasResult={turnout.hasResult}
                    awaitingCount={awaitingCount}
                    variant="full"
                  />
                  {showResults && !closed && leader && poll.thresholdPct > 0 && (
                    <SupportMeter
                      supportPct={leader.percentage}
                      thresholdPct={poll.thresholdPct}
                      leaderName={leader.option?.name}
                      votedCount={turnout.voted}
                    />
                  )}
                  <VoterRoster
                    roster={roster}
                    live={!windowClosed}
                  />
                </VStack>
              </Box>

              {/* d. Eligibility verdict (BEFORE the ballot) */}
              {!closed && (
                <HStack spacing={2} align="flex-start">
                  <Icon as={PiLockKey} boxSize={4} color={amethyst} mt="2px" />
                  <VStack align="start" spacing={0.5}>
                    <Text fontSize="sm" color="gray.200">
                      {windowClosed ? COMPLETED_ELIGIBILITY_LABEL : ELIGIBILITY_LABEL}{' '}
                      <Text as="span" color={leaderText} fontWeight="600">
                        {restrictedRolesText}
                        {poll.isHatRestricted && (
                          <Text as="span" color="gray.500" fontWeight="400"> · {RESTRICTION_PROVENANCE}</Text>
                        )}
                      </Text>
                    </Text>
                    {!windowClosed && !hasVoted && (
                      <Text
                        fontSize="xs"
                        color={
                          !canAct ? '#C6B4F5'
                            : verdict.indeterminate ? 'gray.400'
                              : eligible && !activation.blocked ? 'green.300' : '#F6C177'
                        }
                        fontWeight="600"
                      >
                        {!accountAddress
                          ? 'Votes here are public — connect and join to take part'
                          : !hasMemberRole
                            ? 'Votes here are public — join this org to take part'
                            : verdict.indeterminate
                              ? 'Checking your eligibility…'
                              /* The activation gate outranks "You're eligible ✓": it is precisely
                                 the case where the legacy check says yes and the contract says no,
                                 so it has to win, or the ballot disappears with no explanation. */
                              : activation.blocked
                                ? activation.message
                                : eligible
                                  ? "You're eligible ✓"
                                  : verdict.reason === 'no_voting_hat'
                                    ? (ddVotingHats?.length
                                        ? `Only ${getRoleNamesString(ddVotingHats)} can cast this vote — your roles can't`
                                        : "Your roles can't cast this vote")
                                    : verdict.reason === 'no_class_power'
                                      ? "You have no voting power under this proposal’s rules."
                                      : `Only ${restrictedRolesText} can vote on this one`}
                      </Text>
                    )}
                  </VStack>
                </HStack>
              )}

              {/* e. VotePowerReceipt (compact) — only when the viewer can still vote */}
              {canVote && (
                <VotePowerReceipt variant="compact" restrictedHatIds={poll.restrictedHatIds}
                  proposalClasses={ballotClasses} balances={ballotPower?.balances}
                  votingType={poll.type} approximate={turnout.approximate}
                  eligibleCount={poll.type === 'Direct Democracy' && poll.isHatRestricted
                    && poll.restrictedHatIds?.length > 0 && !roster.exact ? null : turnout.eligible} />
              )}

              {/* f. Ballot zone (live + eligible + !voted) — NO results here */}
              {canVote && (
                <VStack align="stretch" spacing={4}>
                  {(poll.options || []).length >= 2 && (
                    <FormControl display="flex" alignItems="center" isDisabled={Boolean(progress)}>
                      <FormLabel htmlFor="weighted-mode" mb={0} fontSize="sm" color="gray.200">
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
                    <RadioGroup value={selectedOption} onChange={setSelectedOption}>
                      <VStack align="stretch" spacing={2}>
                        {poll.options?.map((option, index) => (
                          <Box
                            key={option.id || index}
                            as="label"
                            htmlFor={`opt-${index}`}
                            cursor="pointer"
                            borderRadius="lg"
                            border="1px solid"
                            borderColor={selectedOption === String(index) ? VOTE_PALETTE.amethystBorder : 'whiteAlpha.200'}
                            bg={selectedOption === String(index) ? VOTE_PALETTE.amethystSoft : 'whiteAlpha.50'}
                            px={4}
                            minH="52px"
                            display="flex"
                            alignItems="center"
                            transition="border-color 0.15s, background 0.15s"
                            _hover={{ borderColor: VOTE_PALETTE.amethystBorder }}
                          >
                            <Radio id={`opt-${index}`} value={String(index)} colorScheme="purple" size="lg" isDisabled={Boolean(progress)}>
                              <Text fontSize="sm" color="white" ml={1}>
                                {option.name}
                              </Text>
                            </Radio>
                          </Box>
                        ))}
                      </VStack>
                    </RadioGroup>
                  )}

                  {unconfirmed || outcome?.error ? (
                    <Text role="alert" fontSize="sm" color="orange.200">{unconfirmed || outcome.error}</Text>
                  ) : (
                    <Text fontSize="2xs" color="gray.400" textAlign="center">{BALLOT_PUBLIC_NOTE}</Text>
                  )}
                  <Button
                    onClick={handleCast}
                    isDisabled={!voteValid || Boolean(progress) || Boolean(unconfirmed)}
                    minH="48px"
                    h="auto"
                    whiteSpace="normal"
                    bg={amethyst}
                    color="white"
                    _hover={{ bg: amethystBright }}
                    _disabled={{ bg: 'rgba(148,115,220,0.28)', color: 'whiteAlpha.800', cursor: 'not-allowed', opacity: 1 }}
                    fontWeight="700"
                  >
                    {progressMessage || (isWeighted && weightedUsed < 100
                      ? `Allocate ${100 - weightedUsed} more points to vote`
                      : 'Cast vote')}
                  </Button>
                  <VisuallyHidden role="status">{progressMessage}</VisuallyHidden>
                  {!voteValid && !isWeighted && (
                    <Text fontSize="xs" color="gray.400" textAlign="center" mt={-1}>
                      Choose an option to cast your vote
                    </Text>
                  )}
                </VStack>
              )}
              {!canVote && progressMessage && <Text role="status" fontSize="sm" color="gray.200">{progressMessage}</Text>}
              {!canVote && !hasVoted && (unconfirmed || outcome?.error) && (
                <Text role="alert" fontSize="sm" color="orange.200">{unconfirmed || outcome.error}</Text>
              )}

              {/* g. Results zone (voted || closed) */}
              {showResults && (
                <VStack align="stretch" spacing={3}>
                  <Text fontSize="sm" fontWeight="700" color="gray.200">
                    {awaitingCount ? 'Provisional results' : 'Results'}
                  </Text>
                  {tallyNote && <Text fontSize="xs" color="gray.400">{tallyNote}</Text>}
                  <ResultBars
                    earlyCaption={
                      poll.isOngoing && turnout.voted > 0 && turnout.voted < 3
                        ? earlyResultCaption(turnout.voted, turnout.eligible)
                        : null
                    }
                    options={poll.options}
                    winningIndex={winningIndex}
                    winnerConfirmed={closed && winningIndex != null}
                    userIndexes={userIndexes}
                    userWeights={userWeights}
                    size="md"
                  />
                </VStack>
              )}

              {/* h. Outcome banner (closed) */}
              {closed && !awaitingCount && (
                <OutcomeBanner poll={poll} />
              )}

              {/* i. Finalize zone (awaiting-count) */}
              {awaitingCount && onFinalize && (
                <Box borderRadius="xl" p={4} position="relative" overflow="hidden" zIndex={1}>
                  <GlassBack light />
                  <VStack align="stretch" spacing={3}>
                    <Text fontSize="sm" color="gray.100" lineHeight="1.6">
                      {FINALIZE_EXPLAINER}
                    </Text>
                    <Button
                      onClick={() => setConfirmingBallot(ballotKey)}
                      isDisabled={finalizing}
                      minH="48px"
                      variant="outline"
                      borderColor="rgba(242, 131, 107, 0.5)"
                      color="#F6B3A0"
                      _hover={{ bg: VOTE_PALETTE.coralSoft }}
                      fontWeight="700"
                    >
                      {FINALIZE_VERB}
                    </Button>
                  </VStack>
                </Box>
              )}
            </VStack>
          )}
        </ModalBody>
      </ModalContent>

      {/* Finalize confirm dialog */}
      <AlertDialog
        isOpen={confirmingCount}
        leastDestructiveRef={cancelRef}
        onClose={() => setConfirmingBallot(null)}
        isCentered
      >
        <AlertDialogOverlay>
          <AlertDialogContent bg="gray.800" color="white" borderRadius="2xl">
            <AlertDialogHeader fontSize="lg" fontWeight="800">
              {FINALIZE_CONFIRM_TITLE}
            </AlertDialogHeader>
            <AlertDialogBody fontSize="sm" color="gray.200">
              {FINALIZE_CONFIRM_BODY}
              {turnout.voted < (poll.quorum || 0) && (
                <Text mt={2} color="#F6C177">{FINALIZE_SUBQUORUM}</Text>
              )}
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={cancelRef} onClick={() => setConfirmingBallot(null)} variant="outline" color="gray.200" borderColor="whiteAlpha.400" _hover={{ bg: 'whiteAlpha.100' }} isDisabled={finalizing}>
                Cancel
              </Button>
              <Button
                onClick={handleFinalize}
                ml={3}
                bg={amethyst}
                color="white"
                _hover={{ bg: amethystBright }}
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
  const headline = outcomeHeadline(poll);
  return (
    <Box borderRadius="xl" p={4} position="relative" overflow="hidden" zIndex={1}>
      <GlassBack light />
      <VStack align="stretch" spacing={2}>
        <Text fontSize="sm" fontWeight="700" color={leaderText}>
          {headline}
        </Text>
        <HStack spacing={2} align="center">
          <Badge
            colorScheme={status.colorScheme}
            variant="subtle"
            px={2}
            py={0.5}
            borderRadius="md"
            textTransform="none"
            fontSize="2xs"
            fontWeight="700"
          >
            {status.label}
          </Badge>
          {status.canRetry && (
            <Text fontSize="2xs" color="gray.400">
              can be retried
            </Text>
          )}
        </HStack>
        <Text fontSize="xs" color="gray.200" lineHeight="1.5">
          {status.explain}
        </Text>
      </VStack>
    </Box>
  );
}

export default PollDetail;

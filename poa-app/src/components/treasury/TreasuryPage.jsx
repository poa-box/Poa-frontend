import React, { useMemo, useEffect, useState, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useTour } from '@/features/tour';
import { Center, useDisclosure, usePrefersReducedMotion } from '@chakra-ui/react';
import { FiPlus } from 'react-icons/fi';
import styles from '@/components/treasury/Treasury.module.css';
import CommunityLoadingState from "@/components/shared/CommunityLoadingState";
import { useRouter } from 'next/router';
import { useQuery } from '@apollo/client';
import { getClient } from '@/util/apolloClient';
import { useAuth } from '@/context/authState';
import { notificationIdentity } from '@/hooks/transactionNotificationLifecycle';
import { usePOContext } from '@/context/POContext';
import { useVoteCreateGate } from '@/hooks/useVoteCreateGate';
import { useOrgName } from '@/hooks/useOrgName';
import { useTransactionWithNotification } from '@/hooks/useTransactionWithNotification';
import { useRefreshSubscription, RefreshEvent } from '@/context/RefreshContext';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import { FETCH_INFRASTRUCTURE_ADDRESSES } from '@/util/queries';
import { useTreasuryReadQueries } from '@/hooks/useTreasuryReadQueries';
import { getBountyTokenOptions, getTokenByAddress, hasBounty } from '@/util/tokens';
import { committedBountiesByToken, bountyShortfall } from '@/util/bountyFunding';
import { formatTokenAmount } from '@/util/formatToken';
import { createPublicClientForChain } from '@/services/web3/utils/publicChainClient';
import TreasuryHeader from '@/components/treasury/TreasuryHeader';
import TokenBalancesGrid from '@/components/treasury/TokenBalancesGrid';
import CurrentDistributions from '@/components/treasury/CurrentDistributions';
import HistoricalOverview from '@/components/treasury/HistoricalOverview';
import ActivityFeed from '@/components/treasury/ActivityFeed';
import GasPoolSection from '@/components/treasury/GasPoolSection';
import { SectionHeader } from '@/components/treasury/treasuryStyles';
import { useOrgTheme } from '@/hooks/useOrgTheme';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';

// Closed transaction forms should not initialize wallet services or authority
// queries. Their code and hooks are needed only after the corresponding action.
const ParticipationTokenModal = dynamic(() => import('@/components/treasury/ParticipationTokenModal'));
const DepositModal = dynamic(() => import('@/components/treasury/DepositModal'));
const CreateDistributionModal = dynamic(() => import('@/components/treasury/CreateDistributionModal'));
const GasPoolDepositModal = dynamic(() => import('@/components/treasury/GasPoolDepositModal'));

const BALANCE_OF_ABI = [
  {
    type: 'function',
    name: 'balanceOf',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
    stateMutability: 'view',
  },
];

const TreasuryPage = () => {
  const router = useRouter();
  const userDAO = useOrgName();
  const orgGate = useOrgGate();
  const po = usePOContext();
  const auth = useAuth();
  const {
    orgId,
    poContextLoading,
    poMembers,
    participationTokenAddress,
    taskManagerContractAddress: taskManagerAddress,
    hybridVotingContractAddress,
    subgraphUrl,
    hideTreasury,
    orgChainId,
  } = po;
  // "Propose a payout" submits a HybridVoting governance proposal, so the button
  // follows the on-chain proposal-creator hats — the gate createProposal enforces.
  const { canCreateProposal } = useVoteCreateGate();
  const { pageBackground } = useOrgTheme();
  // Deposits close their dialogs before the balance refresh finishes indexing.
  // Keep the notification and refresh lifecycle mounted here until we leave.
  const { executeWithNotification } = useTransactionWithNotification();

  // Redirect to dashboard if treasury is hidden (skip during tour to prevent bricking)
  const { isActive: isTourActive } = useTour();
  useEffect(() => {
    if (hideTreasury && !poContextLoading && !isTourActive) {
      router.replace(`/dashboard/?org=${encodeURIComponent(userDAO)}`);
    }
  }, [hideTreasury, poContextLoading, isTourActive, router, userDAO]);

  // A new account or destination must start with a blank deposit. Keep the
  // public ledger mounted so this does not repeat its balance/history reads.
  const depositScope = notificationIdentity({ auth, po });
  const { isOpen: isPTModalOpen, onOpen: onPTModalOpen, onClose: onPTModalClose } = useDisclosure();
  const { isOpen: isDepositOpen, onOpen: onDepositOpen, onClose: onDepositClose } = useDisclosure();
  const { isOpen: isBountyDepositOpen, onOpen: onBountyDepositOpen, onClose: onBountyDepositClose } = useDisclosure();
  const { isOpen: isCreateDistOpen, onOpen: onCreateDistOpen, onClose: onCreateDistClose } = useDisclosure();
  const { isOpen: isGasPoolDepositOpen, onOpen: onGasPoolDepositOpen, onClose: onGasPoolDepositClose } = useDisclosure();

  const { treasury, gasPool } = useTreasuryReadQueries({ orgId, subgraphUrl });
  const { data: treasuryData, loading: treasuryLoading, refetch } = treasury;
  const { data: gasPoolData, loading: gasPoolLoading, refetch: refetchGasPool } = gasPool;

  // Fetch paymaster hub address from infrastructure.
  // Per-chain client prevents cache poisoning: each endpoint has its own InMemoryCache.
  const orgClient = useMemo(() => getClient(subgraphUrl), [subgraphUrl]);
  const { data: infraData } = useQuery(FETCH_INFRASTRUCTURE_ADDRESSES, {
    client: orgClient,
    skip: !subgraphUrl,
  });
  const paymasterHubAddress = infraData?.poaManagerContracts?.[0]?.paymasterHubProxy || null;

  const isLoading = poContextLoading || treasuryLoading;

  // Extract data from query
  const paymentManager = treasuryData?.organization?.paymentManager;
  const distributions = useMemo(() => treasury.financialFacts?.distributions?.coverage.status === 'complete'
    ? [...treasury.financialFacts.distributions.data].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    : paymentManager?.distributions || [], [treasury.financialFacts, paymentManager]);
  const payments = useMemo(() => treasury.financialFacts?.payments?.coverage.status === 'complete'
    ? [...treasury.financialFacts.payments.data].sort((a, b) => Number(b.receivedAt) - Number(a.receivedAt))
    : paymentManager?.payments || [], [treasury.financialFacts, paymentManager]);
  const totalSupply = treasuryData?.organization?.participationToken?.totalSupply;

  // Gas pool events for the unified activity feed
  const gasConfig = gasPoolData?.paymasterOrgConfigs?.[0];
  const gasDepositEvents = gasConfig?.depositEvents || [];
  const gasUsageEvents = gasConfig?.usageEvents || [];

  // Historical activity includes completed tasks from deleted projects. The
  // subgraph retains those projects and tasks after ProjectDeleted; only the
  // live bounty view above is filtered to active projects.
  const completedTasks = useMemo(() => {
    if (treasury.financialFacts?.completed?.coverage.status === 'complete') return treasury.financialFacts.completed.data;
    const projects = treasuryData?.organization?.taskManager?.activityProjects || [];
    return projects.flatMap(p => p.tasks || []);
  }, [treasuryData, treasury.financialFacts]);

  // "Open" for the header count means genuinely claimable — an Active payout
  // whose pool is fully claimed must not be advertised as open.
  const activeDistributions = useMemo(
    () => distributions.filter(d => d.status === 'Active'),
    [distributions]
  );
  const openDistributionCount = useMemo(
    () => activeDistributions.filter(d =>
      !d.totalAmount || d.totalAmount === '0' ||
      BigInt(d.totalClaimed || '0') < BigInt(d.totalAmount)
    ).length,
    [activeDistributions]
  );

  const payoutsRef = useRef(null);
  const activityRef = useRef(null);
  const prefersReducedMotion = usePrefersReducedMotion();
  const scrollTo = section => {
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ behavior: prefersReducedMotion ? 'instant' : 'smooth', block: 'start' });
  };

  // ERC20 treasury balance fetching
  const [rawErc20Balances, setErc20Balances] = useState([]);
  const [rawBountyPoolBalances, setBountyPoolBalances] = useState([]);
  const [balancesLoading, setBalancesLoading] = useState(false);
  const [resolvedBalanceScope, setResolvedBalanceScope] = useState(null);
  // Tasks without a monetary reward carry a zero address. Only new, funded
  // assets should change the read plan when the full task history arrives.
  const extraPoolAssets = useMemo(() => {
    const configured = getBountyTokenOptions(orgChainId).map(t => t.address.toLowerCase());
    const promised = treasury.poolAssetRows || [];
    return [...new Set(promised.filter(row => hasBounty(row.bountyToken, row.bountyPayout))
      .map(row => row.bountyToken.toLowerCase()).filter(address => !configured.includes(address)))].sort().join(',');
  }, [orgChainId, treasury.poolAssetRows]);
  const balanceScope = [orgId, subgraphUrl, orgChainId, paymentManager?.id, taskManagerAddress, extraPoolAssets].join(':');
  const balanceScopeRef = useRef(balanceScope);
  balanceScopeRef.current = balanceScope;
  const balanceGeneration = useRef(0);
  const erc20Balances = useMemo(() => resolvedBalanceScope === balanceScope ? rawErc20Balances : [], [resolvedBalanceScope, balanceScope, rawErc20Balances]);
  const bountyPoolBalances = useMemo(() => resolvedBalanceScope === balanceScope ? rawBountyPoolBalances : [], [resolvedBalanceScope, balanceScope, rawBountyPoolBalances]);

  // What live tasks promise in bounties, per token — completeTask pays these
  // straight from the TaskManager's balance, so the ledger must show that pot.
  const committedBounties = useMemo(
    () => committedBountiesByToken(null, { snapshot: treasury.financialFacts?.promised,
      assets: getBountyTokenOptions(orgChainId).map(t => ({ chainId: orgChainId, address: t.address.toLowerCase(), decimals: t.decimals })) }),
    [treasury.financialFacts, orgChainId]
  );

  // Non-stable holdings are disclosed but excluded from the dollar estimate.
  const otherHoldings = useMemo(
    () => erc20Balances
      .filter(t => !t.isStable)
      .map(t => ({ symbol: t.symbol, amount: formatTokenAmount(t.balance || '0', t.decimals, 4) }))
      .filter(t => parseFloat(t.amount) > 0),
    [erc20Balances]
  );

  const fetchErc20Balances = useCallback(async () => {
    const request = ++balanceGeneration.current;
    const current = () => balanceScopeRef.current === balanceScope && balanceGeneration.current === request;
    if (!paymentManager?.id || !orgChainId) return;

    const tokens = getBountyTokenOptions(orgChainId);

    const poolTokens = extraPoolAssets ? [...tokens, ...extraPoolAssets.split(',').map(getTokenByAddress)] : tokens;
    const client = createPublicClientForChain(orgChainId);
    setBalancesLoading(true);
    try {
      // All holdings and the personal estimate refer to the same block.
      const blockNumber = await client?.getBlockNumber();
      if (!current()) return;
      if (blockNumber == null) throw new Error('No balance snapshot available');
      const readAll = (list, holder) => Promise.all(list.map(async token => {
        try {
          const balance = await client.readContract({
            address: token.address, abi: BALANCE_OF_ABI, functionName: 'balanceOf', args: [holder], blockNumber,
          });
          return { ...token, balance: balance.toString() };
        } catch {
          return { ...token, balance: null };
        }
      }));
      const [balances, poolBalances] = await Promise.all([
        readAll(tokens, paymentManager.id),
        taskManagerAddress ? readAll(poolTokens, taskManagerAddress) : [],
      ]);
      if (!current()) return;
      setErc20Balances(balances);
      setBountyPoolBalances(poolBalances);
    } catch {
      if (!current()) return;
      setErc20Balances(tokens.map(token => ({ ...token, balance: null })));
      setBountyPoolBalances(taskManagerAddress ? poolTokens.map(token => ({ ...token, balance: null })) : []);
    } finally {
      if (current()) {
        setResolvedBalanceScope(balanceScope);
        setBalancesLoading(false);
      }
    }
  }, [paymentManager?.id, orgChainId, taskManagerAddress, extraPoolAssets, balanceScope]);

  // Task-reward pool rows for the ledger: pool balance beside what live tasks
  // promise, so an underfunded pot is visible before a completion reverts.
  const bountyPool = useMemo(
    () => bountyPoolBalances.map((token) => {
      const committed = committedBounties ? committedBounties[token.address.toLowerCase()] || '0' : null;
      return {
        ...token,
        committed,
        shortfall: bountyShortfall(token.balance, committed),
      };
    }),
    [bountyPoolBalances, committedBounties]
  );

  // Fetch balances on initial load
  useEffect(() => {
    const sequence = balanceGeneration;
    fetchErc20Balances();
    return () => { sequence.current++; };
  }, [fetchErc20Balances]);

  // Refetch immediately — executeWithNotification already waited for the
  // subgraph to index the transaction block before emitting these events.
  // Apollo publishes refresh failures on the observed query. A failed
  // background read must not turn a confirmed deposit into a rejected action.
  const refreshLedger = useCallback(() => refetch().catch(() => {}), [refetch]);
  useRefreshSubscription(RefreshEvent.TREASURY_DEPOSITED, () => {
    refreshLedger();
    fetchErc20Balances();
  }, [refreshLedger, fetchErc20Balances]);

  useRefreshSubscription(RefreshEvent.GAS_POOL_DEPOSITED, () => {
    refetchGasPool().catch(() => {});
  }, [refetchGasPool]);

  const ledgerLoading = !!paymentManager?.id && !!orgChainId && (balancesLoading || resolvedBalanceScope !== balanceScope);
  const activityLoading = treasury.factsLoading || gasPoolLoading;
  const activityUnavailable = !!(treasury.error || treasury.factsError || gasPool.error)
    || !paymentManager || treasury.financialFacts?.payments?.coverage?.status !== 'complete'
    || treasury.financialFacts?.distributions?.coverage?.status !== 'complete';
  const activityCount = payments.length + distributions.length + gasDepositEvents.length + gasUsageEvents.length;
  const fundRewards = taskManagerAddress ? onBountyDepositOpen : undefined;

  if (orgGate) return orgGate;
  return (
    <>
      <Navbar />
      {isLoading ? (
        <Center minH="100vh" background={pageBackground()}>
          <CommunityLoadingState label="Loading your shared treasury…" />
        </Center>
      ) : (
        <main className={`poa-commons ${styles.page}`}>
          <TreasuryHeader
            memberCount={poMembers}
            activeDistributionCount={openDistributionCount}
            isAdmin={canCreateProposal}
            onCreateDistribution={onCreateDistOpen}
            onDeposit={paymentManager?.id ? onDepositOpen : undefined}
            onClaimScroll={() => scrollTo(payoutsRef)}
            otherHoldings={otherHoldings}
            ledgerBalances={erc20Balances}
            ledgerLoading={ledgerLoading}
            onRetry={paymentManager?.id ? fetchErc20Balances : refreshLedger}
          />
          <div className={styles.columns}>
            <section>
              <SectionHeader mb={0} after={fundRewards && (
                <button type="button" onClick={fundRewards} className={styles.link}>
                  <FiPlus aria-hidden /> Fund task rewards
                </button>
              )}>What we hold</SectionHeader>
              <TokenBalancesGrid
                totalSupply={totalSupply}
                onPTClick={onPTModalOpen}
                isLoading={ledgerLoading}
                isUnavailable={!paymentManager?.id}
                erc20Balances={erc20Balances}
                bountyPool={bountyPool}
                onFundBounties={fundRewards}
              />
            </section>
            <section className={styles.payouts} ref={payoutsRef} tabIndex={-1} aria-label="Payouts">
              <SectionHeader meta={openDistributionCount > 0 ? `${openDistributionCount} open to claim` : undefined}>
                Payouts
              </SectionHeader>
              <CurrentDistributions
                onViewHistory={distributions.length ? async () => {
                  await router.replace({ pathname: router.pathname, query: { ...router.query, activity: 'out' } },
                    undefined, { shallow: true, scroll: false });
                  scrollTo(activityRef);
                } : undefined}
                distributions={activeDistributions}
                paymentManagerAddress={paymentManager?.id}
                hybridVotingId={hybridVotingContractAddress}
                subgraphUrl={subgraphUrl}
                refetch={refreshLedger}
                isLoading={treasury.factsLoading}
                isUnavailable={!!treasury.error || !!treasury.factsError || !paymentManager || treasury.financialFacts?.distributions?.coverage?.status !== 'complete'}
              />
            </section>
            <section>
              <SectionHeader>Money in &amp; out</SectionHeader>
              <HistoricalOverview
                financialFacts={treasury.financialFacts}
                distributions={distributions}
                payments={payments}
                isLoading={treasury.factsLoading}
              />
            </section>
            <section>
              <GasPoolSection
                gasPoolData={gasPoolData}
                isLoading={gasPoolLoading}
                onDeposit={onGasPoolDepositOpen}
                paymasterHubAddress={paymasterHubAddress}
              />
            </section>
          </div>
          <section ref={activityRef} tabIndex={-1} aria-label="Recent activity" className={styles.payouts}>
            <SectionHeader meta={!activityLoading && !activityUnavailable && activityCount > 0
              ? `${activityCount} ${activityCount === 1 ? 'entry' : 'entries'}` : undefined}>
              Recent activity
            </SectionHeader>
            <ActivityFeed
              distributions={distributions}
              payments={payments}
              gasDepositEvents={gasDepositEvents}
              gasUsageEvents={gasUsageEvents}
              isLoading={activityLoading}
              isUnavailable={activityUnavailable}
            />
          </section>
        </main>
      )}

      {/* PT Stats Modal */}
      {isPTModalOpen && <ParticipationTokenModal
        isOpen={isPTModalOpen}
        onClose={onPTModalClose}
        totalSupply={totalSupply}
        completedTasks={completedTasks}
        historyFacts={treasury.financialFacts?.completed}
        tokenAddress={participationTokenAddress}
      />}

      {/* Deposit Modal (Treasury) */}
      {isDepositOpen && paymentManager?.id && <DepositModal
        key={`${depositScope}:${paymentManager.id}`}
        executeWithNotification={executeWithNotification}
        isOpen={isDepositOpen}
        onClose={onDepositClose}
        paymentManagerAddress={paymentManager?.id}
        orgChainId={orgChainId}
      />}

      {/* Deposit Modal (Task Bounties) */}
      {isBountyDepositOpen && taskManagerAddress && (
        <DepositModal
          key={`${depositScope}:${taskManagerAddress}`}
          executeWithNotification={executeWithNotification}
          isOpen={isBountyDepositOpen}
          onClose={onBountyDepositClose}
          paymentManagerAddress={paymentManager?.id}
          orgChainId={orgChainId}
          targetAddress={taskManagerAddress}
          targetLabel="the task-reward pool"
          useDirectTransfer
        />
      )}

      {/* Create Distribution Proposal Modal */}
      {isCreateDistOpen && <CreateDistributionModal
        isOpen={isCreateDistOpen}
        onClose={onCreateDistClose}
        paymentManagerAddress={paymentManager?.id}
        orgChainId={orgChainId}
        votingContractAddress={hybridVotingContractAddress}
      />}

      {/* Gas Pool Deposit Modal */}
      {isGasPoolDepositOpen && paymasterHubAddress && <GasPoolDepositModal
        key={`${depositScope}:${paymasterHubAddress}`}
        executeWithNotification={executeWithNotification}
        isOpen={isGasPoolDepositOpen}
        onClose={onGasPoolDepositClose}
        paymasterHubAddress={paymasterHubAddress}
      />}
    </>
  );
};

export default TreasuryPage;

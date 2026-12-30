import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ModalBody, ModalFooter, VStack, HStack, Text, Button, Select, Input,
  InputGroup, InputRightElement, Box, Alert, AlertIcon,
} from '@chakra-ui/react';
import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import TreasuryDialog from '@/components/treasury/TreasuryDialog';
import PulseLoader from "@/components/shared/PulseLoader";
import { FiCheck } from 'react-icons/fi';
import { useWeb3 } from '@/hooks/useWeb3Services';

import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { useAuth } from '@/context/authState';
import { usePOContext } from '@/context/POContext';
import { useIPFScontext } from '@/context/ipfsContext';
import { getBountyTokenOptions } from '@/util/tokens';
import { formatExactAmount } from '@/util/formatToken';
import { createPublicClientForChain } from '@/services/web3/utils/publicChainClient';
import { buildDistributionClaimsDocument, distributionClaimsDiscoveryMarker } from '@poa-box/core/metadata/distribution';
import { encodeIntent } from '@poa-box/core/tx/intent';
import { PaymentManagerAbi } from '@poa-box/core/abis/PaymentManager';
import { parseDecimalAmountToRaw, requireRawUint } from '@poa-box/core/amounts';
import { getNetworkByChainId } from '@/config/networks';
import { useOrgPotBalances } from '@/hooks/useOrgPotBalances';
import { paymentManagerAvailability } from '@/lib/voting/treasuryBatches';
import { buildDistributionTree, prepareDistributionSnapshot } from '@/util/merkleDistribution';
import { useQuery, gql } from '@apollo/client';
import { getClient } from '@/util/apolloClient';

const FETCH_PT_HOLDERS = gql`
  query FetchPTHolders($orgId: Bytes!) {
    organization(id: $orgId) {
      id
      users(first: 1000, where: { membershipStatus: Active }) {
        participationTokenBalance
        account {
          username
        }
      }
    }
  }
`;

const CreateDistributionModal = ({
  isOpen, onClose, paymentManagerAddress, orgChainId,
  votingContractAddress,
}) => {
  const { voting, executeWithNotification, isReady } = useWeb3();

  const { accountAddress, isAuthHydrated, sessionGeneration, isSessionCurrent } = useAuth();
  const { orgId, subgraphUrl, participationTokenAddress, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const { addToIpfs } = useIPFScontext();

  const [selectedToken, setSelectedToken] = useState(null);
  const [amount, setAmount] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('1440');
  const [isLoading, setIsLoading] = useState(false);
  const [step, setStep] = useState('form'); // form | building | submitting | success
  const [preparationError, setPreparationError] = useState(null);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const identityKey = [orgId, subgraphUrl, orgChainId, participationTokenAddress, paymentManagerAddress, votingContractAddress, accountAddress, isAuthHydrated, sessionGeneration, isOpen].join(':');
  const scopeKey = [identityKey,
    selectedToken?.address, amount, durationMinutes].join(':');
  const scopeEpoch = useRef({ key: scopeKey, generation: 0 });
  if (scopeEpoch.current.key !== scopeKey) {
    scopeEpoch.current = { key: scopeKey, generation: scopeEpoch.current.generation + 1 };
  }
  const generation = scopeEpoch.current.generation;
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const pots = useOrgPotBalances({ token: selectedToken?.address || '', decimals: selectedToken?.decimals || 18, enabled: isOpen && !!selectedToken });
  const availability = paymentManagerAvailability({ evidence: pots.planningEvidence });
  const tokens = useMemo(() => getBountyTokenOptions(orgChainId), [orgChainId]);

  // Fetch PT holders from subgraph.
  // Per-chain client prevents cache poisoning: each endpoint has its own InMemoryCache.
  const orgClient = useMemo(() => getClient(subgraphUrl), [subgraphUrl]);
  const { data: holderData } = useQuery(FETCH_PT_HOLDERS, {
    variables: { orgId },
    skip: !orgId || !isOpen,
    client: orgClient,
  });

  // Summarize once per result, not on every amount or duration edit. A full
  // page may omit members, so defer the estimate to the verified snapshot.
  const preview = useMemo(() => {
    const org = holderData?.organization;
    if (!orgId || org?.id?.toLowerCase() !== orgId.toLowerCase() || !org.users?.length || org.users.length >= 1000) return null;
    let count = 0;
    let total = 0n;
    let largest = 0n;
    let username;
    try {
      for (const user of org.users) {
        const balance = BigInt(requireRawUint(user.participationTokenBalance));
        if (!balance) continue;
        count++;
        total += balance;
        if (balance > largest) {
          largest = balance;
          username = user.account?.username;
        }
      }
    } catch { return null; }
    return count ? { count, total, largest, username } : null;
  }, [holderData, orgId]);

  // Reset on close
  const resetForm = useCallback(() => {
    setSelectedToken(null);
    setAmount('');
    setDurationMinutes('1440');
    setIsLoading(false);
    setStep('form');
    setPreparationError(null);
  }, []);

  useEffect(() => {
    resetForm();
  }, [identityKey, resetForm]);

  // The planning reader already observes this balance at the same block as
  // commitments. A second latest read could disagree and used to show false zero.
  const formattedBalance = pots.paymentManager == null ? 'Unavailable'
    : formatExactAmount(pots.paymentManager, selectedToken?.decimals ?? 18);

  const weiAmount = useMemo(() => {
    if (!amount || !selectedToken) return null;
    try { return parseDecimalAmountToRaw(amount, selectedToken.decimals); }
    catch { return null; }
  }, [amount, selectedToken]);
  const validAmount = weiAmount !== null && BigInt(weiAmount) > 0n &&
    availability.status === 'ready' && BigInt(weiAmount) <= BigInt(availability.spendable);

  const handleSubmit = async () => {
    if (scopeRef.current !== scopeKey || scopeEpoch.current.generation !== generation || busy.current || !mounted.current || !isOpen || !validAmount || !voting || !isReady || !accountAddress || isAuthHydrated === false || isSessionCurrent?.() === false || !votingContractAddress) return;

    busy.current = true;
    setIsLoading(true);
    setStep('building');
    setPreparationError(null);
    const current = () => mounted.current && scopeRef.current === scopeKey && scopeEpoch.current.generation === generation && isSessionCurrent?.() !== false;

    try {
      const refreshed = await pots.refetch();
      if (!current()) return;
      const freshAvailability = paymentManagerAvailability({ evidence: refreshed?.planningEvidence });
      if (freshAvailability.status !== 'ready' || BigInt(weiAmount) > BigInt(freshAvailability.spendable)) {
        throw new Error('Treasury details changed');
      }
      const client = createPublicClientForChain(orgChainId);
      const snapshot = await prepareDistributionSnapshot({ apollo: orgClient, client, chainId: orgChainId, orgId,
        holderContract: participationTokenAddress, paymentManager: paymentManagerAddress, endpoint: subgraphUrl,
        rpcEndpoint: getNetworkByChainId(orgChainId).rpcUrl });
      if (!current()) return;

      const treeResult = buildDistributionTree(snapshot.holders, weiAmount, snapshot.evidence);
      const checkpointBlock = snapshot.evidence.checkpoint.number;

      // 3. Upload merkle tree to IPFS
      const treeIpfsData = buildDistributionClaimsDocument({
        token: selectedToken.address,
        tokenSymbol: selectedToken.symbol,
        totalAmount: weiAmount,
        checkpointBlock,
        merkleRoot: treeResult.root,
        claims: treeResult.claims,
        createdAt: Date.now(),
      });
      const ipfsResult = await addToIpfs(JSON.stringify(treeIpfsData));
      const treeCid = ipfsResult.path;
      if (!current()) return;

      const callData = encodeIntent({ to: paymentManagerAddress, abi: PaymentManagerAbi, method: 'createDistribution',
        args: [selectedToken.address, weiAmount, treeResult.root, checkpointBlock], meta: { domain: 'treasury', action: 'createDistribution' } }).data;
      const marker = distributionClaimsDiscoveryMarker({ chainId: orgChainId, orgId, paymentManager: paymentManagerAddress,
        cid: treeCid, merkleRoot: treeResult.root, token: selectedToken.address, totalAmount: weiAmount, checkpointBlock });

      // 5. Build proposal batches: [yes: execute, no: do nothing]
      const batches = [
        [{ target: paymentManagerAddress, value: '0', data: callData }],
        [],
      ];

      // 6. Submit governance proposal
      setStep('submitting');
      const proposalData = {
        name: `Distribute ${amount} ${selectedToken.symbol}`,
        description: `Proportional distribution of ${amount} ${selectedToken.symbol} to ${treeResult.holderCount} ${tokenLabel} ${treeResult.holderCount === 1 ? 'holder' : 'holders'} based on their balances. ${marker}`,
        durationMinutes: parseInt(durationMinutes) || 1440,
        numOptions: 2,
        optionNames: ['Approve Distribution', 'Reject'],
        batches,
        hatIds: [],
      };

      const result = await executeWithNotification(
        () => {
          if (!current()) throw new Error('Your account or organization changed. Try again.');
          return voting.createHybridProposal(votingContractAddress, proposalData);
        },
        {
          pendingMessage: 'Creating payout proposal…',
          successMessage: 'Payout proposal created. Members can now vote.',
        }
      );

      if (!current()) return;
      if (result.success) {
        setStep('success');
        setTimeout(() => { if (current()) onClose(); }, 2000);
      } else {
        setStep('form');
      }
    } catch {
      if (current()) {
        setPreparationError('Payout details could not be prepared. Refresh the treasury details and try again.');
        setStep('form');
      }
    } finally {
      busy.current = false;
      if (current()) setIsLoading(false);
    }
  };

  const showAmountError = Boolean(amount && selectedToken && !pots.loading && !validAmount);

  return (
    <TreasuryDialog isOpen={isOpen} onClose={onClose} size="lg" busy={isLoading} title="Propose a payout">
      <ModalBody py={5} px={{ base: 4, sm: 6 }}>
        {step === 'success' ? (
          <VStack role="status" spacing={4} py={8}>
            <Box w="64px" h="64px" borderRadius="full" bg="green.700" display="flex" alignItems="center" justifyContent="center">
              <FiCheck size={32} color="white" />
            </Box>
            <Text fontSize="xl" fontWeight="bold">Proposal Created!</Text>
            <Text color="var(--commons-muted)" textAlign="center">
              Members can now vote on the {amount} {selectedToken?.symbol} payout.
            </Text>
          </VStack>
        ) : step === 'building' || step === 'submitting' ? (
          <VStack role="status" spacing={4} py={8}>
            <PulseLoader size="xl" color="var(--commons-violet)" />
            <Text fontSize="lg" fontWeight="bold">
              {step === 'building' ? 'Preparing member payouts...' : 'Creating proposal...'}
            </Text>
            <Text color="var(--commons-muted)" textAlign="center" fontSize="sm">
              {step === 'building'
                ? 'Checking eligible members and their balances…'
                : 'Confirm the request when prompted.'}
            </Text>
          </VStack>
        ) : (
          <VStack spacing={5}>
            <Text fontSize="sm" color="var(--commons-muted)">
              If the vote passes, eligible members can claim a payout based on their {tokenLabel} balance.
            </Text>
            {(preparationError || pots.error || (selectedToken && !pots.loading && availability.status !== 'ready')) && (
              <Alert status="warning" borderRadius="md" alignItems="start">
                <AlertIcon />
                <Box>
                  <Text fontSize="sm">{preparationError || 'Treasury details are unavailable. Refresh before creating a proposal.'}</Text>
                  <Button mt={2} size="sm" onClick={() => { setPreparationError(null); void pots.refetch(); }} isDisabled={pots.loading}>Refresh treasury details</Button>
                </Box>
              </Alert>
            )}

            {/* Token selector */}
            <Box w="100%">
              <Text as="label" htmlFor="payout-asset" display="block" mb={2} fontSize="sm" fontWeight="600" color="var(--commons-ink)">Asset</Text>
              <Select
                id="payout-asset"
                placeholder="Select asset"
                value={selectedToken?.address || ''}
                onChange={(e) => {
                  const token = tokens.find(t => t.address === e.target.value) || null;
                  setSelectedToken(token);
                  setAmount('');
                }}
              >
                {tokens.map(t => (
                  <option key={t.address} value={t.address}>
                    {t.symbol} · {t.name}
                  </option>
                ))}
              </Select>
            </Box>

            {/* Amount */}
            <Box w="100%">
              <HStack justify="space-between" flexWrap="wrap" mb={2}>
                <Text as="label" htmlFor="payout-amount" fontSize="sm" fontWeight="600" color="var(--commons-ink)">Total payout</Text>
                {selectedToken && (
                  <Text fontSize="xs" color="var(--commons-muted)">
                    Deposits account: {pots.loading ? 'Checking…' : formattedBalance} {selectedToken.symbol}
                  </Text>
                )}
              </HStack>
              <InputGroup>
                <Input
                  id="payout-amount" inputMode="decimal" pr={selectedToken ? 20 : 4}
                  type="number" placeholder="0.00" value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  isDisabled={!selectedToken}
                  isInvalid={showAmountError}
                  aria-describedby={showAmountError ? 'payout-amount-error' : undefined}
                  step="any"
                />
                {selectedToken && (
                  <InputRightElement w="auto" pr={3} pointerEvents="none">
                    <Text fontSize="sm" color="var(--commons-muted)" fontWeight="medium">{selectedToken.symbol}</Text>
                  </InputRightElement>
                )}
              </InputGroup>
              {selectedToken && !pots.loading && availability.status === 'ready' && availability.spendable !== pots.paymentManager && (
                <Text fontSize="sm" color="var(--commons-muted)" mt={1}>
                  Available after existing commitments: {formatExactAmount(availability.spendable, selectedToken.decimals)} {selectedToken.symbol}
                </Text>
              )}
              {showAmountError && (
                <Text id="payout-amount-error" role="alert" fontSize="sm" color="red.700" mt={1}>
                  {Number(amount) <= 0 ? 'Must be greater than 0' : weiAmount === null
                    ? `Enter an amount with up to ${selectedToken.decimals} decimal places.` : availability.status !== 'ready'
                    ? 'Refresh the treasury details before proposing a payout.' : 'Exceeds the amount available for payouts'}
                </Text>
              )}
            </Box>

            {/* Voting duration */}
            <Box w="100%">
              <Text as="label" htmlFor="payout-duration" display="block" mb={2} fontSize="sm" fontWeight="600" color="var(--commons-ink)">Voting duration</Text>
              <Select
                id="payout-duration"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
              >
                <option value="60">1 hour</option>
                <option value="720">12 hours</option>
                <option value="1440">24 hours</option>
                <option value="4320">3 days</option>
                <option value="10080">7 days</option>
              </Select>
            </Box>

            {/* Holder preview */}
            <Box w="100%" bg="blue.50" borderRadius="md" p={3}>
              <Text fontSize="sm" color="var(--commons-ink)" fontWeight="600" mb={1}>Payout preview</Text>
              <Text fontSize="sm" color="var(--commons-muted)">
                {preview
                  ? `${preview.count} ${tokenLabel} ${preview.count === 1 ? 'holder' : 'holders'}. Eligibility and balances are checked when you create the proposal.`
                  : 'Eligible members and balances will be checked when you create the proposal.'}
              </Text>
              {preview && selectedToken && validAmount && (
                <Text fontSize="sm" color="var(--commons-muted)" mt={1}>
                  Largest estimated payout: {formatExactAmount((preview.largest * BigInt(weiAmount) / preview.total).toString(), selectedToken.decimals)} {selectedToken.symbol}
                  {preview.username ? ` (${preview.username})` : ''}
                </Text>
              )}
            </Box>
          </VStack>
        )}
      </ModalBody>

      {step === 'form' && (
        <ModalFooter borderTop="1px solid" borderColor="var(--commons-line)" gap={2} px={{ base: 4, sm: 6 }} flexWrap="wrap">
          <Button variant="ghost" minH="44px" px={{ base: 2, sm: 4 }} color="var(--commons-muted)" onClick={onClose} isDisabled={isLoading}>Cancel</Button>
          <Button
            {...commonsPrimaryProps}
            onClick={handleSubmit}
            isDisabled={!validAmount || isLoading || !isReady || !accountAddress || isAuthHydrated === false || !votingContractAddress}
            isLoading={isLoading}
          >
            Create Proposal
          </Button>
        </ModalFooter>
      )}
    </TreasuryDialog>
  );
};

export default CreateDistributionModal;

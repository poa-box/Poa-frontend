import React, { useState } from 'react';
import {
  ModalBody,
  ModalFooter,
  VStack,
  HStack,
  Text,
  Button,
  Select,
  Input,
  InputGroup,
  InputRightElement,
  Box,
  Link,
} from '@chakra-ui/react';
import DepositStatus from '@/components/treasury/DepositStatus';
import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import TreasuryDialog from '@/components/treasury/TreasuryDialog';
import PulseLoader from "@/components/shared/PulseLoader";
import { FiAward, FiBriefcase, FiCheck, FiChevronRight } from 'react-icons/fi';
import NextLink from 'next/link';
import { useOrgName } from '@/hooks/useOrgName';
import { orgUrl } from '@/util/orgUrl';
import { useWeb3Services } from '@/hooks/useWeb3Services';
import { useAuth } from '@/context/authState';
import { useVoteCreateGate } from '@/hooks/useVoteCreateGate';
import { FUND_BOUNTIES_DEEP_LINK } from '@/lib/voting/treasuryBatches';
import { RefreshEvent } from '@/context/RefreshContext';
import { getBountyTokenOptions } from '@/util/tokens';
import { formatExactAmount } from '@/util/formatToken';
import { useDepositSubmission, useDepositFunds, depositAmount } from '@/components/treasury/useDepositFunds';

const DepositModal = ({
  executeWithNotification,
  isOpen,
  onClose,
  paymentManagerAddress,
  orgChainId,
  taskManagerAddress,
}) => {
  const [destination, setDestination] = useState(null);
  const choices = [
    { id: 'treasury', address: paymentManagerAddress, title: 'Treasury funds', icon: FiBriefcase,
      description: 'Save for shared expenses and payouts members vote on.' },
    { id: 'tasks', address: taskManagerAddress, title: 'Task rewards', icon: FiAward,
      description: 'Pay members when they complete rewarded tasks.' },
  ].filter(choice => choice.address);
  const selected = choices.find(choice => choice.id === destination);
  const depositTarget = selected?.address;
  const useDirectTransfer = selected?.id === 'tasks';
  const depositLabel = useDirectTransfer ? 'the task-reward pool' : 'the treasury';
  const services = useWeb3Services();
  const { treasury, isReady } = services;
  const auth = useAuth();
  const { accountAddress } = auth;
  const orgName = useOrgName();
  // The direct-transfer variant moves the MEMBER's own tokens. A member who can
  // open binding votes gets the other door too: move the GROUP's money by vote.
  const { canCreateProposal } = useVoteCreateGate();
  const proposeMoveHref = useDirectTransfer && canCreateProposal && orgName
    ? orgUrl(orgName, 'voting', { propose: FUND_BOUNTIES_DEEP_LINK })
    : null;

  const [selectedToken, setSelectedToken] = useState(null);
  const [amount, setAmount] = useState('');
  const submitting = useDepositSubmission();
  const [step, setStep] = useState('form'); // 'form' | 'approving' | 'depositing' | 'success'

  const tokens = getBountyTokenOptions(orgChainId);

  const isLoading = step === 'depositing' || step === 'approving';
  const funds = useDepositFunds({
    enabled: isOpen && !!selectedToken && !!depositTarget,
    chainId: orgChainId, account: accountAddress, asset: selectedToken?.address,
    spender: useDirectTransfer ? null : depositTarget,
  });
  const { raw: weiAmount, error } = depositAmount(amount, selectedToken?.decimals, funds.balance);
  const canDeposit = !!depositTarget && !!weiAmount && !!treasury && isReady && !isLoading;

  const goBack = () => {
    if (submitting.current || step !== 'form') return;
    setAmount('');
    setSelectedToken(null);
    setDestination(null);
  };

  const handleTokenChange = (e) => {
    setSelectedToken(tokens.find(t => t.address === e.target.value) || null);
    setAmount('');
  };

  const handleDeposit = async () => {
    if (!canDeposit || submitting.current) return;
    submitting.current = true;
    try {
      if (useDirectTransfer) {
        // Direct ERC20 transfer (e.g., funding TaskManager for bounties)
        setStep('depositing');
        const transferResult = await executeWithNotification(
          () => treasury.transferERC20(
            selectedToken.address,
            depositTarget,
            weiAmount
          ),
          {
            pendingMessage: `Sending ${amount} ${selectedToken.symbol} to ${depositLabel}...`,
            successMessage: `Sent ${amount} ${selectedToken.symbol} to ${depositLabel}!`,
            refreshEvent: RefreshEvent.TREASURY_DEPOSITED,
            refreshData: { token: selectedToken.symbol, amount },
          }
        );

        if (transferResult.success) {
          setStep('success');
        } else {
          setStep('form');
        }
      } else {
        // Standard approve + deposit flow (PaymentManager)
        if (BigInt(funds.allowance) < BigInt(weiAmount)) {
          setStep('approving');
          const approveResult = await executeWithNotification(
            () => treasury.approveToken(
              selectedToken.address,
              depositTarget,
              weiAmount
            ),
            {
              pendingMessage: `Approving ${selectedToken.symbol}...`,
              successMessage: `${selectedToken.symbol} approved!`,
            }
          );

          // The destination can change even within the same account and organization.
          if (!submitting.current) return;
          if (!approveResult.success) {
            setStep('form');
            return;
          }
          funds.approved(weiAmount);
        }

        setStep('depositing');
        const depositResult = await executeWithNotification(
          () => treasury.depositERC20(
            depositTarget,
            selectedToken.address,
            weiAmount
          ),
          {
            pendingMessage: `Depositing ${amount} ${selectedToken.symbol}...`,
            successMessage: `Deposited ${amount} ${selectedToken.symbol} to ${depositLabel}!`,
            refreshEvent: RefreshEvent.TREASURY_DEPOSITED,
            refreshData: { token: selectedToken.symbol, amount },
          }
        );

        if (depositResult.success) {
          setStep('success');
        } else {
          setStep('form');
        }
      }
    } catch (error) {
      console.error('Deposit failed:', error);
      setStep('form');
    } finally {
      submitting.current = false;
    }
  };

  return (
    <TreasuryDialog isOpen={isOpen} onClose={onClose} busy={isLoading} autoClose={step === 'success'} title={selected ? `Deposit to ${selected.title}` : 'Where should the money go?'}>
      <ModalBody py={5} px={{ base: 4, sm: 6 }}>
        {!selected ? (
          <VStack spacing={3} align="stretch">
            {choices.map(({ id, title, description, icon: Icon }, index) => (
              <Button
                key={id}
                type="button"
                autoFocus={index === 0}
                onClick={() => setDestination(id)}
                variant="outline"
                h="auto"
                p={4}
                gap={3}
                textAlign="left"
                whiteSpace="normal"
                borderRadius="lg"
                borderColor="var(--commons-line)"
                color="var(--commons-ink)"
                _hover={{ bg: 'blue.50', borderColor: 'var(--commons-link)' }}
                _focusVisible={{ borderColor: 'var(--commons-link)' }}
              >
                <Box as="span" color="var(--commons-violet)">
                  <Icon size={22} aria-hidden />
                </Box>
                <Box as="span" flex="1">
                  {title}
                  <Text as="span" display="block" mt={1} color="var(--commons-muted)" fontSize="sm" fontWeight="normal" lineHeight="short">
                    {description}
                  </Text>
                </Box>
                <FiChevronRight aria-hidden color="var(--commons-link)" />
              </Button>
            ))}
          </VStack>
        ) : step === 'success' ? (
          <VStack role="status" spacing={4} py={8}>
            <Box
              w="64px"
              h="64px"
              borderRadius="full"
              bg="green.700"
              display="flex"
              alignItems="center"
              justifyContent="center"
            >
              <FiCheck size={32} color="white" />
            </Box>
            <Text fontSize="xl" fontWeight="bold">
              Deposit complete
            </Text>
            <Text color="var(--commons-muted)" textAlign="center">
              {amount} {selectedToken?.symbol} has been deposited to {depositLabel}.
            </Text>
          </VStack>
        ) : step === 'approving' || step === 'depositing' ? (
          <VStack role="status" spacing={4} py={8}>
            <PulseLoader size="xl" color="var(--commons-violet)" />
            <Text fontSize="lg" fontWeight="bold">
              {step === 'approving'
                ? `Approving ${selectedToken?.symbol}...`
                : `Depositing ${amount} ${selectedToken?.symbol}...`}
            </Text>
            <Text color="var(--commons-muted)" textAlign="center" fontSize="sm">
              Confirm the request when prompted.
            </Text>
          </VStack>
        ) : (
          <VStack spacing={5}>
            {useDirectTransfer && (
              <Box
                w="100%"
                p={3}
                borderRadius="md"
                bg="blue.50"
                data-testid="fund-bounties-disclosure"
              >
                <Text fontSize="sm" color="var(--commons-ink)">
                  This sends <strong>your own funds</strong> to {depositLabel}.
                </Text>
                {proposeMoveHref && (
                  <Text fontSize="sm" color="var(--commons-muted)" mt={1}>
                    <Link
                      as={NextLink}
                      href={proposeMoveHref}
                      prefetch={false}
                      color="var(--commons-link)"
                      fontWeight="medium"
                      data-testid="fund-bounties-propose-link"
                    >
                      Propose using treasury funds instead →
                    </Link>
                  </Text>
                )}
              </Box>
            )}
            {/* Token selector */}
            <Box w="100%">
              <Text as="label" htmlFor="deposit-asset" display="block" mb={2} fontSize="sm" fontWeight="600" color="var(--commons-ink)">
                Asset
              </Text>
              <Select
                autoFocus
                id="deposit-asset"
                placeholder="Select asset"
                value={selectedToken?.address || ''}
                onChange={handleTokenChange}
              >
                {tokens.map(token => (
                  <option key={token.address} value={token.address}>
                    {token.symbol} · {token.name}
                  </option>
                ))}
              </Select>
            </Box>

            {/* Amount input */}
            <Box w="100%">
              <HStack justify="space-between" flexWrap="wrap" mb={2}>
                <Text as="label" htmlFor="deposit-amount" fontSize="sm" fontWeight="600" color="var(--commons-ink)">
                  Amount
                </Text>
                {selectedToken && (
                  <HStack spacing={1}>
                    <Text fontSize="xs" color="var(--commons-muted)">
                      {funds.balance != null ? `Balance: ${formatExactAmount(funds.balance, selectedToken.decimals)}` : funds.loading ? 'Checking balance…' : ''}
                    </Text>
                    <Button
                      size="xs"
                      variant="ghost"
                      color="var(--commons-link)" minH="36px"
                      onClick={() => setAmount(formatExactAmount(funds.balance, selectedToken.decimals))}
                      isDisabled={!funds.balance || funds.balance === '0'}
                    >
                      Max
                    </Button>
                  </HStack>
                )}
              </HStack>
              <InputGroup>
                <Input
                  id="deposit-amount"
                  inputMode="decimal"
                  pr={selectedToken ? 20 : 4}
                  type="text"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  isDisabled={!accountAddress || !selectedToken}
                />
                {selectedToken && (
                  <InputRightElement w="auto" pr={3} pointerEvents="none">
                    <Text fontSize="sm" color="var(--commons-muted)" fontWeight="medium">
                      {selectedToken.symbol}
                    </Text>
                  </InputRightElement>
                )}
              </InputGroup>
            </Box>

            <DepositStatus auth={auth} services={services} funds={funds} error={error} />
          </VStack>
        )}
      </ModalBody>

      {step === 'form' && (
        <ModalFooter borderTop="1px solid" borderColor="var(--commons-line)" gap={2} px={{ base: 4, sm: 6 }} flexWrap="wrap">
          {selected && (
            <Button variant="ghost" minH="44px" px={{ base: 2, sm: 4 }} color="var(--commons-muted)" mr="auto" onClick={goBack}>Back</Button>
          )}
          <Button variant="ghost" minH="44px" px={{ base: 2, sm: 4 }} color="var(--commons-muted)" onClick={onClose} isDisabled={isLoading}>
            Cancel
          </Button>
          {selected && (
            <Button {...commonsPrimaryProps} onClick={handleDeposit} isDisabled={!canDeposit} isLoading={isLoading}>
              Deposit
            </Button>
          )}
        </ModalFooter>
      )}
    </TreasuryDialog>
  );
};

export default DepositModal;

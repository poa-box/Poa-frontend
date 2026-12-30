import { useAccount } from '@/context/WalletContext';
import React, { useState } from 'react';
import {
  ModalBody,
  ModalFooter,
  VStack,
  HStack,
  Text,
  Button,
  Input,
  InputGroup,
  InputRightElement,
  Spinner,
  Box,
} from '@chakra-ui/react';
import DepositStatus from '@/components/treasury/DepositStatus';
import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import TreasuryDialog from '@/components/treasury/TreasuryDialog';
import { FiCheck, FiAlertTriangle } from 'react-icons/fi';
import { useWeb3Services } from '@/hooks/useWeb3Services';
import { useAuth } from '@/context/authState';
import { usePOContext } from '@/context/POContext';
import { RefreshEvent } from '@/context/RefreshContext';
import { getNetworkByChainId } from '@/config/networks';
import { formatExactAmount } from '@/util/formatToken';
import { useDepositSubmission, useDepositFunds, depositAmount } from '@/components/treasury/useDepositFunds';

const GasPoolDepositModal = ({ isOpen, onClose, paymasterHubAddress, executeWithNotification }) => {
  const services = useWeb3Services();
  const { treasury, isReady } = services;
  const auth = useAuth();
  const { accountAddress, isPasskeyUser } = auth;
  const { chain: walletChain } = useAccount();
  const { orgId, orgChainId } = usePOContext();

  const network = getNetworkByChainId(orgChainId);
  const nativeSymbol = network?.nativeCurrency?.symbol || 'ETH';
  const networkName = network?.name || 'Unknown';

  // EOA users must have their wallet connected to the org's chain
  const isChainMismatch = !isPasskeyUser && walletChain && orgChainId && walletChain.id !== orgChainId;

  const [amount, setAmount] = useState('');
  const submitting = useDepositSubmission();
  const [step, setStep] = useState('form'); // 'form' | 'depositing' | 'success'

  const isLoading = step === 'depositing';
  const funds = useDepositFunds({ enabled: isOpen && !!paymasterHubAddress, chainId: orgChainId, account: accountAddress });
  const { raw: weiAmount, error } = depositAmount(amount, 18, funds.balance);
  // Keep the existing network fee buffer when filling Max.
  const max = BigInt(funds.balance ?? 0) - 10n ** 15n;
  const canDeposit = !!weiAmount && !!treasury && isReady && !isLoading && !isChainMismatch;

  const handleDeposit = async () => {
    if (!canDeposit || submitting.current) return;
    submitting.current = true;
    try {
      setStep('depositing');
      const result = await executeWithNotification(
        () => treasury.depositToGasPool(paymasterHubAddress, orgId, weiAmount),
        {
          pendingMessage: `Adding ${amount} ${nativeSymbol} for network fees…`,
          successMessage: `Added ${amount} ${nativeSymbol} for network fees.`,
          refreshEvent: RefreshEvent.GAS_POOL_DEPOSITED,
          refreshData: { amount },
        }
      );

      if (result.success) {
        setStep('success');
      } else {
        setStep('form');
      }
    } catch (error) {
      console.error('Gas pool deposit failed:', error);
      setStep('form');
    } finally {
      submitting.current = false;
    }
  };

  return (
    <TreasuryDialog isOpen={isOpen} onClose={onClose} busy={isLoading} autoClose={step === 'success'} title="Fund network fees">
      <ModalBody py={5} px={{ base: 4, sm: 6 }}>
        {step === 'success' ? (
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
              {amount} {nativeSymbol} added for network fees.
            </Text>
          </VStack>
        ) : step === 'depositing' ? (
          <VStack role="status" spacing={4} py={8}>
            <Spinner size="xl" color="var(--commons-violet)" />
            <Text fontSize="lg" fontWeight="bold">
              Depositing {amount} {nativeSymbol}...
            </Text>
            <Text color="var(--commons-muted)" textAlign="center" fontSize="sm">
              Confirm the request when prompted.
            </Text>
          </VStack>
        ) : (
          <VStack spacing={5}>
            <Text fontSize="sm" color="var(--commons-muted)">
              Add {nativeSymbol} on {networkName} to cover network fees when members vote or claim rewards.
            </Text>

            {isChainMismatch && (
              <HStack
                w="100%"
                p={3}
                bg="orange.50"
                borderRadius="lg"
                border="1px solid"
                borderColor="orange.200"
                spacing={3}
              >
                <FiAlertTriangle color="#9c4221" size={18} style={{ flexShrink: 0 }} />
                <Text fontSize="sm" color="orange.900">
                  Your wallet is connected to {walletChain?.name || 'a different network'}.
                  Please switch to <strong>{networkName}</strong> to deposit.
                </Text>
              </HStack>
            )}

            {/* Amount input */}
            <Box w="100%">
              <HStack justify="space-between" flexWrap="wrap" mb={2}>
                <Text as="label" htmlFor="fees-amount" fontSize="sm" fontWeight="600" color="var(--commons-ink)">
                  Amount
                </Text>
                <HStack spacing={1}>
                  <Text fontSize="xs" color="var(--commons-muted)">
                    {funds.balance != null ? `Balance: ${formatExactAmount(funds.balance, 18)} ${nativeSymbol}` : funds.loading ? 'Checking balance…' : ''}
                  </Text>
                  <Button
                    size="xs"
                    variant="ghost"
                    color="var(--commons-link)" minH="36px"
                    onClick={() => setAmount(formatExactAmount(max, 18))}
                    isDisabled={max <= 0n}
                  >
                    Max
                  </Button>
                </HStack>
              </HStack>
              <InputGroup>
                <Input
                  id="fees-amount"
                  isDisabled={!accountAddress}
                  inputMode="decimal"
                  pr={20}
                  type="text"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <InputRightElement w="auto" pr={3} pointerEvents="none">
                  <Text fontSize="sm" color="var(--commons-muted)" fontWeight="medium">
                    {nativeSymbol}
                  </Text>
                </InputRightElement>
              </InputGroup>
            </Box>

            <DepositStatus auth={auth} services={services} funds={funds} error={error} chainMismatch={isChainMismatch} />
          </VStack>
        )}
      </ModalBody>

      {step === 'form' && (
        <ModalFooter borderTop="1px solid" borderColor="var(--commons-line)" gap={2} px={{ base: 4, sm: 6 }} flexWrap="wrap">
          <Button variant="ghost" minH="44px" px={{ base: 2, sm: 4 }} color="var(--commons-muted)" onClick={onClose} isDisabled={isLoading}>
            Cancel
          </Button>
          <Button
            {...commonsPrimaryProps}
            onClick={handleDeposit}
            isDisabled={!canDeposit}
            isLoading={isLoading}
          >
            Deposit
          </Button>
        </ModalFooter>
      )}
    </TreasuryDialog>
  );
};

export default GasPoolDepositModal;

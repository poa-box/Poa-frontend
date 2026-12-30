import { useAccount, useSwitchChain, useConfig, getConnectorClient, clientToSigner } from '@/context/WalletContext';
/**
 * TransferModal
 * Modal for transferring ERC20 tokens to any address.
 * Supports both EOA (wagmi signer) and passkey (self-funded UserOp) flows.
 * Pre-flight gas check prevents cryptic bundler errors.
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  VStack,
  HStack,
  Text,
  Input,
  Button,
  Alert,
  AlertIcon,
  Badge,
  Spinner,
  InputGroup,
  InputRightElement,
} from '@chakra-ui/react';
import { commonsDialogProps, commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { useAuth } from '@/context/authState';
import { parseDecimalAmountToRaw } from '@poa-box/core/amounts';
import { formatExactAmount } from '@/util/formatToken';
import { useOrganizationWriteScope } from '@/lib/organization/useOrganizationWriteScope';
import { useTransactionWithNotification } from '@/hooks/useTransactionWithNotification';

const isValidAddress = (addr) => /^0x[0-9a-fA-F]{40}$/.test(addr);

function TransferModal({ isOpen, onClose, token, accountAddress, nativeBalance, onSuccess, onBackgroundSuccess }) {
  const { isPasskeyUser, passkeyState, accountAddress: resolvedAccount, isSessionCurrent, isAuthHydrated } = useAuth();
  const { executeWithNotification } = useTransactionWithNotification();
  const sendingRef = useRef(false);
  const captureScope = useOrganizationWriteScope({ orgId: `${isOpen}:${token?.address}:${passkeyState?.rawCredentialId}`, chainId: token?.chainId, account: resolvedAccount });
  const { switchChainAsync } = useSwitchChain();
  const wagmiConfig = useConfig();
  const { chain: currentChain } = useAccount();

  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [step, setStep] = useState('form'); // form | sending | success
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  // Reset form when a different token is selected
  useEffect(() => {
    setRecipient('');
    setAmount('');
    setStep('form');
    setError(null);
  }, [token?.address, token?.chainId, accountAddress, isOpen]);

  const hasGas = useMemo(() => {
    if (!nativeBalance) return false;
    return BigInt(nativeBalance) > 0n;
  }, [nativeBalance]);

  const parsedAmount = useMemo(() => {
    if (!amount || !token) return 0n;
    try {
      return BigInt(parseDecimalAmountToRaw(amount, token.decimals));
    } catch {
      return 0n;
    }
  }, [amount, token]);

  const balanceBigInt = useMemo(() => {
    if (!token?.balance) return 0n;
    return BigInt(token.balance);
  }, [token]);

  const canSend = isValidAddress(recipient) && parsedAmount > 0n && parsedAmount <= balanceBigInt && hasGas && step === 'form' && !pending;

  const handleMax = () => {
    if (!token) return;
    const formatted = formatExactAmount(token.balance, token.decimals);
    setAmount(formatted);
  };

  const handleClose = () => {
    setRecipient('');
    setAmount('');
    setStep('form');
    setError(null);
    onClose();
  };

  const handleSend = async () => {
    if (!canSend || sendingRef.current) return;
    sendingRef.current = true;
    const scope = captureScope();
    const guard = () => {
      scope.assertCurrent();
      if (isAuthHydrated === false || !resolvedAccount || resolvedAccount.toLowerCase() !== accountAddress?.toLowerCase()
        || (isSessionCurrent && !isSessionCurrent())) throw new Error('Your account changed. Please sign in and try again.');
    };
    setStep('sending');
    setPending(true);
    setError(null);
    try {
      const { createAccountTransferService } = await import('@/services/web3/domain/AccountTransferService');
      guard();
      const service = await createAccountTransferService({ chainId: token.chainId, accountAddress,
        isPasskeyUser, rawCredentialId: passkeyState?.rawCredentialId, guard,
        getSigner: async () => {
          guard();
          if (currentChain?.id !== token.chainId) await switchChainAsync({ chainId: token.chainId });
          guard();
          return clientToSigner(await getConnectorClient(wagmiConfig, { chainId: token.chainId }));
        } });
      const result = await executeWithNotification(async () => {
        guard();
        // Closing the dialog can't undo a submitted transfer. Let the
        // notification report its outcome, but guard the dialog updates below.
        return service.transferERC20(token.address, recipient, parsedAmount.toString());
      }, { pendingMessage: 'Sending transfer…', successMessage: 'Transfer sent!', errorMessage: 'Transfer could not be completed. Please try again.' });
      if (!scope.isCurrent()) {
        if (result.success && isSessionCurrent?.() !== false) onBackgroundSuccess?.();
        return;
      }
      if (!result.success) throw result.error;
      setStep('success');
      onSuccess?.();
    } catch (err) {
      if (!scope.isCurrent()) return;
      setError(err?.userMessage || 'Transfer could not be completed. Please try again.');
      setStep('form');
    } finally {
      sendingRef.current = false;
      setPending(false);
    }
  };

  if (!token) return null;

  const displayBalance = formatExactAmount(token.balance, token.decimals);
  const nativeName = token.nativeCurrency?.symbol || 'funds';

  return (
    <Modal isOpen={isOpen} onClose={handleClose} size="md" isCentered
      closeOnOverlayClick={step === 'form'} closeOnEsc={step !== 'sending'} scrollBehavior="inside">
      <ModalOverlay bg="rgba(15,21,40,.42)" />
      <ModalContent {...commonsDialogProps} overflow="hidden">
        <ModalHeader bg="#e6f8f3" pr={14}>
          Send {token.symbol}
          <Badge ml={2} colorScheme={token.chainId === 42161 ? 'blue' : 'green'} fontSize="xs">
            {token.chainName}
          </Badge>
        </ModalHeader>
        {step === 'form' && <ModalCloseButton />}

        <ModalBody py={5}>
          <VStack spacing={4}>
            {step === 'form' && !hasGas && (
              <Alert status="warning" borderRadius="md" fontSize="sm">
                <AlertIcon />
                Add {nativeName} on {token.chainName} to cover network fees.
              </Alert>
            )}

            {pending && step === 'form' && (
              <Text role="status" color="var(--commons-muted)" fontSize="sm">Still waiting for your earlier transfer. Check its status before sending again.</Text>
            )}

            {error && (
              <Alert status="error" borderRadius="md" fontSize="sm">
                <AlertIcon />
                {error}
              </Alert>
            )}

            <VStack align="stretch" spacing={1} w="100%">
              <Text as="label" htmlFor="transfer-recipient" fontSize="sm" color="var(--commons-ink)">Recipient address</Text>
              <Input id="transfer-recipient"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="0x..."
                fontFamily="mono"
                fontSize="sm"
                isDisabled={step !== 'form'}
                isInvalid={recipient.length > 0 && !isValidAddress(recipient)}
              />
            </VStack>

            <VStack align="stretch" spacing={1} w="100%">
              <HStack justify="space-between" flexWrap="wrap">
                <Text as="label" htmlFor="transfer-amount" fontSize="sm" color="var(--commons-ink)">Amount</Text>
                {step === 'form' && <Text fontSize="xs" color="var(--commons-muted)">
                  Balance: {displayBalance} {token.symbol}
                </Text>}
              </HStack>
              <InputGroup>
                <Input
                  id="transfer-amount" inputMode="decimal" pr="4rem"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  type="number"
                  step="any"
                  isDisabled={step !== 'form'}
                  isInvalid={parsedAmount > balanceBigInt}
                />
                <InputRightElement width="4rem">
                  <Button size="xs" colorScheme="purple" variant="ghost" onClick={handleMax} isDisabled={step !== 'form'}>
                    MAX
                  </Button>
                </InputRightElement>
              </InputGroup>
              {step === 'form' && parsedAmount > balanceBigInt && (
                <Text fontSize="xs" color="red.700">Exceeds balance</Text>
              )}
            </VStack>

            {step === 'sending' && (
              <VStack spacing={2} role="status">
                <HStack spacing={2}>
                  <Spinner size="sm" color="purple.400" />
                  <Text fontSize="sm" color="var(--commons-muted)">Waiting for confirmation…</Text>
                </HStack>
                <Text fontSize="sm" color="var(--commons-muted)">
                  Closing won’t cancel a submitted transfer. Check its status before trying again.
                </Text>
              </VStack>
            )}

            {step === 'success' && (
              <Alert status="success" borderRadius="md" fontSize="sm">
                <AlertIcon />
                Transfer sent successfully!
              </Alert>
            )}
          </VStack>
        </ModalBody>

        <ModalFooter>
          {step === 'sending' ? (
            <Button variant="ghost" color="var(--commons-muted)" onClick={onClose}>Stop waiting</Button>
          ) : step === 'success' ? (
            <Button {...commonsPrimaryProps} onClick={handleClose}>Done</Button>
          ) : (
            <>
              <Button variant="ghost" color="var(--commons-muted)" mr={3} onClick={handleClose}>
                Cancel
              </Button>
              <Button
                {...commonsPrimaryProps}
                onClick={handleSend}
                isDisabled={!canSend}
              >
                Send {token.symbol}
              </Button>
            </>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

export default TransferModal;

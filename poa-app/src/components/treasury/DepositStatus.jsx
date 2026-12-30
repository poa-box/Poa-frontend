import { Button, HStack, Text } from '@chakra-ui/react';

export default function DepositStatus({ auth, services, funds, error, chainMismatch }) {
  if (auth.isAuthHydrated === false) return <Text role="status" fontSize="sm">Checking your account…</Text>;
  if (!auth.accountAddress) return <Text role="status" fontSize="sm">Sign in to make a deposit.</Text>;
  if (chainMismatch) return null;
  if (funds.failed || services.runtimeError) {
    return (
      <HStack role="alert" flexWrap="wrap">
        <Text fontSize="sm">{funds.failed ? 'We couldn’t check your balance.' : services.getNotReadyMessage()}</Text>
        <Button size="sm" onClick={funds.failed ? funds.retry : services.retryRuntime}>Try again</Button>
      </HStack>
    );
  }
  if (error) return <Text role="alert" fontSize="sm" color="red.700">{error}</Text>;
  if (!services.isReady) return <Text role="status" fontSize="sm">{services.getNotReadyMessage()}</Text>;
  return null;
}

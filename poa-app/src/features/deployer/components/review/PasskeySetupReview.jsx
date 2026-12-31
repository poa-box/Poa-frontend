import { Button, Text, VStack } from '@chakra-ui/react';
import { NETWORKS } from '@/config/networks';

/** Keep the founder's initial deposit unless they explicitly choose to defer it. */
export function PasskeySetupReview({ passkey, chainId, paymaster, onDefer }) {
  if (!passkey?.accountAddress || chainId !== NETWORKS.gnosis.chainId) return null;
  const funding = paymaster?.enabled && Number(paymaster.fundingAmountEth) > 0;
  return (
    <VStack align="start" spacing={2}>
      {funding ? (
        <>
          <Text fontSize="sm">
            Adding {paymaster.fundingAmountEth} xDAI for member fees now means your account also pays the setup fee.
            You can add funds later to check whether Poa can cover setup.
          </Text>
          <Button size="sm" variant="outline" onClick={onDefer}>Fund later</Button>
        </>
      ) : (
        <Text fontSize="sm">
          Poa may cover setup for registered passkey accounts within the daily budget and a limit of 12 million gas.
          Check the fee in the preview before you confirm.
        </Text>
      )}
    </VStack>
  );
}

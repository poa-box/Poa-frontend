import React, { useState } from 'react';
import { Button, Tooltip, useToast } from '@chakra-ui/react';
import { CopyIcon } from '@chakra-ui/icons';

export default function CopyAddressButton({ address, showAddress = false }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);

  const copy = async () => {
    if (!address || pending) return;
    setPending(true);
    try {
      await navigator.clipboard.writeText(address);
      toast({ title: 'Address copied', status: 'success', duration: 2000 });
    } catch {
      toast({ title: 'Could not copy address', description: 'Check clipboard access and try again.', status: 'error', isClosable: true });
    } finally {
      setPending(false);
    }
  };

  return (
    <Tooltip label="Copy address">
      <Button
        type="button"
        aria-label="Copy address"
        variant="ghost"
        size="sm"
        px={2}
        color={showAddress ? 'var(--commons-link)' : undefined}
        _hover={showAddress ? { bg: '#edf2ff' } : undefined}
        isDisabled={!address}
        isLoading={pending}
        onClick={copy}
      >
        {showAddress && address && `${address.slice(0, 6)}…${address.slice(-4)}`}
        <CopyIcon ml={showAddress ? 2 : 0} />
      </Button>
    </Tooltip>
  );
}

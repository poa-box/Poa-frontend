import React from 'react';
import { useClipboard } from '@chakra-ui/react';
import { CheckIcon, CopyIcon } from '@chakra-ui/icons';
import { NetworkTable } from '@/components/protocol/Records';
import styles from '@/components/protocol/Protocol.module.css';

function Address({ label, chain, address }) {
  const { hasCopied, onCopy } = useClipboard(address);
  const description = `${label} address on ${chain.name}`;
  return (
    <div className={styles.address}>
      <a href={`${chain.blockExplorer}/address/${address}`} target="_blank" rel="noopener noreferrer"
        aria-label={`View ${description}`}>
        {address.slice(0, 6)}…{address.slice(-4)} ↗
      </a>
      <button type="button" onClick={onCopy} aria-label={`${hasCopied ? 'Copied' : 'Copy'} ${description}`}
        title={hasCopied ? 'Copied!' : 'Copy address'}>
        {hasCopied ? <CheckIcon /> : <CopyIcon />}
      </button>
    </div>
  );
}

const components = [
  ['PoaManager', 'id'],
  ['OrgDeployer', 'orgDeployerProxy'],
  ['OrgRegistry', 'orgRegistryProxy'],
  ['PaymasterHub', 'paymasterHubProxy'],
  ['AccountRegistry', 'globalAccountRegistryProxy'],
  ['PasskeyFactory', 'passkeyAccountFactoryProxy'],
];

const measures = components.map(([label, key]) => [label, chain => {
  const address = chain.infrastructure?.[key];
  return address ? <Address label={label} chain={chain} address={address} /> : '—';
}]);

export default function InfrastructureSection({ chains }) {
  return (
    <details>
      <summary>Infrastructure addresses</summary>
      <p>Inspect the public record for each part of Poa or copy its full address.</p>
      <NetworkTable title="Infrastructure addresses" heading="Component" chains={chains} measures={measures} />
    </details>
  );
}

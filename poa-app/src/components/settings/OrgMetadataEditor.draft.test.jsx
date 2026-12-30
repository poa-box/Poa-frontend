import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ethers } from 'ethers';
import { bytes32ToCidV0 } from '@poa-box/core/encoding/cid';
import { createParityHost } from '@/test/parityHost';
import OrgMetadataEditor from '@/components/settings/OrgMetadataEditor';

const state = vi.hoisted(() => ({
  client: { query: vi.fn() }, factory: { createWritable: vi.fn() }, txManager: { execute: vi.fn() },
  upload: vi.fn(), fetchMetadata: vi.fn(),
}));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@chakra-ui/icons', () => ({ CloseIcon: () => null, AddIcon: () => null }));
vi.mock('react-dropzone', () => ({ useDropzone: () => ({ getRootProps: () => ({}), getInputProps: () => ({}) }) }));
vi.mock('@apollo/client', async original => ({
  ...await original(), useQuery: () => ({ data: { poaManagerContracts: [{ orgRegistryProxy: '0x1111111111111111111111111111111111111111' }] } }),
}));
vi.mock('@/util/apolloClient', () => ({ getClient: () => state.client }));
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({ addToIpfs: state.upload, safeFetchFromIpfs: state.fetchMetadata }) }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ isPasskeyUser: true, accountAddress: '0x2222222222222222222222222222222222222222' }) }));
vi.mock('@/context/WalletContext', () => ({ useAccount: () => ({}), useSwitchChain: () => ({}) }));
vi.mock('@/hooks/useWeb3Services', () => ({ useWeb3Services: () => ({ factory: state.factory, txManager: state.txManager, isReady: true }) }));
vi.mock('@/hooks/useTransactionWithNotification', () => ({ useTransactionWithNotification: () => ({ executeWithNotification: fn => fn() }) }));
vi.mock('@/context/RefreshContext', () => ({ RefreshEvent: { METADATA_UPDATED: 'metadata-updated' } }));

const orgId = ethers.utils.id('settings-draft');
let host;
const render = (props = {}) => host.render(<OrgMetadataEditor orgId={orgId} orgChainId={100}
  currentName="Original" currentDescription="First" currentTaskPayoutHoursOnly={false} currentTaskPayoutHourlyRate={10}
  currentTokenSymbol="MiXeD" {...props} />);
const description = () => host.nodes().find(node => node.tagName === 'TEXTAREA');
const change = (input, value) => {
  // The parity host invokes the input handler without dispatching a DOM event.
  host.props(host.nodes().find(node => node.tagName === 'FIELDSET')).onChangeCapture?.();
  return host.change(input, value);
};
const input = value => host.nodes().find(node => node.tagName === 'INPUT' && host.props(node).value === value);

beforeEach(() => {
  vi.clearAllMocks();
  state.client.query.mockResolvedValue({ data: { organization: { id: orgId, name: 'Newest', metadataHash: ethers.utils.id('latest') } } });
  state.fetchMetadata.mockResolvedValue({ taskPayoutHoursOnly: true, taskPayoutHourlyRate: 22, useTokenSymbol: true, hideTreasury: true });
  state.upload.mockResolvedValue({ path: bytes32ToCidV0(ethers.utils.id('content')) });
  state.txManager.execute.mockResolvedValue({ success: true });
  state.factory.createWritable.mockReturnValue({ marker: 'host-contract' });
  host = createParityHost();
});
afterEach(async () => { await host.unmount(); vi.unstubAllGlobals(); });

it('accepts late reward settings without replacing local profile edits or submitting stale defaults', async () => {
  await render();
  await change(description(), 'Edited locally');
  await render({ section: 'rewards', currentDescription: 'Updated remotely', currentUseTokenSymbol: true,
    currentTaskPayoutHoursOnly: true, currentTaskPayoutHourlyRate: 12.5 });
  expect(host.props(description()).value).toBe('Edited locally');
  expect(host.container.textContent).toContain('MiXeD per hour');
  expect(input('12.5')).toBeDefined();
  await host.click(host.button('Save Changes'));
  expect(JSON.parse(state.upload.mock.calls[0][0])).toMatchObject({
    description: 'Edited locally', taskPayoutHoursOnly: true, taskPayoutHourlyRate: 22, useTokenSymbol: true, hideTreasury: true,
  });
  expect(state.txManager.execute.mock.calls[0][2][1]).toEqual(ethers.utils.toUtf8Bytes('Newest'));
  expect(host.button('Save Changes').disabled).toBe(true);
});

it('saves an edited hourly rate across a refresh without resetting other settings', async () => {
  await render({ currentTaskPayoutHoursOnly: true });
  await change(input('10'), '17.5');
  await render({ currentTaskPayoutHoursOnly: true, currentTaskPayoutHourlyRate: 14, currentDescription: 'Updated remotely' });
  expect(input('17.5')).toBeDefined();
  expect(host.props(description()).value).toBe('Updated remotely');
  await host.click(host.button('Save Changes'));
  expect(JSON.parse(state.upload.mock.calls[0][0])).toMatchObject({ taskPayoutHourlyRate: 17.5, useTokenSymbol: true, hideTreasury: true });
});

it.each(['', '0', '-1', '1e3', 'not a rate'])('never previews or saves an unintended default rate for "%s"', async value => {
  await render({ section: 'rewards', currentTaskPayoutHoursOnly: true });
  const rate = input('10');
  await change(rate, value);
  expect(host.container.textContent).toContain('Enter an hourly rate to preview rewards.');
  expect(host.button('Save Changes').disabled).toBe(true);
  await change(rate, '7.25');
  expect(host.button('Save Changes').disabled).toBe(false);
  await host.click(host.button('Save Changes'));
  expect(JSON.parse(state.upload.mock.calls[0][0]).taskPayoutHourlyRate).toBe(7.25);
});

it('withholds a broken organization link from both preview and save', async () => {
  await render({ currentLinks: [{ name: 'About us', url: 'https://example.org' }] });
  await change(input('https://example.org'), 'https://bad host/');
  expect(host.button('Save Changes').disabled).toBe(true);
  expect(host.nodes().some(node => node.tagName === 'A')).toBe(false);
  await change(input('https://bad host/'), 'https://example.org/about');
  expect(host.button('Save Changes').disabled).toBe(false);
  expect(host.nodes().some(node => node.tagName === 'A')).toBe(true);
});

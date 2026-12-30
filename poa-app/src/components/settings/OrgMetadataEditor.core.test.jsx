import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ethers } from 'ethers';
import { bytes32ToCidV0 } from '@poa-box/core/encoding/cid';
import OrgMetadataEditor from '@/components/settings/OrgMetadataEditor';
import EmailAllowlistEditor, { StatusPlate } from '@/components/settings/EmailAllowlistEditor';

const fixture = vi.hoisted(() => ({ actions: [], client: null, fetchMetadata: null, upload: null, execute: null, writable: null }));
vi.mock('@chakra-ui/react', async importOriginal => {
  const chakra = (await import('@/test/mockChakra')).mockChakra(fixture.actions);
  // Keep Chakra's real field ID and label associations while capturing save actions.
  const { Input, FormLabel, FormControl } = await importOriginal();
  return Object.assign(chakra, { Input, FormLabel, FormControl });
});
vi.mock('@chakra-ui/icons', () => ({ CloseIcon: () => null, AddIcon: () => null }));
vi.mock('react-dropzone', () => ({ useDropzone: () => ({ getRootProps: () => ({}), getInputProps: () => ({}), isDragActive: false }) }));
vi.mock('@apollo/client', async importOriginal => ({
  ...await importOriginal(), useQuery: () => ({ data: { poaManagerContracts: [{ orgRegistryProxy: '0x1111111111111111111111111111111111111111' }] } }),
}));
vi.mock('@/util/apolloClient', () => ({ getClient: () => fixture.client }));
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({ addToIpfs: fixture.upload, safeFetchFromIpfs: fixture.fetchMetadata }) }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ isPasskeyUser: true, accountAddress: '0x2222222222222222222222222222222222222222' }) }));
vi.mock('@/context/WalletContext', () => ({ useAccount: () => ({ chain: { id: 100 } }), useSwitchChain: () => ({ switchChainAsync: vi.fn() }) }));
vi.mock('@/hooks/useWeb3Services', () => ({
  useWeb3Services: () => ({ factory: { createWritable: fixture.writable }, txManager: { execute: fixture.execute }, isReady: true }),
  useTransactionWithNotification: () => ({ executeWithNotification: fn => fn() }),
}));
vi.mock('@/hooks/useTransactionWithNotification', () => ({ useTransactionWithNotification: () => ({ executeWithNotification: fn => fn() }) }));
vi.mock('@/context/RefreshContext', () => ({ RefreshEvent: { METADATA_UPDATED: 'metadata-updated' } }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ roleHatIds: [], roleNames: {}, zkEmailInvitesAddress: null }) }));
vi.mock('@/hooks/useOrgStructure', () => ({ useOrgStructure: () => ({ roles: [] }) }));
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const orgId = ethers.utils.id('metadata-editor-fixture');
beforeEach(() => {
  fixture.actions.length = 0;
  fixture.client = { query: vi.fn(async () => ({ data: { organization: { id: orgId, name: 'Café', metadataHash: ethers.utils.id('current') } } })) };
  fixture.fetchMetadata = vi.fn(async () => ({ template: 'cooperative', logo: 'retained-logo', future: { flag: false }, zkEmailAllowlist: { cid: 'retained-invites' } }));
  fixture.upload = vi.fn(async () => ({ path: bytes32ToCidV0(ethers.utils.id('new-content')) }));
  fixture.execute = vi.fn(async () => ({ success: true }));
  fixture.writable = vi.fn(() => ({ marker: 'host-contract' }));
});

function render(flag, symbol = 'MiXeD', links = [], logo = 'retained-logo') {
  return renderToStaticMarkup(<OrgMetadataEditor orgId={orgId} orgChainId={100} currentName="Café"
    currentDescription="Changed description" currentLinks={links} currentLogoHash={logo}
    currentHideTreasury={false} currentUseTokenSymbol={flag} currentTokenSymbol={symbol}
    currentTaskPayoutHoursOnly={true} currentTaskPayoutHourlyRate={12.5} />);
}

const save = () => fixture.actions.find(action => action.children === 'Save Changes');

describe('settings editor core adapter integration', () => {
  it.each([[undefined, 'MiXeD', 'Shares'], [false, 'MiXeD', 'Shares'], [true, 'MiXeD', 'MiXeD'], [true, '', 'Shares']])(
    'shows and saves the configured reward label (%s, %s)', async (flag, symbol, label) => {
      // The untouched reward settings come from the raw document on save.
      const stored = await fixture.fetchMetadata();
      fixture.fetchMetadata.mockResolvedValue({ ...stored, useTokenSymbol: flag === true, taskPayoutHoursOnly: true, taskPayoutHourlyRate: 12.5 });
      expect(render(flag, symbol)).toContain(`${label} per hour`);
      expect(save()).toBeDefined();
      await save().onClick();
      const metadata = JSON.parse(fixture.upload.mock.calls[0][0]);
      expect(metadata).toMatchObject({ template: 'cooperative', logo: 'retained-logo', future: { flag: false },
        zkEmailAllowlist: { cid: 'retained-invites' }, useTokenSymbol: flag === true, taskPayoutHoursOnly: true, taskPayoutHourlyRate: 12.5 });
      expect(fixture.execute).toHaveBeenCalledWith({ marker: 'host-contract' }, 'updateOrgMetaAsAdmin', [
        orgId, ethers.utils.toUtf8Bytes('Café'), ethers.utils.id('new-content'),
      ], { value: '0' });
    },
  );

  it('keeps the saved logo removable while its verified preview is unavailable', () => {
    const cid = bytes32ToCidV0(ethers.utils.id('missing-logo'));
    const html = render(false, 'MiXeD', [], cid);
    expect(html).not.toContain(`/ipfs/${cid}`);
    expect(fixture.actions.find(action => action.children === 'Remove logo')?.onClick).toBeTypeOf('function');
  });

  it('distinguishes repeated links and the two background controls', () => {
    const html = render(false, '', [
      { name: 'Home', url: 'https://example.org' },
      { name: 'News', url: 'https://example.org/news' },
    ]);
    const inputs = html.match(/<input [^>]*>/g);
    const ids = inputs.map(input => input.match(/ id="([^"]+)"/)?.[1]).filter(Boolean);
    expect(new Set(ids).size).toBe(ids.length);
    for (const label of ['Link 1 name', 'Link 1 URL', 'Link 2 name', 'Link 2 URL', 'Choose background color']) {
      const matches = inputs.filter(input => input.includes(`aria-label="${label}"`));
      expect(matches).toHaveLength(1);
      expect(matches[0]).toMatch(/ id="[^"]+"/);
    }
    expect(html).toContain('aria-label="Remove link 2"');
    const background = inputs.find(input => input.includes('linear-gradient'));
    const id = background.match(/ id="([^"]+)"/)[1];
    expect(html).toMatch(new RegExp(`<label [^>]*for="${id}"[^>]*>Background Color`));
  });

  it('refuses an unreadable metadata base before the editor uploads or sends', async () => {
    fixture.fetchMetadata.mockResolvedValue(null);
    render(false);
    await save().onClick();
    expect(fixture.upload).not.toHaveBeenCalled();
    expect(fixture.execute).not.toHaveBeenCalled();
  });

  it('does not present unresolved invitation reads as an empty editable list', () => {
    const html = renderToStaticMarkup(<EmailAllowlistEditor orgId={orgId} orgChainId={100} currentName="Café" />);
    expect(html).toContain('Checking invitation status');
    expect(html).toContain('aria-label="Invitation type"');
    expect(html).toContain('aria-label="Email domain"');
    expect(html).toContain('Loading the current invite list');
    const action = fixture.actions.find(item => item.children === 'Save the list');
    expect(action.isDisabled).toBe(true);
    expect(fixture.upload).not.toHaveBeenCalled();
    expect(fixture.execute).not.toHaveBeenCalled();
  });
});


describe('invitation status copy', () => {
  it('offers recovery without simultaneous loading or a proposal action on failure', () => {
    const html = renderToStaticMarkup(<StatusPlate state="error" count={0} />);
    expect(html).toContain('Current list unavailable');
    expect(html).not.toContain('Loading');
    expect(html).not.toContain('Ask the group');
  });
  it('does not present a saved list as a submitted proposal or an active invitation', () => {
    const html = renderToStaticMarkup(<StatusPlate state="saved" count={3} hasLive onPropose={() => {}} />);
    expect(html).toContain('Saved, ready for a proposal');
    expect(html).toContain('current invitations remain in use');
    expect(html).not.toContain('Waiting on the group');
  });
  it('explains that active invitations still respect role joining requirements', () => {
    const html = renderToStaticMarkup(<StatusPlate state="active" count={3} />);
    expect(html).toContain('joining requirements for their roles');
    expect(html).not.toContain('Everyone here can join now');
  });
});

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildAllowlist } from '@/lib/zkemail/allowlist';
import { mountedHostDocument, mountedNodes } from '@/test/mountedHost';
const live = vi.hoisted(() => ({ account: '0xabc', org: 'one', fail: false, delayed: null, hash: '0x123', documents: null }));
vi.mock('@chakra-ui/react', async () => {
  const { createElement, forwardRef } = await import('react');
  return new Proxy({ useToast: () => () => {} }, { get(target, key) {
    if (key === 'then') return undefined;
    return target[key] ||= forwardRef(function Primitive({ children, onClick, onChange, isDisabled, value, as }, ref) {
      const tag = key === 'Button' || key === 'IconButton' ? 'button' : key === 'Input' ? 'input' : key === 'Select' ? 'select' : as || 'div';
      return createElement(tag, { 'data-component': key, value, readOnly: true, disabled: isDisabled, ref: node => {
        if (typeof ref === 'function') ref(node); else if (ref) ref.current = node;
        if (node) { node.press = onClick; node.edit = next => onChange?.({ target: { value: next } }); node.choose = onChange; }
      } }, children);
    });
  } });
});
vi.mock('@/context/RefreshContext', () => ({ RefreshEvent: {} }));
vi.mock('@chakra-ui/icons', () => ({ CloseIcon: () => null }));
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/context/WalletContext', () => ({ useAccount: () => ({}), useSwitchChain: () => ({}) }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ accountAddress: live.account }) }));
vi.mock('@/hooks/useWeb3Services', () => ({ useWeb3Services: () => ({ isReady: true, zkEmailInvites: live.invites }), useTransactionWithNotification: () => ({}) }));
vi.mock('@/lib/organization/useOrganizationWriteScope', () => ({ useOrganizationWriteScope: () => () => ({}) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ roleHatIds: ['1'], roleNames: { 1: 'Member' }, zkEmailInvitesAddress: live.invites && 'invites' }) }));
const structure = [{ hatId: '1', openKnown: true, vouchingKnown: true, isOpen: false }];
vi.mock('@/hooks/useOrgStructure', () => ({ useOrgStructure: () => ({ roles: structure }) }));
vi.mock('@/util/apolloClient', () => ({ getClient: () => null }));
const queryData = new Map();
vi.mock('@apollo/client', () => ({ gql: strings => typeof strings === 'string' ? strings : strings.join(''), useQuery: (_query, options) => options.variables ? {
  data: queryData.get(`${live.org}:${live.hash}`) || (queryData.set(`${live.org}:${live.hash}`, { organization: { id: live.org, metadataHash: live.hash } }), queryData.get(`${live.org}:${live.hash}`)), refetch: async () => ({}),
} : { data: {} } }));
const toCid = cid => cid;
const fetchMetadata = async (cid) => {
  if (live.delayed) return live.delayed;
  if (live.fail) throw new Error('Temporary read failure');
  return live.documents?.[cid] || {};
};
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({ safeFetchFromIpfs: fetchMetadata, bytes32ToIpfsCid: toCid }) }));
import EmailAllowlistEditor from '@/components/settings/EmailAllowlistEditor';
let root, container;
const nodes = () => mountedNodes(container);
const button = label => nodes().find(node => node.tagName === 'BUTTON' && node.textContent === label);
const render = () => root.render(<EmailAllowlistEditor orgId={live.org} orgChainId={100} />);
beforeEach(() => {
  live.invites = null;
  live.org = 'one'; live.account = '0xabc'; live.fail = false; live.delayed = null; live.hash = '0x123'; live.documents = null;
  const doc = mountedHostDocument(); container = doc.createElement('main');
  vi.stubGlobal('document', doc); vi.stubGlobal('window', { document: doc, HTMLIFrameElement: class {}, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); root = createRoot(container);
});
afterEach(async () => { await act(() => root.unmount()); vi.unstubAllGlobals(); });

it('uses one active-list read for both the invitation status and existing entries', async () => {
  live.org = `0x${'37'.repeat(32)}`;
  const built = await buildAllowlist({ orgId: live.org, entries: [{ type: 'domain', identifier: 'members.example', hatIds: ['1'] }] });
  live.documents = { '0x123': {}, list: built.doc };
  live.invites = { getActiveAllowlist: vi.fn(async () => ({ root: built.root, cid: 'list' })) };
  await act(async () => render());
  expect(live.invites.getActiveAllowlist).toHaveBeenCalledExactlyOnceWith('invites');
  expect(container.textContent).toContain('In use');
  expect(container.textContent).toContain('members.example');
});

it('retries failed metadata with mounted effects and resets composer on actor/org switch', async () => {
  live.fail = true;
  await act(async () => render());
  expect(container.textContent).toContain('Current list unavailable');
  live.fail = false;
  await act(async () => button('Retry loading invitations').press());
  expect(container.textContent).toContain('Build your list');
  const input = () => nodes().find(node => node.tagName === 'INPUT');
  await act(() => input().edit('private.example'));
  expect(input().value).toBe('private.example');
  live.account = '0xdef';
  await act(async () => render());
  expect(input().value).toBe('');
  await act(() => input().edit('other.example'));
  live.org = 'two';
  await act(async () => render());
  expect(input().value).toBe('');
});
it('ignores a late metadata failure from the previous scope', async () => {
  let reject;
  live.delayed = new Promise((_resolve, rejectPromise) => { reject = rejectPromise; });
  await act(async () => render());
  live.delayed = null; live.org = 'two'; live.account = '0xdef';
  await act(async () => render());
  expect(container.textContent).toContain('Build your list');
  await act(async () => reject(new Error('Old scope failed')));
  expect(container.textContent).not.toContain('Current list unavailable');
  expect(container.textContent).toContain('Build your list');
});

it('keeps an edited replacement list through metadata failure and successful retry', async () => {
  await act(async () => render());
  await act(() => nodes().find(node => node.tagName === 'INPUT').edit('retained.example'));
  await act(() => nodes().find(node => node.attributes['data-component'] === 'CheckboxGroup').choose(['1']));
  await act(() => button('Add to the list').press());
  expect(container.textContent).toContain('retained.example');
  expect(container.textContent).toContain('Unsaved changes');
  live.fail = true; live.hash = '0x456';
  await act(async () => render());
  expect(container.textContent).toContain('Current list unavailable');
  expect(container.textContent).toContain('retained.example');
  live.fail = false;
  await act(async () => button('Retry loading invitations').press());
  expect(container.textContent).toContain('retained.example');
  expect(container.textContent).toContain('Unsaved changes');
});

it('loads a root-verified saved list and rejects a late success from an old organization', async () => {
  const originalOrg = `0x${'11'.repeat(32)}`;
  live.org = originalOrg;
  const built = await buildAllowlist({ orgId: originalOrg, entries: [{ type: 'domain', identifier: 'saved.example', hatIds: ['1'] }] });
  live.documents = { '0x123': { zkEmailAllowlist: { cid: 'list', root: built.root } }, list: built.doc };
  await act(async () => render());
  expect(container.textContent).toContain('saved.example');
  expect(container.textContent).toContain('Saved, ready for a proposal');
  let resolve;
  live.hash = '0x456';
  live.delayed = new Promise(done => { resolve = done; });
  await act(async () => render());
  live.delayed = null;
  live.org = `0x${'22'.repeat(32)}`;
  await act(async () => render());
  expect(container.textContent).not.toContain('saved.example');
  expect(container.textContent).toContain('Build your list');
  await act(async () => resolve({ zkEmailAllowlist: { cid: 'list', root: built.root } }));
  expect(container.textContent).not.toContain('saved.example');
  expect(container.textContent).toContain('Build your list');
});

import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { mountedHostDocument, mountedNodes } from '@/test/mountedHost';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ethers } from 'ethers';
import { initialState } from '@/features/deployer/context/deployerReducer';
import { getTemplateDefaults, TEMPLATE_IDS } from '@/features/deployer/templates/templateDefinitions';
import { createDeploymentConfig } from '@/features/deployer/utils/deploymentMapper';
import { buildOrgMetadata } from '@/features/deployer/utils/orgMetadata';

const fixture = vi.hoisted(() => ({ state: null, badges: [], safeFetchImageFromIpfs: vi.fn() }));
vi.mock('@/context/ipfsContext', () => ({
  useIPFScontext: () => ({ safeFetchImageFromIpfs: fixture.safeFetchImageFromIpfs }),
}));
vi.mock('@chakra-ui/react', async () => {
  const { createElement } = await import('react');
  const chakra = (await import('@/test/mockChakra')).mockChakra();
  chakra.useColorModeValue = light => light;
  chakra.Image = ({ src, alt }) => createElement('img', { src, alt });
  chakra.Badge = props => { fixture.badges.push(props); return createElement('span', null, props.children); };
  return chakra;
});
vi.mock('@chakra-ui/icons', () => ({ EditIcon: () => null, InfoIcon: () => null }));
vi.mock('@/features/deployer/context/DeployerContext', async () => {
  const { PERMISSION_KEYS, PERMISSION_DESCRIPTIONS, VOTING_STRATEGY, STEPS } = await import('@/features/deployer/context/deployerReducer');
  return { PERMISSION_KEYS, PERMISSION_DESCRIPTIONS, VOTING_STRATEGY, STEPS,
    useDeployer: () => ({ state: fixture.state, actions: {}, selectors: {
      getSelectedChainId: () => fixture.state.selectedChainId, getSelectedTemplate: () => null, isAdvancedMode: () => false,
    } }),
  };
});
vi.mock('@/context/authState', () => ({ useAuth: () => ({ accountAddress: '0x1111111111111111111111111111111111111111' }) }));
vi.mock('@/components/passkey/SignInModal', () => ({ default: () => null }));
vi.mock('@/components/passkey/SolidarityOnboardingModal', () => ({ default: () => null }));
vi.mock('@/features/deployer/components/common/NavigationButtons', () => ({ default: () => null }));
vi.mock('@/features/deployer/components/review/DeployerUsernameSection', () => ({ DeployerUsernameSection: () => null }));

import ReviewStep from '@/features/deployer/steps/ReviewStep';
import { DeploymentPreviewModal } from '@/features/deployer/components/DeploymentPreviewModal';

const FOUNDER = '0x1111111111111111111111111111111111111111';
const REGISTRY = '0x2222222222222222222222222222222222222222';
function draft(template) {
  const state = { ...structuredClone(initialState), ...(template ? getTemplateDefaults(template) : {}) };
  state.organization = { ...initialState.organization, name: 'Together', description: 'Work together with care', username: 'founder' };
  return state;
}
function prepared() {
  return createDeploymentConfig(fixture.state, FOUNDER, { registryAddress: REGISTRY }).params;
}
function reviewBadge(label) {
  fixture.badges.length = 0;
  const html = renderToStaticMarkup(<ReviewStep isWalletConnected />);
  expect(html.replace(/<[^>]*>/g, '')).toContain(`Profile edits${label}`);
  const badge = fixture.badges.find(item => item.children === label && item.px === 3 && item.borderRadius === 'full');
  expect(badge).toBeDefined();
  return { html, badge };
}
function preview(params) {
  return renderToStaticMarkup(<DeploymentPreviewModal data={{ orgName: 'Together', params,
    metadata: buildOrgMetadata(fixture.state), predicted: {} }} />);
}
function previewAdmin(params, label) {
  expect(preview(params).replace(/<[^>]*>/g, '')).toContain(`Org profile edits${label}`);
}
beforeEach(() => {
  fixture.state = draft(); fixture.badges.length = 0;
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network'); }));
});
afterEach(() => vi.unstubAllGlobals());

it('prefers a local organization logo and waits for verified image resolution when only the CID remains', async () => {
  const cid = 'QmYwAPJzv5CZsnAzt8auVZRnGi2Cjz5mPfYvJuLtLMgHNS';
  const local = 'blob:https://poa.box/local';
  const verified = 'blob:https://poa.box/verified';
  const { promise, resolve } = Promise.withResolvers();
  fixture.safeFetchImageFromIpfs.mockReturnValueOnce(promise);
  const doc = mountedHostDocument();
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', { document: doc, HTMLIFrameElement: class {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = doc.createElement('main');
  const root = createRoot(container);
  const logo = () => mountedNodes(container).find(node => node.attributes.alt === 'Organization logo');
  const render = logoPreviewUrl => {
    fixture.state.organization = { ...fixture.state.organization, logoURL: cid, logoPreviewUrl };
    root.render(<ReviewStep isWalletConnected />);
  };
  try {
    await act(async () => render(local));
    expect(logo().attributes.src).toBe(local);
    expect(fixture.safeFetchImageFromIpfs).not.toHaveBeenCalled();

    await act(async () => render(null));
    expect(fixture.safeFetchImageFromIpfs).toHaveBeenCalledWith(cid);
    expect(logo()).toBeUndefined();
    await act(async () => resolve(verified));
    expect(logo().attributes.src).toBe(verified);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
  }
});

describe('actual launch review metadata administrator agrees with native prepared payload', () => {
  it.each([undefined, TEMPLATE_IDS.WORKER_COOP])('shows no individual role for the %s default without changing preparation', template => {
    fixture.state = draft(template);
    const original = structuredClone(fixture.state);
    const params = prepared();
    expect(params.metadataAdminRoleIndex.eq(ethers.constants.MaxUint256)).toBe(true);
    const { html, badge } = reviewBadge('No individual role');
    expect(html).not.toContain('Governance Only');
    expect(badge).toMatchObject({ bg: '#ceefc6', color: '#153e35' });
    previewAdmin(params, 'No individual role');
    expect(fixture.state).toEqual(original);
    expect(prepared()).toEqual(params);
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([0, 1])('shows explicit role %s in the badge and the exact payload preview', roleIndex => {
    fixture.state.metadataAdminRoleIndex = roleIndex;
    const params = prepared();
    expect(params.metadataAdminRoleIndex.toString()).toBe(String(roleIndex));
    const { badge } = reviewBadge(fixture.state.roles[roleIndex].name);
    expect(badge).toMatchObject({ bg: '#ceefc6', color: '#153e35' });
    previewAdmin(params, fixture.state.roles[roleIndex].name);
  });

  it.each([undefined, ethers.constants.MaxUint256.toString(), ethers.constants.MaxUint256])('honors the native default/sentinel %s rather than calling it governance-only', value => {
    fixture.state.metadataAdminRoleIndex = value;
    const params = prepared();
    expect(params.metadataAdminRoleIndex.eq(ethers.constants.MaxUint256)).toBe(true);
    reviewBadge('No individual role');
    previewAdmin(params, 'No individual role');
  });

  it.each([-1, 99, 'governance'])('keeps unsupported metadata admin choice %s invalid without inventing a governance-only policy', value => {
    fixture.state.metadataAdminRoleIndex = value;
    expect(() => prepared()).toThrow(/metadataAdminRoleIndex/);
    const { html, badge } = reviewBadge('Not configured');
    expect(html).not.toContain('Governance Only');
    expect(badge).toMatchObject({ bg: 'warmGray.100', color: 'warmGray.600' });
  });

  it('retains neutral member reward copy and the label preference in the exact payload preview', () => {
    fixture.state.organization.useTokenSymbol = true;
    fixture.state.organization.tokenSymbol = 'MiXeD';
    // A new organization has no outstanding rewards. Its member vote
    // must be able to meet the proposal threshold on launch day.
    fixture.state.voting.democracyWeight = 60;
    fixture.state.voting.classes = [
      { strategy: 0, slicePct: 60, quadratic: false, minBalance: '0', hatIds: [] },
      { strategy: 1, slicePct: 40, quadratic: false, minBalance: '0', hatIds: [] },
    ];
    const { html } = reviewBadge('No individual role');
    expect(html).toContain('Request rewards');
    expect(html).not.toContain('request tokens');
    expect(preview(prepared())).toContain('Voting power follows MiXeD');
    fixture.state.organization.useTokenSymbol = false;
    expect(preview(prepared())).toContain('Voting power follows Shares');
    fixture.state.organization.useTokenSymbol = true;
    fixture.state.organization.tokenSymbol = '';
    expect(preview(prepared())).toContain('Voting power follows Shares');
  });
});

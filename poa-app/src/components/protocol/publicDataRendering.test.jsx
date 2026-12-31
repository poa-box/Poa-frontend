import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import SponsorshipSection from '@/components/protocol/SponsorshipSection';
import GasUsageSection from '@/components/protocol/GasUsageSection';
import BeaconSection from '@/components/protocol/BeaconSection';
import HeroSection from '@/components/protocol/HeroSection';
import InfrastructureSection from '@/components/protocol/InfrastructureSection';
import SolidaritySection from '@/components/protocol/SolidaritySection';
import StatsSection from '@/components/protocol/StatsSection';

const auth = vi.hoisted(() => ({ isAuthenticated: false, isPasskeyUser: false }));
vi.mock('@/context/authState', () => ({ useAuth: () => auth }));

const chain = { chainId: 100, name: 'Fixture', nativeCurrency: 'XDAI' };
describe('public indexed-data rendering', () => {
  it('keeps the network table available when an index returns invalid counts', () => {
    const source = { ...chain, orgStats: { totalOrgs: 'n/a', totalContracts: '' },
      accountStats: { totalAccounts: '0' }, infrastructure: { beaconCount: '9007199254740993' } };
    const html = renderToStaticMarkup(<StatsSection chains={{ 100: source }} aggregated={{}} />);
    expect(html.match(/<div>—<\/div>/g)).toHaveLength(2);
    expect(html).toContain('<div>0</div>');
    expect(html).toContain('9,007,199,254,740,993');
  });
  it('distinguishes unknown sponsorship configuration from explicitly disabled/zero settings', () => {
    const unknown = renderToStaticMarkup(<SponsorshipSection chains={{ 100: { ...chain, onboarding: null, orgDeploy: null } }} />);
    expect(unknown).toContain('Configuration unavailable'); expect(unknown).not.toContain('Disabled');
    const disabled = renderToStaticMarkup(<SponsorshipSection chains={{ 100: { ...chain,
      onboarding: { enabled: false, maxGasPerCreation: '0.0000', dailyCreationLimit: '0' },
      orgDeploy: { enabled: false, maxGasPerDeploy: '0.0000', dailyDeployLimit: '0', maxDeploysPerAccount: '0' },
    } }} />);
    expect(disabled).toContain('Disabled'); expect(disabled).toContain('0.0000 XDAI');
  });
  it('keeps an incomplete gas source visible as unavailable and renders large counters exactly', () => {
    const gas = { totalSpent: null, totalDeposited: null, currentBalance: null, totalGasSponsored: null, totalUserOps: null, orgCount: null };
    const unknown = renderToStaticMarkup(<GasUsageSection chains={{ 100: { ...chain, gasUsage: gas } }} />);
    expect(unknown).toContain('Actions sponsored'); expect(unknown).toContain('— XDAI'); expect(unknown).not.toContain('NaN');
    const known = renderToStaticMarkup(<GasUsageSection chains={{ 100: { ...chain, gasUsage: { ...gas, totalUserOps: '9007199254740993' } } }} />);
    expect(known).toContain('9,007,199,254,740,993');
  });
  it('reports failed history rather than claiming no indexed upgrades', () => {
    const html = renderToStaticMarkup(<BeaconSection chains={{ 100: { ...chain, beaconUpgrades: [], historyCoverage: { beacon: { status: 'unavailable' } } } }} />);
    expect(html).toContain('Upgrade history is unavailable'); expect(html).not.toContain('No upgrade history indexed yet');
  });
});

describe('protocol dashboard', () => {
  it('shows the reporting count while keeping missing totals distinct from zero', () => {
    const html = renderToStaticMarkup(<HeroSection aggregated={{
      chainsActive: 1, totalOrgs: null, totalAccounts: '0', totalUserOps: '9007199254740993',
    }} />);
    expect(html).toContain('Networks reporting</dt><dd>1');
    expect(html).toContain('Organizations created</dt><dd>—');
    expect(html).toContain('Accounts</dt><dd>0');
    expect(html).toContain('9,007,199,254,740,993');
    expect(html).toContain('/docs/TheGraph');
    expect(html).toContain('/explore');
  });

  it('keeps address links and copy controls specific to their network', () => {
    const html = renderToStaticMarkup(<InfrastructureSection chains={{
      100: { ...chain, blockExplorer: 'https://example.org', infrastructure: { id: '0x1234567890abcdef' } },
    }} />);
    expect(html).toContain('https://example.org/address/0x1234567890abcdef');
    expect(html).toContain('Copy PoaManager address on Fixture');
    expect(html).toContain('noopener noreferrer');
  });

  it('keeps fund balances separate, distinguishes paused and missing states and gates donations', () => {
    const chains = {
      100: { ...chain, solidarity: { balance: '0.0000', distributionPaused: true },
        grace: { initialGraceDays: '30' }, historyCoverage: { solidarity: { status: 'unavailable' } } },
      101: { ...chain, chainId: 101, name: 'Second', nativeCurrency: 'ETH', grace: { initialGraceDays: '60' },
        blockExplorer: 'https://example.org', solidarityEvents: [{ eventType: 'Donation', amount: '1000000000000000000', transactionHash: '0xabc' }] },
    };
    const render = () => renderToStaticMarkup(<SolidaritySection chains={chains} />);
    const html = render();
    expect(html).toContain('Paused');
    expect(html).toContain('Unavailable');
    expect(html).toContain('0.0000 XDAI');
    expect(html).toContain('1.000000 ETH');
    expect(html).toContain('https://example.org/tx/0xabc');
    expect(html).toContain('Recent activity is unavailable.');
    expect(html).toContain('30 days');
    expect(html).toContain('60 days');
    expect(html).not.toContain('90 days');
    expect(html).not.toContain('Donate on');
    auth.isAuthenticated = true;
    auth.isPasskeyUser = true;
    expect(render()).not.toContain('Donate on');
    auth.isPasskeyUser = false;
    expect(render()).toContain('Donate on Fixture');
  });
});

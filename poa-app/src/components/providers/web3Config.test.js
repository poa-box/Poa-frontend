import { afterEach, expect, it, vi } from 'vitest';

const burnerConnector = vi.hoisted(() => vi.fn(() => 'burner'));
vi.mock('@/services/e2e/burnerConnector', () => ({ burnerConnector }));
vi.mock('wagmi', () => ({ createConfig: config => config, http: url => url }));
vi.mock('@rainbow-me/rainbowkit', () => ({
  connectorsForWallets: () => ['wallet'],
  darkTheme: vi.fn(),
}));
vi.mock('@rainbow-me/rainbowkit/wallets', () => ({
  braveWallet: {}, coinbaseWallet: {}, frameWallet: {}, injectedWallet: {}, rabbyWallet: {}, safeWallet: {},
}));
vi.mock('@/lib/wallet/coinbaseStartup', () => ({ deferEmptyCoinbaseProbe: connector => connector }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  burnerConnector.mockClear();
});

it.each([
  ['true', 'passkey', []],
  ['true', 'eoa', ['burner']],
  ['false', 'passkey', ['wallet']],
])('registers only the intended wallets for E2E=%s as %s', async (enabled, identity, expected) => {
  vi.stubEnv('NEXT_PUBLIC_E2E_MODE', enabled);
  vi.stubEnv('NEXT_PUBLIC_E2E_AS', identity);
  const { wagmiConfig } = await import('@/components/providers/web3Config');
  expect(wagmiConfig.connectors).toEqual(expected);
  expect(burnerConnector).toHaveBeenCalledTimes(expected.includes('burner') ? 1 : 0);
  expect(wagmiConfig.multiInjectedProviderDiscovery).toBe(enabled !== 'true');
});

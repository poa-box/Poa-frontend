import { requireRawUint } from '@poa-box/core/amounts';
import { ERC20Abi } from '@poa-box/core/abis/ERC20';
import { treasuryTokenAddress } from '@poa-box/core/treasury/planning';
import { getNetworkByChainId } from '@/config/networks';
import { getBountyTokenOptions, getTokenByAddress } from '@/util/tokens';
import { createPublicClientForChain } from '@/services/web3/utils/publicChainClient';

export function treasuryCurrencies(chainId) {
  const native = getNetworkByChainId(chainId)?.nativeCurrency;
  const configured = getBountyTokenOptions(chainId);
  return native ? [
    { ...native, address: treasuryTokenAddress(''), isNative: true, isStable: native.usdPegged === true },
    ...configured,
  ] : configured;
}

export function treasuryAccounts(executor, payments) {
  if (!executor || !payments) return [];
  const accounts = [{ address: executor.toLowerCase(), label: 'treasury' }];
  if (payments.toLowerCase() !== accounts[0].address) {
    accounts.push({ address: payments.toLowerCase(), label: 'deposits' });
  }
  return accounts;
}

// Display holdings only. Payout planning has separate spendability checks.
export async function readTreasuryBalances({ chainId, executor, payments, taskManager, extraPoolAssets }) {
  const accounts = treasuryAccounts(executor, payments);
  const currencies = treasuryCurrencies(chainId);
  const poolCurrencies = taskManager ? [
    ...getBountyTokenOptions(chainId),
    ...(extraPoolAssets ? extraPoolAssets.split(',').map(getTokenByAddress) : []),
  ] : [];
  let client, blockNumber;
  try {
    client = createPublicClientForChain(chainId);
    blockNumber = await client.getBlockNumber();
    if (blockNumber == null) throw new Error('No balance snapshot available');
  } catch (error) {
    const unavailable = currency => ({ ...currency, balance: null, error });
    return { balances: currencies.map(unavailable), pool: poolCurrencies.map(unavailable), error };
  }

  // A failed account read invalidates only the affected currency's sum.
  const read = async (currency, holders) => {
    try {
      if (!holders.length) throw new Error('Treasury accounts unavailable');
      const values = await Promise.all(holders.map(async ({ address }) => {
        const raw = currency.isNative
          ? await client.getBalance({ address, blockNumber })
          : await client.readContract({ address: currency.address.toLowerCase(), abi: ERC20Abi,
            functionName: 'balanceOf', args: [address], blockNumber });
        return BigInt(requireRawUint(String(raw)));
      }));
      return { ...currency, balance: values.reduce((sum, value) => sum + value, 0n).toString() };
    } catch (error) {
      return { ...currency, balance: null, error };
    }
  };
  const [balances, pool] = await Promise.all([
    Promise.all(currencies.map(currency => read(currency, accounts))),
    Promise.all(poolCurrencies.map(currency => read(currency, [{ address: taskManager.toLowerCase() }]))),
  ]);
  return { balances, pool };
}

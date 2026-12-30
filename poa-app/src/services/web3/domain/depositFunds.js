import { ERC20Abi } from '@poa-box/core/abis/ERC20';
import { requireRawUint } from '@poa-box/core/amounts';
import { createPublicClientForChain } from '@/services/web3/utils/publicChainClient';

export async function readDepositFunds({ chainId, account, asset, spender }) {
  const client = createPublicClientForChain(chainId);
  if (!asset) {
    return { balance: requireRawUint(await client.getBalance({ address: account })) };
  }

  // Sending directly to the task pool does not require an allowance.
  const read = (functionName, args) => client.readContract({ address: asset, abi: ERC20Abi, functionName, args });
  const [balance, allowance] = await Promise.all([
    read('balanceOf', [account]),
    spender ? read('allowance', [account, spender]) : 0n,
  ]);
  return { balance: requireRawUint(balance), allowance: requireRawUint(allowance) };
}

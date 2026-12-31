import { ethers } from 'ethers';
import { DEFAULT_DEPLOY_CHAIN_ID, getNetworkByChainId } from '@/config/networks';
import { formatExactAmount, parseTokenAmount } from '@/util/formatToken';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { getBountyTokenOptions } from '@/util/tokens';

export function startingCurrencies(chainId = DEFAULT_DEPLOY_CHAIN_ID) {
  return getBountyTokenOptions(chainId);
}

export function findCurrency(options, address) {
  if (typeof address !== 'string' || !ethers.utils.isAddress(address)) return undefined;
  return options.find(option => option.address.toLowerCase() === address.toLowerCase());
}

export function startingTaskTerms(task, label, currencies) {
  const bounty = findCurrency(currencies, task.bountyToken);
  const reward = `${task.payout || 0} ${label}`;
  const extra = bounty && task.bountyPayout ? ` + ${task.bountyPayout} ${bounty.symbol}` : '';
  return reward + extra + (task.requiresApplication ? ' · Application required' : '');
}

export function projectCurrencies(project, options) {
  const available = new Set();
  for (const row of project?.bounties || []) {
    const currency = findCurrency(options, row.token);
    if (!currency) continue;
    try {
      if (parseTokenAmount(row.cap, currency.decimals) !== '0') available.add(currency);
    } catch { /* Show the project validation error before offering this currency. */ }
  }
  return [...available];
}

export function hasStartingBounty(task) {
  if (task.bountyToken && task.bountyToken !== ethers.constants.AddressZero) return true;
  try {
    return parseTokenAmount(task.bountyPayout) !== '0';
  } catch { return true; }
}

// Mirrors the core bootstrap amount bounds. A zero project cap on Shares
// permits unlimited rewards, while a zero bounty cap disables that currency.
const MAX_AMOUNT = 10n ** 24n;
const UNLIMITED_CAP = (1n << 128n) - 1n;

export function validateStartingWork(state) {
  const { projects = [], tasks = [] } = state?.bootstrap || {};
  if (!projects.length && !tasks.length) return [];
  const chainId = state.selectedChainId ?? DEFAULT_DEPLOY_CHAIN_ID;
  const currencies = startingCurrencies(chainId);
  const network = getNetworkByChainId(chainId)?.name || 'the selected network';
  const shares = {
    decimals: 18,
    symbol: resolveTokenLabel({
      useTokenSymbol: state.organization?.useTokenSymbol, symbol: state.organization?.tokenSymbol,
    }),
  };
  const errors = [];

  function title(row, name) {
    if (!row.title?.trim()) errors.push(`Give ${name} a title.`);
    else if (new TextEncoder().encode(row.title).length > 256) {
      errors.push(`Shorten the title of ${name} to 256 bytes or fewer.`);
    }
  }

  function amount(value, { decimals, symbol }, name, cap = false) {
    try {
      const raw = BigInt(parseTokenAmount(value, decimals));
      if (!cap && !raw) errors.push(`Enter a positive ${symbol} reward for ${name}.`);
      if (raw > MAX_AMOUNT && !(cap && raw === UNLIMITED_CAP)) {
        errors.push(`The ${symbol} amount for ${name} must be at most ${formatExactAmount(MAX_AMOUNT, decimals)}.`);
      }
      return raw;
    } catch {
      errors.push(`Enter a valid ${symbol} amount for ${name} with up to ${decimals} decimal places.`);
      return 0n;
    }
  }

  const budgets = projects.map((project, i) => {
    const name = `project ${i + 1}`;
    title(project, name);
    amount(project.cap, shares, name, true);
    if (project.managers?.some(address => address !== '' &&
      (!ethers.utils.isAddress(address) || address === ethers.constants.AddressZero))) {
      errors.push(`Check the manager addresses in ${name}.`);
    }
    const caps = new Map();
    for (const row of project.bounties || []) {
      if (!row?.token && !row?.cap) continue;
      const currency = findCurrency(currencies, row.token);
      if (!currency) {
        errors.push(`Choose a bounty currency available on ${network} for ${name}, or remove the bounty.`);
      } else if (caps.has(currency.address)) {
        errors.push(`Use one ${currency.symbol} cap for ${name}. Remove the duplicate currency.`);
      } else {
        caps.set(currency.address, amount(row.cap, currency, name, true));
      }
    }
    return caps;
  });

  tasks.forEach((task, i) => {
    const name = `task ${i + 1}`;
    title(task, name);
    amount(task.payout, shares, name);
    const index = Number(task.projectIndex);
    if (!Number.isInteger(index) || index > 255 || !budgets[index]) {
      errors.push(`Choose a starting project for ${name}.`);
      return;
    }
    if (!task.bountyToken || task.bountyToken === ethers.constants.AddressZero) {
      if (hasStartingBounty(task)) {
        errors.push(`Choose a currency for ${name} or clear its bounty amount.`);
      }
      return;
    }
    const currency = findCurrency(currencies, task.bountyToken);
    if (!currency) {
      errors.push(`Choose a bounty currency available on ${network} for ${name}, or remove the bounty.`);
      return;
    }
    const remaining = budgets[index].get(currency.address);
    const value = amount(task.bountyPayout, currency, name);
    if (remaining === undefined || remaining < value) {
      errors.push(`Set a ${currency.symbol} cap on project ${index + 1} that covers all its bounties, including ${name}.`);
    } else {
      budgets[index].set(currency.address, remaining - value);
    }
  });
  return errors;
}

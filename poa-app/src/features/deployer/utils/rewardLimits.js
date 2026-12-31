import { requireRawUint } from '@poa-box/core/amounts';
import { formatExactAmount, parseTokenAmount } from '@/util/formatToken';
import { DEFAULT_TOKEN_LABEL, resolveTokenLabel } from '@/util/tokenLabel';

// POP's ParticipationToken limits issuance per seven-day period and per award.
// EducationHub additionally limits the payout a lesson creator can set.
// Keep every input as exact decimal text and every result as a raw uint string.
export function prepareRewardPolicy(limits, { educationEnabled, taskPayouts = [], label = DEFAULT_TOKEN_LABEL }) {
  const errors = [];
  const policy = {};
  const fields = [
    ['epochCap', 'seven-day limit', 256],
    ['delegatedAwardCap', 'per-reward limit', 256],
    ['creatorRewardCap', 'lesson reward limit', 128],
  ];
  for (const [field, name, bits] of fields) {
    const optional = field === 'creatorRewardCap';
    const value = limits?.[field];
    if (optional && (value === undefined || value === '')) {
      policy[field] = '0';
      continue;
    }
    try {
      if (typeof value !== 'string') throw new TypeError('Reward limits require exact decimal text.');
      policy[field] = requireRawUint(parseTokenAmount(value), bits);
      if (!optional && policy[field] === '0') {
        errors.push(`Set the ${name} above zero to enable ${label} rewards.`);
      }
    } catch {
      errors.push(`Enter a valid ${name} in ${label} using up to 18 decimal places.`);
    }
  }
  if (errors.length) return { errors };

  const award = BigInt(policy.delegatedAwardCap);
  if (award > BigInt(policy.epochCap)) {
    errors.push('The per-reward limit cannot exceed the seven-day limit.');
  }
  if (!educationEnabled && policy.creatorRewardCap !== '0') {
    errors.push('Enable learning or clear the lesson reward limit.');
  } else if (BigInt(policy.creatorRewardCap) > award) {
    errors.push('The lesson reward limit cannot exceed the per-reward limit.');
  }
  // TaskManager checks each payout at creation. The seven-day budget is
  // consumed on completion, so outstanding rewards do not count against it.
  const largest = taskPayouts.reduce((max, raw) => {
    const payout = BigInt(raw);
    return payout > max ? payout : max;
  }, 0n);
  if (largest > award) {
    errors.push(`A starting task offers ${formatExactAmount(largest)} ${label}. Raise the per-reward limit or lower that reward.`);
  }
  return errors.length ? { errors } : { errors, policy };
}

export function validateRewardLimits(state) {
  const limits = state?.features?.rewardLimits;
  const label = resolveTokenLabel({
    useTokenSymbol: state?.organization?.useTokenSymbol, symbol: state?.organization?.tokenSymbol,
  });
  const { tasks = [], projects = [] } = state?.bootstrap || {};
  if (limits == null) {
    return tasks?.length ? [`Enable ${label} rewards before adding starting tasks, or remove those tasks.`] : [];
  }
  const taskPayouts = [];
  const errors = [];
  try {
    // Each project reserves its own budget immediately when a task is created.
    const totals = new Map();
    for (const task of tasks) {
      const amount = BigInt(parseTokenAmount(task.payout));
      const index = Number(task.projectIndex);
      taskPayouts.push(amount);
      totals.set(index, (totals.get(index) || 0n) + amount);
    }
    for (const [index, total] of totals) {
      const project = projects[index];
      const cap = BigInt(parseTokenAmount(project?.cap));
      if (cap && total > cap) {
        errors.push(`Starting tasks in “${project.title}” total ${formatExactAmount(total)} ${label}. Raise the project cap or lower the rewards.`);
      }
    }
  } catch {
    return [`Check the ${label} amounts on your starting projects and tasks.`];
  }
  const policy = prepareRewardPolicy(limits, {
    educationEnabled: state.features.educationHubEnabled === true, taskPayouts, label,
  });
  return [...policy.errors, ...errors];
}

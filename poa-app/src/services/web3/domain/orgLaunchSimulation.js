import { getOrgDeployerInterface, decodeOrgDeploymentResult } from '@/features/deployer/utils/orgDeployerBoundary';

const setupIssues = {
  OrgExistsMismatch: 'This organization name is taken. Choose another name in Details.',
  InvalidRoleConfiguration: 'Check which roles have permissions in Roles.',
  InvalidAddress: 'Check the account addresses of your founding members in Roles.',
  QuickJoinRoleNotOpen: 'Only open roles can use Quick Join. Check how people join in Roles.',
  DuplicateGroupMemberRole: 'A group includes the same role twice. Check your groups in Roles.',
  RoleCapacityBelowGenesisSeed: 'A role has more founding members than places. Increase its member limit in Roles.',
};

const launchIssues = {
  '0xe3813bd4': 'Give each starting task a reward greater than zero in Tools.',
  '0xe1af8292': 'Check the voting weights in Voting.',
  '0x98dd2bb2': 'Check the reward limits in Tools.',
  '0xdb2c54e6': 'A reward exceeds its limit. Check your starting tasks in Tools.',
  '0x50b2c4e1': 'Check the starting task rewards and project limits in Tools.',
  '0x6427d1a0': 'The founding voters can’t meet the voting requirements. Edit Voting or add founding members in Roles.',
  '0xfea59956': 'The weights in Voting must add up to 100%.',
  '0x50d51d8b': 'Reduce the number of voting classes in Voting.',
  '0x1e565eaa': 'Check your voting classes in Voting.',
};

// RPCs can either throw a nested error or return revert bytes as a call result.
// Only display messages we recognize, never the raw provider response.
function launchIssue(schema, data) {
  const selector = typeof data === 'string' ? data.slice(0, 10).toLowerCase() : '';
  let issue = launchIssues[selector];
  if (!issue && selector.startsWith('0x')) {
    try {
      const { name } = getOrgDeployerInterface(schema).parseError(data);
      issue = setupIssues[name];
    } catch { /* Unrecognized response. */ }
  }
  return new Error((issue || 'We couldn’t verify your setup. Check your connection and try again.') + ' Nothing was sent.');
}

export async function simulateDeployCalldata({ provider, to, from, calldata, valueWei, orgDeployerSchema: schema }) {
  const tx = { to, from, data: calldata };
  if (valueWei?.gt(0)) tx.value = valueWei.toHexString();
  let data;
  try {
    data = await provider.call(tx);
  } catch (error) {
    const reason = error?.error?.data ?? error?.data;
    throw launchIssue(schema, reason?.data ?? reason);
  }
  try {
    return decodeOrgDeploymentResult({ schema, calldata, data });
  } catch {
    throw launchIssue(schema, data);
  }
}

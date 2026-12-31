import { ethers } from 'ethers';
import { getAdditionalMembers } from '@/features/deployer/utils/additionalMembers';
import { resolveTokenLabel } from '@/util/tokenLabel';

/**
 * Mirror GovernanceFactory.validateElectorate after core validates the tuple.
 * New organizations have no previous-block balance. Every DIRECT class uses
 * the same canVote roles because toCoreDeployConfig leaves subjectIds empty.
 * Poll participation is independent of the electorate for binding decisions.
 */
export function launchElectorateErrors(config, state, deployerAddress, { membersResolved = false } = {}) {
  const { roles, roleAssignments, hybridVoting } = config;
  const errors = [];
  const voters = new Set();
  const proposalRoles = new Set(roleAssignments.hybridProposalCreatorRoles);
  const founder = deployerAddress?.toLowerCase() || 'founder';
  let canPropose = false;

  roles.forEach((role, index) => {
    const { mintToDeployer, additionalWearers } = role.distribution;
    // Until resolveRoleUsernames runs, the picker replaces additionalWearers.
    // Names may resolve to a single address, including the founder. On the
    // final pass count only the exact, deduplicated addresses being encoded.
    const picked = membersResolved ? [] : getAdditionalMembers(state.roles[index]);
    const people = picked.length
      ? picked.map(member => member.address || `username:${member.username.toLowerCase()}`)
      : additionalWearers.map(address => address.toLowerCase());
    if (mintToDeployer) people.push(founder);
    if (proposalRoles.has(index) && people.length) canPropose = true;
    if (role.canVote) people.forEach(person => voters.add(person));
  });

  if (!canPropose) {
    errors.push('Give at least one starting member a role that can create proposals.');
  }
  if (!roles.some(role => role.canVote)) {
    errors.push('At least one role must be able to vote on proposals.');
  } else if (!voters.size) {
    errors.push('Give at least one starting member a role that can vote on proposals.');
  } else if (voters.size < hybridVoting.quorum) {
    const count = voters.size === 1 ? '1 starting member can vote' : `${voters.size} starting members can vote`;
    errors.push(`Only ${count}. Add more voters or lower the proposal minimum from ${hybridVoting.quorum} to ${voters.size} or fewer.`);
  }

  const { classes, thresholdPct } = hybridVoting;
  if (classes.some(row => row.strategy === 'ERC20_BAL' && row.asset !== ethers.constants.AddressZero)) {
    errors.push('Remove the custom voting asset. New organizations can only count contributions earned here.');
  }
  const memberWeight = classes.reduce((sum, row) => sum + (row.strategy === 'DIRECT' ? row.slicePct : 0), 0);
  if (memberWeight < thresholdPct) {
    const label = resolveTokenLabel({ useTokenSymbol: state.organization.useTokenSymbol, symbol: config.token.symbol });
    const remedy = memberWeight
      ? `Raise the member vote to at least ${thresholdPct}% or lower the approval threshold to ${memberWeight}% or less.`
      : `Give the member vote at least ${thresholdPct}% of the voting power.`;
    errors.push(`No one has earned ${label} at launch, so members can reach only ${memberWeight}% support. ${remedy}`);
  }
  return errors;
}

import React from 'react';
import {
  Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalFooter, ModalCloseButton,
} from '@chakra-ui/react';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { ethers } from 'ethers';
import { getTokenByAddress } from '@/util/tokens';
import { formatExactAmount } from '@/util/formatToken';
import { membershipSummary } from '@/features/deployer/components/role/NativeMembershipFields';
import {
  count, Details, Lines, names, permissions, roleNames, taskGrants, voteRule, votingPower,
} from './review/ReviewDetails';
import styles from './review/Review.module.css';

const modules = {
  executor: 'Decisions', hybridVoting: 'Proposals', directDemocracyVoting: 'Polls',
  quickJoin: 'Joining', participationToken: 'Rewards', taskManager: 'Tasks',
  educationHub: 'Learning', paymentManager: 'Payments', membershipAuthority: 'Membership',
  zkEmailInvites: 'Email invitations',
};
const hasAddress = value => Boolean(value) && !/^0x0+$/i.test(value);
const feeSource = { sponsored: 'Covered by Poa', account: 'Paid from your account', wallet: 'Paid from your wallet' };

// Assignment bitmaps have at most 16 roles. Convert via String for decoded BigNumbers.
function assigned(params, key) {
  const bitmap = Number(String(params.roleAssignments?.[key + 'Bitmap'] ?? 0));
  return names(params.roles.filter((_, index) => bitmap & (1 << index)));
}

function StartingWork({ bootstrap, label }) {
  if (!bootstrap?.projects?.length) return null;
  const amount = (raw, address) => {
    const unit = getTokenByAddress(address);
    return formatExactAmount(String(raw), unit.decimals) + ' ' + unit.symbol;
  };
  const name = row => ethers.utils.toUtf8String(row.title);
  return <Details title="Starting projects and rewards">
    {bootstrap.projects.map((project, i) => <section key={i}>
      <strong>{name(project)}</strong>
      <Lines rows={[
        ['Project limit', String(project.cap) === '0' ? 'No limit' : formatExactAmount(String(project.cap)) + ' ' + label],
        ...project.bountyTokens.map((token, j) => ['Bounty budget', amount(project.bountyCaps[j], token)]),
        ...bootstrap.tasks.filter(task => Number(task.projectIndex) === i)
          .map(task => [name(task), formatExactAmount(String(task.payout)) + ' ' + label
            + (hasAddress(task.bountyToken) ? ' + ' + amount(task.bountyPayout, task.bountyToken) : '')]),
      ]} />
    </section>)}
  </Details>;
}

function PreparedDetails({ params, predicted, founder, label, nativeSymbol }) {
  const { roles, taskManagerPerms, groups, paymasterConfig: fees } = params;
  const assignments = roles.map(role => {
    const people = [...(role.distribution?.mintToDeployer ? ['You'] : []), ...(role.distribution?.additionalWearers || [])];
    return [role.name, people.join(', ') || 'No members yet'];
  });
  const seconds = Number(fees?.defaultBudgetEpochLen);
  const period = seconds % 604800 === 0 ? count(seconds / 604800, 'week')
    : seconds % 86400 === 0 ? count(seconds / 86400, 'day') : count(seconds / 3600, 'hour');
  return <>
    <Details title="Starting members and permissions">
      <Lines rows={[
        ...assignments,
        ...(groups || []).map(group => [group.name, roleNames(roles, group.memberRoleIndices)]),
        ...Object.entries(permissions).map(([key, title]) => [title, assigned(params, key)]),
        ...(taskManagerPerms?.roleIndices || []).map((index, i) =>
          [`${roles[index]?.name} tasks`, taskGrants(Number(taskManagerPerms.masks[i]))]),
      ]} />
    </Details>
    <Details title="Setup details">
      <Lines rows={[
        ['Founder', founder],
        params.autoUpgrade != null && ['Automatic updates', params.autoUpgrade ? 'On' : 'Off'],
        ...roles.map(role => [`${role.name} limit`, Number(role.maxMembers) || 'Unlimited']),
        ...(params.hybridClasses || []).map((row, i) => Number(row.minBalance) > 0 &&
          [`Group ${i + 1} minimum`, `${formatExactAmount(String(row.minBalance))} ${label}`]),
        Number(fees?.defaultBudgetCapPerEpoch) > 0 && ['Member fee budget',
          `${formatExactAmount(String(fees.defaultBudgetCapPerEpoch))} ${nativeSymbol} every ${period}`],
        ...Object.entries(modules).filter(([key]) => hasAddress(predicted?.[key]))
          .map(([key, title]) => [title, predicted[key]]),
      ]} />
    </Details>
  </>;
}

// Read the prepared deployment tuple directly. The wallet fee and the optional
// deposit for future member actions are separate amounts.
export function DeploymentPreviewModal({ data, onConfirm, onCancel }) {
  if (!data) return null;
  const { params, predicted, metadata, feeMode, maxFee, fundingEth, nativeSymbol, networkName } = data;
  const { roles, bootstrap, hybridThresholdPct, ddThresholdPct } = params;
  const name = params.orgName || data.orgName;
  const longName = name?.length > 28;
  const founder = params.deployerAddress || data.deployerAddress;
  const label = resolveTokenLabel({ useTokenSymbol: metadata?.useTokenSymbol, symbol: params.tokenSymbol });
  const admin = roles[String(params.metadataAdminRoleIndex)]?.name || 'No individual role';
  const projects = bootstrap?.projects?.length || 0;
  const tasks = bootstrap?.tasks?.length || 0;
  const education = predicted ? hasAddress(predicted.educationHub) : params.educationHubConfig?.enabled;
  const invites = hasAddress(predicted?.zkEmailInvites);

  return <Modal isOpen onClose={onCancel} size="xl" scrollBehavior="inside" isCentered>
    <ModalOverlay bg="rgba(23,23,33,.48)" />
    <ModalContent className={styles.dialog} bg="#fffdf4" border="1.5px solid #171721"
      borderRadius="16px" boxShadow="none" w="calc(100% - 24px)" my="12px" maxH="calc(100dvh - 24px)">
      <ModalHeader fontSize="24px" fontWeight="700" lineHeight="1.15" px={5} pr={12} pb={3}>
        Confirm launch
      </ModalHeader>
      <ModalCloseButton aria-label="Cancel launch" />
      <ModalBody px={5} py={0}>
        <p>Check the details for <strong>{name}</strong>. Confirming publishes your descriptions. You’ll still approve the launch with your account.</p>
        <div className={styles.note}>
          <Lines rows={[
            ['Network', networkName],
            params.deployerUsername && ['Founder', '@' + params.deployerUsername],
            ['Rewards', label],
            data.rewardLimits ? ['Per seven days', data.rewardLimits.epochCap + ' ' + label] : ['Awards', 'Off'],
            data.rewardLimits && ['Per reward', data.rewardLimits.delegatedAwardCap + ' ' + label],
            data.rewardLimits && education && ['Per lesson', (data.rewardLimits.creatorRewardCap || '0') + ' ' + label],
            feeSource[feeMode] && ['Launch fee', feeSource[feeMode]],
            maxFee && ['Maximum fee', maxFee],
            Number(fundingEth) > 0 && ['Deposit for member fees', `${fundingEth} ${nativeSymbol || ''}`],
          ]} />
        </div>
        <section>
          <h2>Membership</h2>
          {roles.map((role, i) => <p key={i}>{role.vouching?.enabled
            ? `${role.name} · ${membershipSummary(role, roles)}.`
            : role.open ? `Anyone can join ${role.name}.` : `${role.name} is granted through governance.`}</p>)}
        </section>
        <section>
          <h2>Decisions</h2>
          <Lines rows={[
            ['Proposal voters', names(roles.filter(role => role.canVote))],
            hybridThresholdPct != null && ['To pass', voteRule(hybridThresholdPct, params.hybridQuorum)],
            ['Voting power', votingPower(params.hybridClasses || [], label)],
            ['Poll voters', assigned(params, 'ddVotingRoles')],
            ddThresholdPct != null && ['Polls', voteRule(ddThresholdPct, params.ddQuorum)],
            ['Org profile edits', admin],
          ]} />
        </section>
        <section>
          <h2>Also included</h2>
          <Lines rows={[
            ['Learning', education ? 'On' : 'Off'],
            ['Treasury link', metadata?.hideTreasury ? 'Hidden' : 'Visible'],
            invites && ['Email invitations', 'Add addresses in Settings and turn on by vote'],
            (projects + tasks > 0) && ['Starting work', `${count(projects, 'project')} and ${count(tasks, 'task')}`],
          ]} />
          <StartingWork bootstrap={bootstrap} label={label} />
          <PreparedDetails params={params} predicted={predicted} founder={founder} label={label} nativeSymbol={nativeSymbol} />
        </section>
      </ModalBody>
      <ModalFooter px={5} py={3} borderTop="1px solid #a6a39b">
        <div className={styles.actions}>
          <button type="button" className={styles.edit} onClick={onCancel}>Not yet</button>
          <button type="button" className={styles.primary} onClick={onConfirm} disabled={feeMode === 'account' && !maxFee}>
            {feeMode === 'account' ? 'Pay from my account and create' : longName ? 'Create organization' : 'Create ' + name}
          </button>
        </div>
      </ModalFooter>
    </ModalContent>
  </Modal>;
}

export default DeploymentPreviewModal;

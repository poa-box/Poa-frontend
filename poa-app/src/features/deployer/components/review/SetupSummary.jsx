import React from 'react';
import { Badge, Image } from '@chakra-ui/react';
import { PiBuildings, PiGear, PiPencilSimple, PiScales, PiUsersThree } from 'react-icons/pi';
import { useIpfsImage } from '@/hooks/useIpfsImage';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { TaskPermission } from '@/util/permissions';
import { nativeMembershipWarnings } from '@/lib/deployment/nativeDraft';
import { toCoreDeployConfig } from '@/lib/deployment/coreDeployment';
import { STEPS } from '@/features/deployer/context/DeployerContext';
import { membershipSummary } from '@/features/deployer/components/role/NativeMembershipFields';
import { countGenesisVoters, getAdditionalMembers, memberLabel } from '@/features/deployer/utils/additionalMembers';
import { POWER_BUNDLE_LIST, roleHasBundle } from '@/features/deployer/utils/powerBundles';
import { startingCurrencies, startingTaskTerms } from '@/features/deployer/utils/startingWork';
import { limits } from '@/features/deployer/validation/sponsorship';
import { count, Details, Lines, names, permissions, roleNames, taskGrants, voteRule, votingPower } from './ReviewDetails';
import styles from './Review.module.css';

function Section({ title, icon, onEdit, children }) {
  return <section className={styles.section}>
    <div className={styles.heading}>
      {icon}
      <h2>{title}</h2>
      <button type="button" className={styles.edit} aria-label={`Edit ${title}`} onClick={onEdit}>
        <PiPencilSimple aria-hidden /> Edit
      </button>
    </div>
    <div className={styles.body}>{children}</div>
  </section>;
}

function Note({ children }) {
  return <div className={styles.note}>{children}</div>;
}

function Team({ state, address }) {
  const { roles, permissions: grants } = state;
  const startingRoles = roles.filter(role => role.distribution?.mintToDeployer ||
    (address && getAdditionalMembers(role).some(member => member.address === address.toLowerCase())));
  const admission = new Map();
  for (const role of roles) {
    const rule = membershipSummary(role, roles);
    if (!admission.has(rule)) admission.set(rule, []);
    admission.get(rule).push(role);
  }
  return <>
    <Lines rows={[
      ['Your roles', names(startingRoles)],
      ...Array.from(admission, ([rule, group]) => [
        group.length === roles.length && startingRoles.length === roles.length ? 'Joining' : names(group), rule,
      ]),
    ]} />
    {roles.length === 1 && <p>Members can vote to add more roles later.</p>}
    {roles.length > 0 && roles.every(role => role.open && !role.vouching?.enabled) &&
      <Note>Anyone can join every role. Require vouches if members should approve newcomers.</Note>}
    {nativeMembershipWarnings(roles, address).map((warning, i) => <Note key={i}>{warning}</Note>)}
    <Details title="Founding members and permissions">
      {roles.map((role, i) => {
        const members = getAdditionalMembers(role);
        const founder = role.distribution?.mintToDeployer;
        const others = members.filter(m => !(founder && address && m.address === address.toLowerCase()));
        const labels = [...(founder ? ['you'] : []), ...others.map(m => memberLabel(m) + (!m.address ? ' (unverified)' : ''))];
        const bundles = POWER_BUNDLE_LIST.filter(bundle => roleHasBundle(grants, i, bundle.id)).map(bundle => bundle.name);
        // The adapter removes stray CREATE bits and core then seeds the selected creators.
        const mask = (state.taskManagerPerms?.[i] & ~TaskPermission.CREATE) |
          (grants.taskCreatorRoles?.includes(i) ? TaskPermission.CREATE : 0);
        return <div key={i}>
          <strong>{role.name}</strong>
          <Lines rows={[
            ['At launch', labels.join(', ') || 'No members yet'],
            ['Member limit', role.maxMembers || 'Unlimited'],
            bundles.length > 0 && ['Powers', bundles.join(', ')],
            ['Task permissions', taskGrants(mask)],
          ]} />
          {others.length < members.length && <p>You were listed twice and receive this role once.</p>}
        </div>;
      })}
      <Lines rows={[
        ...(state.groups || []).map(group => [group.name, roleNames(roles, group.memberRoleIndices)]),
        ...Object.entries(permissions).map(([key, label]) => [label, roleNames(roles, grants[key])]),
      ]} />
    </Details>
  </>;
}

function Governance({ state, address, classes, label }) {
  const { roles, voting, permissions: grants } = state;
  const polls = roles.filter((_, i) => grants.ddVotingRoles?.includes(i)).map(role => ({ ...role, canVote: true }));
  const equal = classes.reduce((sum, c) =>
    sum + (c.strategy === 'DIRECT' || Number(c.strategy) === 0 ? Number(c.slicePct) : 0), 0);
  const proposalCount = countGenesisVoters(roles, address);
  const pollCount = countGenesisVoters(polls, address);
  const voters = roles.filter(role => role.canVote);
  const sameVoters = roles.every((role, i) => !!role.canVote === !!grants.ddVotingRoles?.includes(i));
  const sameThreshold = voting.hybridQuorum === voting.ddQuorum && voting.hybridVoterQuorum === voting.ddVoterQuorum;
  const contribution = classes.reduce((sum, c) =>
    sum + (c.strategy === 'ERC20_BAL' || Number(c.strategy) === 1 ? Number(c.slicePct) : 0), 0);
  const showClasses = classes.length > (equal > 0 && contribution > 0 ? 2 : 1)
    || classes.some(c => c.quadratic || Number(c.minBalance) > 0);
  return <>
    <h3 className={styles.voteHeading}>Proposal votes</h3>
    <div className={styles.power}>
      <div><strong>{equal}%</strong> Equal voice</div>
      <div><strong>{contribution}%</strong> From {label}</div>
      <div className={styles.bar} aria-hidden="true">
        <span style={{ width: equal + '%' }} /><span style={{ width: contribution + '%' }} />
      </div>
    </div>
    <Lines rows={[
      showClasses && ['Voting classes', votingPower(classes, label)],
      ...classes.map((c, i) => Number(c.minBalance) > 0 && [`Class ${i + 1} minimum`, `${c.minBalance} ${label}`]),
      ['Poll votes', 'All count equally'],
      [sameVoters ? 'Voters for both' : 'Proposal voters', names(voters)],
      !sameVoters && ['Poll voters', names(polls)],
      [sameThreshold ? 'Proposals & polls' : 'Proposals', voteRule(voting.hybridQuorum, voting.hybridVoterQuorum)],
      !sameThreshold && ['Polls', voteRule(voting.ddQuorum, voting.ddVoterQuorum)],
    ]} />
    {equal > 0 && equal < 100 && <Note>Until voters earn {label}, proposals can get up to {equal}% support.
      {equal === voting.hybridQuorum && ' Everyone voting must agree.'}</Note>}
    {voting.hybridVoterQuorum > proposalCount &&
      <Note>Only {count(proposalCount, 'voter')} at launch. Proposals need {voting.hybridVoterQuorum} voters, even to lower the minimum. Add voters or lower it before launch.</Note>}
    {voting.ddVoterQuorum > pollCount &&
      <Note>Polls need {voting.ddVoterQuorum} voters. Only {count(pollCount, 'poll voter')} at launch.</Note>}
    {classes.some(c => (c.strategy === 'DIRECT' || c.strategy === 0) && c.slicePct >= 90) && voting.hybridQuorum <= 40 &&
      <Note>A small group could pass a proposal. Consider raising the support needed.</Note>}
  </>;
}

function Settings({ state, config, network, label }) {
  const { features, paymaster: fees, roles } = state;
  const { projects = [], tasks = [] } = state.bootstrap || {};
  const currencies = tasks.length ? startingCurrencies(state.selectedChainId) : [];
  const index = config?.metadataAdminRoleIndex;
  const admin = config && index === undefined ? 'No individual role' : roles[index]?.name;
  const unit = network?.nativeCurrency?.symbol || '';
  const period = Number(fees?.budgetEpochValue) === 1 ? fees.budgetEpochUnit?.replace(/s$/, '')
    : `${fees?.budgetEpochValue} ${fees?.budgetEpochUnit}`;
  const rewards = features.rewardLimits;
  const deposit = fees?.enabled && Number(fees.fundingAmountEth) > 0;
  return <>
    <Lines rows={[
      ['Network', network?.name || 'Choose a network'],
      ['Learning', features.educationHubEnabled ? 'On' : 'Off'],
      ['Treasury link', features.hideTreasury ? 'Hidden' : 'Visible'],
      ['Profile edits', <Badge key="admin" px={3} borderRadius="full" bg={admin ? '#ceefc6' : 'warmGray.100'}
        color={admin ? '#153e35' : 'warmGray.600'}>{admin || 'Not configured'}</Badge>],
      ['Email invites', features.zkEmailInvitesEnabled ? 'Needs a vote to activate' : 'Off'],
      ['Rewards', !rewards ? `Off · Set limits to award ${label}`
        : !rewards.epochCap || !rewards.delegatedAwardCap ? 'Finish setting limits in Tools'
        : `${rewards.delegatedAwardCap} ${label} per reward, ${rewards.epochCap} ${label} per 7 days`],
      features.educationHubEnabled && rewards &&
        ['Per lesson', `${rewards.creatorRewardCap || '0'} ${label}`],
      ['Member fees', !fees?.enabled ? 'Paid by members' : deposit
        ? `${fees.fundingAmountEth} ${unit} starting deposit` : 'Awaiting funding · No deposit'],
      (projects.length || tasks.length) && ['Starting work', `${count(projects.length, 'project')} and ${count(tasks.length, 'task')}`],
    ]} />
    {features.zkEmailInvitesEnabled && (!fees?.enabled || !(Number(fees.budgetCapEth) > 0)) &&
      <Note>Email invitations need a budget to cover joining fees. Set one now or turn off invitations. You can’t add this budget in the app later.</Note>}
    {features.zkEmailInvitesEnabled && fees?.enabled && !fees.autoWhitelistContracts &&
      <Note>Include standard actions in Tools to cover email joining fees.</Note>}
    {features.zkEmailInvitesEnabled && fees?.enabled && Number(fees.budgetCapEth) > 0 && !(Number(fees.fundingAmountEth) > 0) &&
      <Note>Fund joining fees before sending email invitations.</Note>}
    {(fees?.enabled || projects.length > 0 || tasks.length > 0) && <Details title={fees?.enabled
      ? projects.length ? 'Fee limits and starting work' : 'Fee limits and manager' : 'Starting work details'}>
      <Lines rows={[
        fees?.enabled && ['Cover standard actions automatically', fees.autoWhitelistContracts ? 'Yes' : 'No'],
        fees?.enabled && ['Fee manager', fees.operatorRoleIndex == null ? 'No additional operator' : roles[fees.operatorRoleIndex]?.name],
        fees?.enabled && ['Budget per role', Number(fees.budgetCapEth) > 0 ? `${fees.budgetCapEth} ${unit} per ${period}` : 'No budget set'],
        ...limits.map(([key, title, precision]) => fees?.enabled && Number(fees[key]) > 0 &&
          [title, precision ? `${fees[key]} gwei` : fees[key]]),
        ...projects.map((p, i) => [`Project ${i + 1}`, (p.title || 'Untitled') + (Number(p.cap) > 0 ? ` · ${p.cap} ${label} limit` : '')]),
        ...tasks.map((task, i) => [`Task ${i + 1}`, `${task.title || 'Untitled'} · ${startingTaskTerms(task, label, currencies)}`]),
      ]} />
    </Details>}
  </>;
}

export function SetupSummary({ state, address, network, template, goToStep }) {
  const org = state.organization;
  const logo = useIpfsImage(org.logoPreviewUrl || org.logoURL);
  const label = resolveTokenLabel({ useTokenSymbol: org.useTokenSymbol, symbol: org.tokenSymbol });
  let config;
  try {
    config = toCoreDeployConfig(state, address);
  } catch {
    // Review stays editable while the validation summary explains the blocker.
  }
  return <div className={styles.sheet} data-setup-card="">
    <Section title="Details" onEdit={() => goToStep(STEPS.IDENTITY)}
      icon={<div className={styles.logo}>{logo ? <Image src={logo} alt="Organization logo" /> : <PiBuildings aria-hidden />}</div>}>
      {org.description?.length > 180
      ? <Details title="Organization description"><p>{org.description}</p></Details>
      : <p>{org.description}</p>}
      <Lines rows={[
        template && ['Template', template],
        ['Reward name', label],
        ['Auto updates', org.autoUpgrade === false ? 'Off' : 'On'],
      ]} />
      {(org.links?.length > 0 || org.tokenName || org.tokenSymbol) && <Details title="Links and reward names">
        <Lines rows={[
          ...(org.links || []).map(link => [link.name, link.url]),
          org.tokenName && ['Full name', org.tokenName],
          org.tokenSymbol && ['Short name', org.tokenSymbol],
        ]} />
      </Details>}
    </Section>
    <Section title="Roles" icon={<PiUsersThree aria-hidden />} onEdit={() => goToStep(STEPS.TEAM)}>
      <Team state={state} address={address} />
    </Section>
    <Section title="Voting" icon={<PiScales aria-hidden />} onEdit={() => goToStep(STEPS.GOVERNANCE)}>
      <Governance state={state} address={address} classes={config?.hybridVoting.classes || state.voting.classes} label={label} />
    </Section>
    <Section title="Tools" icon={<PiGear aria-hidden />} onEdit={() => goToStep(STEPS.SETTINGS)}>
      <Settings state={state} config={config} network={network} label={label} />
    </Section>
  </div>;
}

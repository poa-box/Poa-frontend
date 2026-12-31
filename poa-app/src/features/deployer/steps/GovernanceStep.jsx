import React, { useRef } from 'react';
import { PiChatCircleText, PiFlagPennant, PiScales, PiWarningCircle } from 'react-icons/pi';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { UI_MODES, useDeployer } from '@/features/deployer/context/DeployerContext';
import { NavigationButtons } from '@/features/deployer/components/common';
import { PhilosophySlider } from '@/features/deployer/components/governance/PhilosophySlider';
import { ClassEditor, CustomRules } from '@/features/deployer/components/voting/ClassEditor';
import { AdvancedVotingExample } from '@/features/deployer/components/voting/AdvancedVotingExample';
import { classConfig, isEqual } from '@/features/deployer/components/voting/votingWeights';
import { sliderToVotingConfig } from '@/features/deployer/utils/philosophyMapper';
import { votingStatus } from '@/features/deployer/validation/stepStatus';
import s from './DecisionSettings.module.css';

function Roles({ poll }) {
  const { state: { roles, permissions }, actions } = useDeployer();
  const creator = poll ? 'ddCreatorRoles' : 'hybridProposalCreatorRoles';
  return (
    <table className={s.roles} aria-label={poll ? 'Poll permissions' : 'Proposal permissions'}>
      <thead>
        <tr>
          <th scope="col">Role</th>
          <th scope="col">Vote</th>
          <th scope="col">{poll ? 'Start poll' : 'Propose'}</th>
        </tr>
      </thead>
      <tbody>
        {roles.map((role, i) => (
          <tr key={role.id}>
            <th scope="row">{role.name}</th>
            <td>
              <label>
                <input type="checkbox" aria-label={`${role.name} · Can vote ${poll ? 'in polls' : 'on proposals'}`}
                  checked={poll ? permissions.ddVotingRoles.includes(i) : !!role.canVote}
                  onChange={e => poll ? actions.togglePermission('ddVotingRoles', i) : actions.updateRole(i, { canVote: e.target.checked })} />
              </label>
            </td>
            <td>
              <label>
                <input type="checkbox" aria-label={`${role.name} · Can create ${poll ? 'polls' : 'proposals'}`}
                  checked={permissions[creator].includes(i)} onChange={() => actions.togglePermission(creator, i)} />
              </label>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Rules({ kind, prefix, errors }) {
  const { state: { voting }, actions } = useDeployer();
  return (
    <div className={s.thresholds}>
      {['Quorum', 'VoterQuorum'].map(suffix => {
        const key = prefix + suffix;
        const voters = suffix === 'VoterQuorum';
        const issue = voters ? 'Enter a whole number from 0 to 4,294,967,295.' : 'Enter a whole percentage from 1 to 100.';
        const hint = voters ? '0 means no minimum.'
          : `${voting[key]}% of ${kind === 'Poll' ? 'votes cast' : 'voting power'}.`;
        const label = voters ? 'Minimum voters' : 'Support (%)';
        return (
          <div key={key}>
            <label className={s.field}>
              <span>{label}</span>
              <input className={s.control} type="number" inputMode="numeric" min={voters ? 0 : 1} max={voters ? 4294967295 : 100}
                aria-label={kind + ' ' + label.toLowerCase()} aria-invalid={!!errors[key]} aria-describedby={key + '-help'}
                value={voting[key] ?? ''} onChange={e => actions.updateVoting({ [key]: e.target.value === '' ? '' : Number(e.target.value) })} />
            </label>
            <p id={key + '-help'} className={errors[key] ? s.warning : undefined}>
              {errors[key] ? issue : hint}
            </p>
          </div>
        );
      })}
    </div>
  );
}

export function GovernanceStep() {
  const { state, actions } = useDeployer();
  const { voting, permissions, organization } = state;
  const { classes, hybridQuorum, hybridVoterQuorum } = voting;
  const tokenLabel = resolveTokenLabel({ useTokenSymbol: organization.useTokenSymbol, symbol: organization.tokenSymbol });
  const custom = classes.some(row => row.locked || row.quadratic || Number(row.minBalance))
    || new Set(classes.map(row => row.strategy)).size !== classes.length;
  const advanced = state.ui.mode === UI_MODES.ADVANCED;
  const { equal, errors, invalidClasses, missingRoles, unreachable, isValid } = votingStatus(state);
  const slider = useRef(null);
  const commit = rows => {
    actions.setPhilosophySlider(rows.filter(isEqual).reduce((sum, row) => sum + row.slicePct, 0));
    actions.updateVoting(classConfig(rows));
  };
  const setSplit = value => commit(sliderToVotingConfig(value).classes);
  return (
    <div className={s.flow}>
      <header className={s.voteHeading}>
        <h1>How will you <em>decide?</em></h1>
      </header>
      <section className={`${s.panel} ${s.weights}`}>
        <h2>Proposal voting power</h2>
        <PhilosophySlider value={equal} sliderRef={slider} isDisabled={advanced || custom}
          onChange={setSplit} tokenLabel={tokenLabel} />
        {unreachable ? (
          <div className={s.unreachable}>
            <PiWarningCircle aria-hidden />
            <p role="alert">Before anyone earns {tokenLabel}, only {equal}% support is possible. Proposals need {hybridQuorum}%.
              {(custom || advanced) && ` Raise equal voice${equal ? ' or lower the support required' : ''}.`}</p>
            {!custom && !advanced &&
              <button type="button" className={s.button} onClick={() => {
                setSplit(hybridQuorum);
                slider.current?.focus();
              }}>Set equal voice to {hybridQuorum}%</button>}
          </div>
        ) : equal < 100 && (
          <p className={s.launch}><PiFlagPennant aria-hidden />
            {equal === hybridQuorum
              ? `At launch, no one has ${tokenLabel}. Everyone voting must agree to reach ${hybridQuorum}%.`
              : `Until voters earn ${tokenLabel}, only the ${equal}% equal portion counts.`}
          </p>
        )}
        {advanced ? <div className={s.line}><ClassEditor classes={classes} commit={commit} tokenLabel={tokenLabel} /></div>
          : custom && <CustomRules classes={classes} tokenLabel={tokenLabel} />}
        {invalidClasses && <p className={s.warning} role="alert">In Advanced, give each class at least 1%. Weights must total 100%.</p>}
        {!invalidClasses && !errors.hybridQuorum && !errors.hybridVoterQuorum &&
          <AdvancedVotingExample templateId={state.ui.selectedTemplate} votingClasses={classes}
            threshold={hybridQuorum} minimum={hybridVoterQuorum} tokenLabel={tokenLabel} />}
      </section>
      <div className={s.rules}>
        <section className={s.panel}>
          <h2 className={s.title}><PiScales aria-hidden /> Proposal rules</h2>
          <p>Proposals can change rules or spend funds. Keep a voting role from before the proposal opens until you vote.</p>
          <Roles />
          {missingRoles && <p className={s.warning} role="alert">Choose at least one role in each column.</p>}
          <Rules kind="Proposal" prefix="hybrid" errors={errors} />
          {!errors.hybridVoterQuorum && <p className={s.requirement}>
            {hybridVoterQuorum > 1
              ? `Launch with a proposer and at least ${hybridVoterQuorum} voters. The proposer can vote too.`
              : 'One founder can both propose and vote.'}
          </p>}
        </section>
        <section className={s.panel}>
          <h2 className={s.title}><PiChatCircleText aria-hidden /> Polls</h2>
          <p>Polls gather opinions. Each voter gets one equal vote.</p>
          <Roles poll />
          {(!permissions.ddVotingRoles.length || !permissions.ddCreatorRoles.length) &&
            <p className={s.warning}>To use polls, choose at least one role in each column.</p>}
          <Rules kind="Poll" prefix="dd" errors={errors} />
        </section>
      </div>
      <p className={s.footnote}>One ballot per person, even with several roles. Ties have no winner.</p>
      <NavigationButtons onBack={actions.prevStep} onNext={actions.nextStep} nextLabel="Continue to tools"
        nextDisabled={!isValid} />
    </div>
  );
}

export default GovernanceStep;

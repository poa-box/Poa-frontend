import React from 'react';
import { PiHandCoins } from 'react-icons/pi';
import { limits, sponsorshipIssue } from '@/features/deployer/validation/sponsorship';
import { getNetworkByChainId, DEFAULT_DEPLOY_CHAIN_ID } from '@/config/networks';
import ToolToggle from '@/features/deployer/steps/ToolToggle';
import tools from '@/features/deployer/steps/Tools.module.css';
import { UI_MODES, useDeployer } from '@/features/deployer/context/DeployerContext';
import s from '@/features/deployer/steps/DecisionSettings.module.css';

export function PaymasterConfigSection() {
  const { state, actions } = useDeployer();
  const { paymaster, roles } = state;
  const currency = getNetworkByChainId(state.selectedChainId || DEFAULT_DEPLOY_CHAIN_ID)?.nativeCurrency.symbol;
  const update = (key, value) => actions.updatePaymaster({ [key]: value });
  const issue = sponsorshipIssue(state);
  const advanced = state.ui.mode === UI_MODES.ADVANCED;
  const { budgetCapEth, budgetEpochValue, budgetEpochUnit, fundingAmountEth, operatorRoleIndex } = paymaster;
  const hasBudget = Number(budgetCapEth) > 0 && Number(budgetEpochValue) > 0;
  const funded = Number(fundingAmountEth) > 0;
  const period = Number(budgetEpochValue) === 1 ? budgetEpochUnit.slice(0, -1) : `${budgetEpochValue} ${budgetEpochUnit}`;
  const customLimits = limits.filter(([key]) => paymaster[key] && Number(paymaster[key]) !== 0);
  const email = state.features.zkEmailInvitesEnabled;
  const amount = (key, title, unit, whole = false) => (
    <label className={s.field} key={key}>
      <span>{title}{unit ? ` (${unit})` : ''}</span>
      <input className={s.control} inputMode={whole ? 'numeric' : 'decimal'} placeholder="0"
        value={paymaster[key]} onChange={e => update(key, e.target.value)} />
    </label>
  );
  return (
    <section>
      <ToolToggle icon={PiHandCoins} heading="Sponsor network fees" hint={!paymaster.enabled
        ? 'Members cover their own network fees.'
        : funded ? 'The shared balance helps cover member fees.'
          : 'Awaiting funding. Members pay their own fees for now.'}
        enabled={paymaster.enabled} onChange={on => actions.togglePaymaster(on)} />
      {email && (!paymaster.enabled || !hasBudget || !paymaster.autoWhitelistContracts) &&
        <p className={s.warning} role="status">For email invites, turn on sponsorship, include standard actions and set a role budget.</p>}
      {paymaster.enabled && <>
        <div className={`${tools.pair} ${tools.options}`}>
          <p>{funded
            ? `You’ll add ${fundingAmountEth} ${currency} at launch, separate from the launch fee.`
            : `The default is 0 ${currency}. ${email ? 'Fund before sending invites.' : 'You can add funds later.'}`}</p>
          {amount('fundingAmountEth', 'Starting deposit', currency)}
        </div>
        <dl className={`${tools.facts} ${s.line}`}>
          <div><dt>Sponsored actions</dt><dd>{paymaster.autoWhitelistContracts ? 'Standard actions like joining, voting and tasks' : 'No standard actions'}</dd></div>
          <div><dt>Fee manager</dt><dd>{operatorRoleIndex == null ? 'No additional operator' : roles[operatorRoleIndex]?.name || 'Choose a role'}</dd></div>
          <div><dt>Budget per role</dt><dd>{hasBudget ? `${budgetCapEth} ${currency} every ${period}` : 'No budget set'}</dd></div>
          {email && hasBudget && <div><dt>Email joining budget</dt><dd>{budgetCapEth} {currency} every {period}</dd></div>}
          {!advanced && customLimits.map(([key, title, precision]) =>
            <div key={key}><dt>{title}</dt><dd>{paymaster[key]}{precision ? ' gwei' : ''}</dd></div>
          )}
        </dl>
        <details>
          <summary>Edit sponsorship and budgets</summary>
          <div className={s.stack}>
            <label className={s.check}>
              <input type="checkbox" checked={paymaster.autoWhitelistContracts}
                onChange={e => update('autoWhitelistContracts', e.target.checked)} />
              Include standard actions like joining, voting and tasks
            </label>
            <label className={s.field}>
              <span>Who else can manage sponsorship, budgets and fee limits?</span>
              <select className={s.control} value={operatorRoleIndex ?? ''}
                onChange={e => update('operatorRoleIndex', e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">No additional operator</option>
                {roles.map((role, index) => <option key={role.id} value={index}>{role.name}</option>)}
              </select>
            </label>
            <p>Each role gets the same cap. Set a period of 1 hour to 365 days, or clear both numbers to skip budgets.</p>
            <div className={s.grid}>
              {amount('budgetCapEth', 'Role spending cap', currency)}
              {amount('budgetEpochValue', 'Reset every')}
              <label className={s.field}>
                <span>Period unit</span>
                <select className={s.control} value={budgetEpochUnit} onChange={e => update('budgetEpochUnit', e.target.value)}>
                  {['hours', 'days', 'weeks'].map(unit => <option key={unit}>{unit}</option>)}
                </select>
              </label>
            </div>
          </div>
        </details>
        {advanced && <div className={`${s.stack} ${s.line}`}>
          <strong>Advanced fee limits</strong>
          <p>Cap the price and work per action. Leave blank for no extra limit.</p>
          <div className={s.grid}>
            {limits.map(([key, title, precision]) => amount(key, title, precision ? 'gwei' : '', !precision))}
          </div>
        </div>}
        {!advanced && (customLimits.length > 0 || limits.some(([, title]) => issue.toLowerCase().includes(title.toLowerCase()))) &&
          <p>Use Advanced to edit fee limits.</p>}
        {issue && <p role="alert" className={s.warning}>{issue}</p>}
      </>}
    </section>
  );
}

export default PaymasterConfigSection;

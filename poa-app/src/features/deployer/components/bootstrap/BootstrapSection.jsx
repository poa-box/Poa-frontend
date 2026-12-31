import React from 'react';
import { PiListChecks, PiPlus } from 'react-icons/pi';
import { useDeployer } from '@/features/deployer/context/DeployerContext';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { AddressListInput } from '@/features/deployer/components/common/AddressListInput';
import {
  findCurrency, hasStartingBounty, projectCurrencies, startingCurrencies, startingTaskTerms, validateStartingWork,
} from '@/features/deployer/utils/startingWork';
import s from '@/features/deployer/steps/DecisionSettings.module.css';
import tools from '@/features/deployer/steps/Tools.module.css';

function Field({ title, value, onChange, amount, multiline, placeholder }) {
  const Control = multiline ? 'textarea' : 'input';
  return (
    <label className={s.field}>
      <span>{title}</span>
      <Control className={s.control} value={value ?? ''} placeholder={placeholder}
        inputMode={amount ? 'decimal' : undefined} onChange={e => onChange(e.target.value)} />
    </label>
  );
}

function TitleFields({ item, update, kind }) {
  return <>
    <Field title={kind + ' title'} value={item.title} onChange={title => update({ title })} />
    <Field title="Description (optional)" multiline value={item.description} onChange={description => update({ description })} />
  </>;
}

function CurrencyField({ options, value, onChange, optional = false }) {
  const current = findCurrency(options, value);
  const unavailable = value && !/^0x0{40}$/.test(value) && !current;
  return (
    <label className={s.field}>
      <span>Bounty currency{optional && ' (optional)'}</span>
      <select className={s.control} value={unavailable ? 'unavailable' : current?.address || ''}
        aria-invalid={Boolean(unavailable)} onChange={event => onChange(event.target.value)}>
        {unavailable && <option value="unavailable" disabled>Choose a new currency</option>}
        <option value="">{optional ? 'No bounty' : 'Choose currency'}</option>
        {options.map(currency => <option key={currency.address} value={currency.address}>{currency.symbol}</option>)}
      </select>
    </label>
  );
}

function Project({ project, index, roles, actions, tokenLabel, taskCount, currencies }) {
  const update = patch => actions.updateBootstrapProject(index, patch);
  const bounties = project.bounties || [];
  const setBounty = (i, patch) => update({ bounties: bounties.map((row, n) => n === i ? { ...row, ...patch } : row) });
  return (
    <div className={`${s.stack} ${s.line}`}>
      <div className={s.row}>
        <strong>Project {index + 1}</strong>
        <button className={s.button} type="button" onClick={() => {
          if (!taskCount || window.confirm('Remove this project and all its starting tasks?')) actions.removeBootstrapProject(index);
        }}>Remove project</button>
      </div>
      <TitleFields kind="Project" item={project} update={update} />
      <Field amount title={`${tokenLabel} cap (optional)`} placeholder="0 for no cap" value={project.cap} onChange={cap => update({ cap })} />
      {['create', 'claim', 'review', 'assign'].map(action => {
        const key = action + 'Hats';
        const selected = new Set((project[key] || []).map(Number));
        return (
          <fieldset key={action}>
            <legend><strong>Can {action} tasks</strong></legend>
            <div className={s.actions}>
              {roles.map((role, i) => (
                <label key={role.id} className={s.check}>
                  <input type="checkbox" checked={selected.has(i)} onChange={e => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(i);
                    else next.delete(i);
                    update({ [key]: [...next].sort((a, b) => a - b) });
                  }} />
                  {role.name}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
      <fieldset>
        <legend><strong>Project managers (optional)</strong></legend>
        <AddressListInput value={project.managers} onChange={managers => update({ managers })}
          placeholder="Manager address (0x…)" addLabel="Add manager" />
      </fieldset>
      {bounties.length > 0 && <p>
        Blank or zero caps disable a currency. Fund bounties after launch so members can claim tasks.
      </p>}
      {bounties.map((row, i) => (
        <div className={s.stack} key={i}>
          <div className={s.grid}>
            <CurrencyField options={currencies} value={row.token}
              onChange={token => setBounty(i, { token, cap: '' })} />
            <Field title="Bounty cap" amount value={row.cap} onChange={cap => setBounty(i, { cap })} />
          </div>
          <div><button className={s.button} type="button" onClick={() => update({ bounties: bounties.filter((_, n) => n !== i) })}>Remove bounty</button></div>
        </div>
      ))}
      <div>
        <button className={s.button} type="button" disabled={bounties.length >= currencies.length}
          onClick={() => update({ bounties: [...bounties, { token: '', cap: '' }] })}>
          <PiPlus /> Add bounty currency
        </button>
      </div>
    </div>
  );
}

function Task({ task, index, projects, actions, tokenLabel, currencies }) {
  const update = patch => actions.updateBootstrapTask(index, patch);
  const options = projectCurrencies(projects[task.projectIndex], currencies);
  const hasBounty = hasStartingBounty(task);
  return (
    <div className={`${s.stack} ${s.line}`}>
      <div className={s.row}>
        <strong>Task {index + 1}</strong>
        <button className={s.button} type="button" onClick={() => actions.removeBootstrapTask(index)}>Remove task</button>
      </div>
      <label className={s.field}>
        <span>Project</span>
        <select className={s.control} value={task.projectIndex ?? 0} onChange={e => update({ projectIndex: Number(e.target.value) })}>
          {projects.map((project, i) => <option key={project.id ?? i} value={i}>{project.title.trim() || `Project ${i + 1}`}</option>)}
        </select>
      </label>
      <TitleFields kind="Task" item={task} update={update} />
      <Field amount title={`Reward (${tokenLabel})`} value={task.payout} onChange={payout => update({ payout })} />
      {!options.length && !hasBounty ? <p>Set a project currency cap to add a bounty.</p> :
        <div className={s.grid}>
          <CurrencyField optional options={options} value={task.bountyToken}
            onChange={bountyToken => update({ bountyToken, bountyPayout: '' })} />
          {hasBounty && <Field title="Bounty amount" amount value={task.bountyPayout}
            onChange={bountyPayout => update({ bountyPayout })} />}
        </div>}
      <label className={s.check}>
        <input type="checkbox" checked={!!task.requiresApplication} onChange={e => update({ requiresApplication: e.target.checked })} />
        Require an application to claim this task
      </label>
    </div>
  );
}

export function BootstrapSection() {
  const { state, actions } = useDeployer();
  const tokenLabel = resolveTokenLabel({ useTokenSymbol: state.organization.useTokenSymbol, symbol: state.organization.tokenSymbol });
  const { projects = [], tasks = [] } = state.bootstrap || {};
  const currencies = startingCurrencies(state.selectedChainId);
  const [issue] = validateStartingWork(state);
  const hasWork = projects.length > 0 || tasks.length > 0;
  const [editing, setEditing] = React.useState(false);
  return (
    <section>
      <div className={tools.project}>
        <div className={tools.caption}><PiListChecks aria-hidden />
          <div>
            <h2>Starting projects and tasks</h2>
            {!hasWork && <small>No starting work. Add a project now or later.</small>}
          </div>
        </div>
        {!hasWork && <button type="button" className={s.button} onClick={() => {
          setEditing(true);
          actions.addBootstrapProject();
        }}><PiPlus aria-hidden /> Add project</button>}
      </div>
      {issue && <p className={s.warning} role="status">{issue}</p>}
      {hasWork && <>
        <ul className={tools.work}>
          {projects.map((project, index) => <li key={project.id ?? index}>
            <strong>{project.title.trim() || `Project ${index + 1}`}</strong>
            {Number(project.cap) > 0 ? ` · ${project.cap} ${tokenLabel} cap` : ` · No ${tokenLabel} cap`}
            {tasks.map((task, i) => {
              if (Number(task.projectIndex) !== index) return null;
              return <p key={task.id ?? i}>
                {task.title.trim() || `Task ${i + 1}`} · {startingTaskTerms(task, tokenLabel, currencies)}
              </p>;
            })}
          </li>)}
        </ul>
        <details open={editing} onToggle={e => setEditing(e.currentTarget.open)}>
          <summary>Edit projects and tasks</summary>
          {projects.map((project, index) => <Project key={project.id ?? index} project={project} index={index} roles={state.roles} currencies={currencies}
            actions={actions} tokenLabel={tokenLabel} taskCount={tasks.filter(task => task.projectIndex === index).length} />)}
          {tasks.map((task, index) => <Task key={task.id ?? index} task={task} index={index} projects={projects} actions={actions}
            tokenLabel={tokenLabel} currencies={currencies} />)}
          <div className={`${s.actions} ${s.line}`}>
            <button type="button" className={s.button} onClick={() => actions.addBootstrapProject()}><PiPlus /> Add project</button>
            {projects.length > 0 && <button type="button" className={s.button} onClick={() => actions.addBootstrapTask(0)}><PiPlus /> Add task</button>}
          </div>
        </details>
      </>}
    </section>
  );
}

export default BootstrapSection;

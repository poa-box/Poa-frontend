import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AddTaskModal from '@/components/TaskManager/AddTaskModal';

// Persist hook cells across server renders to exercise the real form handlers
// and mode effects without a browser, wallet, or transaction transport.
const harness = vi.hoisted(() => ({ cells: [], cursor: 0, effects: [], controls: [] }));
vi.mock('react', async importOriginal => {
  const actual = await importOriginal();
  const useState = initial => {
    const index = harness.cursor++;
    if (!(index in harness.cells)) harness.cells[index] = typeof initial === 'function' ? initial() : initial;
    return [harness.cells[index], value => { harness.cells[index] = typeof value === 'function' ? value(harness.cells[index]) : value; }];
  };
  const useRef = value => {
    const index = harness.cursor++;
    return harness.cells[index] ||= { current: value };
  };
  const useEffect = (effect, deps) => {
    const index = harness.cursor++;
    const previous = harness.cells[index];
    if (!previous || deps.some((value, i) => value !== previous[i])) harness.effects.push(effect);
    harness.cells[index] = deps;
  };
  return { ...actual, useState, useRef, useEffect, default: { ...actual, useState, useRef, useEffect } };
});
vi.mock('@chakra-ui/react', async () => {
  const { createElement } = await import('react');
  return new Proxy({ useToast: () => () => {} }, { get(target, key) {
    if (key === 'then') return undefined;
    return target[key] ||= props => {
      harness.controls.push({ kind: key, ...props });
      return createElement(props.as || 'div', null, props.children);
    };
  } });
});
vi.mock('@chakra-ui/icons', () => ({ InfoIcon: () => null, CloseIcon: () => null, ExternalLinkIcon: () => null }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ tokenLabel: 'MiXeD', orgChainId: 100 }) }));
vi.mock('@/components/common', () => ({ UserSearchInput: props => { harness.controls.push({ kind: 'UserSearch', ...props }); return null; } }));
vi.mock('@/components/common/UserIdentity', () => ({ default: () => null }));
vi.mock('@/hooks/useTaskDrafts', () => ({ useKeepFieldsPref: () => [false, vi.fn()] }));
vi.mock('@/components/TaskManager/DeadlineFields', () => ({ default: props => { harness.controls.push({ kind: 'Deadlines', ...props }); return null; } }));
vi.mock('@/components/TaskManager/EstTimePicker', () => ({ default: () => null }));
vi.mock('@/components/TaskManager/DraftRow', () => ({ default: () => null }));

beforeEach(() => { harness.cells = []; harness.effects = []; });
describe('task draft preservation', () => {
  it('retains entered details, timing and assignee through draft and immediate modes; drafts never assign', () => {
    const onAddTask = vi.fn(), onSaveDraft = vi.fn();
    const render = mode => {
      harness.cursor = 0; harness.controls = [];
      const html = renderToStaticMarkup(<AddTaskModal isOpen mode={mode} canAssign onAddTask={onAddTask} onSaveDraft={onSaveDraft} />);
      harness.effects.splice(0).forEach(effect => effect());
      return html;
    };
    render('quick');
    harness.controls.find(control => control.kind === 'Input' && control.placeholder === 'Enter task name...').onChange({ target: { value: 'Careful work' } });
    harness.controls.find(control => control.kind === 'Textarea').onChange({ target: { value: 'Keep these instructions' } });
    harness.controls.find(control => control.kind === 'UserSearch').onSelect({ address: '0x123', username: 'Member' });
    const timing = harness.controls.find(control => control.kind === 'Deadlines');
    timing.setHasDeadlines(true); timing.setCompletionWindowSec(3600);
    expect(render('draft')).toContain('Assignment, extra rewards');
    render('quick');
    expect(harness.controls.find(control => control.kind === 'Input' && control.value === 'Careful work')).toBeTruthy();
    harness.controls.find(control => control.kind === 'Button' && control.children === 'Create Task').onClick();
    expect(onAddTask.mock.calls[0][0]).toMatchObject({ name: 'Careful work', description: 'Keep these instructions', assignTo: '0x123', completionWindow: 3600 });
    render('quick');
    harness.controls.find(control => control.kind === 'Input' && control.placeholder === 'Enter task name...').onChange({ target: { value: 'Batch work' } });
    render('draft');
    harness.controls.findLast(control => control.kind === 'Button' && control.children === 'Save as draft').onClick();
    expect(onSaveDraft.mock.calls[0][0]).toMatchObject({ name: 'Batch work', assignTo: null });
  });
});

it('surfaces an invalid extra reward outside the collapsed advanced disclosure without discarding its draft', () => {
  const render = () => {
    harness.cursor = 0; harness.controls = [];
    const html = renderToStaticMarkup(<AddTaskModal isOpen onAddTask={vi.fn()} />);
    harness.effects.splice(0).forEach(effect => effect());
    return html;
  };
  render();
  harness.controls.find(control => control.kind === 'Input' && control.placeholder === 'Enter task name...').onChange({ target: { value: 'Keep this task' } });
  harness.controls.find(control => control.kind === 'Switch').onChange({ target: { checked: true } });
  const html = render();
  expect(html).toContain('Choose an extra reward currency and enter an amount greater than zero.');
  expect(html.indexOf('Review extra reward')).toBeLessThan(html.indexOf('<details'));
  expect(harness.controls.find(control => control.kind === 'Button' && control.children === 'Create Task').isDisabled).toBe(true);
  expect(harness.controls.find(control => control.kind === 'Input' && control.value === 'Keep this task')).toBeDefined();
});

it('keeps a scoped form and its draft editable while a permission refresh blocks submission', () => {
  const onAddTask = vi.fn();
  const onSaveDraft = vi.fn();
  const onSubmitDrafts = vi.fn();
  const render = ({ mode = 'quick', blocked = false } = {}) => {
    harness.cursor = 0;
    harness.controls = [];
    const html = renderToStaticMarkup(
      <AddTaskModal isOpen mode={mode} onAddTask={onAddTask} onSaveDraft={onSaveDraft}
        onSubmitDrafts={onSubmitDrafts} drafts={[{ draftId: 'draft-1', difficulty: 'easy', estHours: 1 }]}
        submissionBlockedMessage={blocked ? 'Checking permissions…' : undefined} />,
    );
    harness.effects.splice(0).forEach(effect => effect());
    return html;
  };
  const button = label => harness.controls.findLast(control => control.kind === 'Button' && control.children === label);
  render();
  harness.controls.find(control => control.kind === 'Input' && control.placeholder === 'Enter task name...')
    .onChange({ target: { value: 'Scoped work' } });

  expect(render({ blocked: true })).toContain('Checking permissions…');
  expect(button('Create Task').isDisabled).toBe(true);
  button('Create Task').onClick();
  expect(onAddTask).not.toHaveBeenCalled();

  render({ mode: 'draft', blocked: true });
  const submitDrafts = harness.controls.find(control => control.kind === 'Button'
    && Array.isArray(control.children) && control.children[0] === 'Submit ');
  expect(submitDrafts.isDisabled).toBe(true);
  submitDrafts.onClick();
  expect(onSubmitDrafts).not.toHaveBeenCalled();
  expect(button('Save as draft').isDisabled).toBe(false);

  render();
  expect(button('Create Task').isDisabled).toBe(false);
  button('Create Task').onClick();
  expect(onAddTask.mock.calls[0][0]).toMatchObject({ name: 'Scoped work' });
});

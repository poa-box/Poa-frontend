import React, { act, createRef } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ExampleFolder from '@/components/marketing/landing/ExampleFolder';
import { createParityHost } from '@/test/parityHost';
import { resolveTokenLabel } from '@/util/tokenLabel';

vi.mock('next/link', () => ({ default: ({ href, children }) => <a href={href}>{children}</a> }));
vi.mock('next/image', () => ({ default: () => null }));

let host, folder, onCompare;
const render = props => host.render(<ExampleFolder ref={folder} onCompare={onCompare} {...props} />);
const byRole = role => host.nodes().filter(node => host.props(node)?.role === role);
const active = () => byRole('tabpanel').find(panel => !host.props(panel).hidden);
const click = label => host.click(host.button(label));

beforeEach(async () => {
  host = createParityHost();
  folder = createRef();
  onCompare = vi.fn();
  await render();
  host.container.firstChild.scrollIntoView = vi.fn();
  for (const el of [...byRole('tab'), ...byRole('tabpanel')]) el.focus = vi.fn();
});

afterEach(async () => {
  await host.unmount();
  vi.unstubAllGlobals();
});

it('supports arrow wrapping, Home and End with a single selected tab and focus target', () => {
  const tabs = byRole('tab');
  const keydown = host.props(byRole('tablist')[0]).onKeyDown;
  for (const [key, index] of [['ArrowLeft', 2], ['Home', 0], ['End', 2], ['ArrowRight', 0], ['ArrowRight', 1]]) {
    act(() => host.props(byRole('tablist')[0]).onKeyDown({ key, preventDefault() {} }));
    expect(tabs.filter(tab => host.props(tab)['aria-selected'])).toEqual([tabs[index]]);
    expect(tabs.filter(tab => host.props(tab).tabIndex === 0)).toEqual([tabs[index]]);
    expect(active().attributes.id).toBe(tabs[index].attributes['aria-controls']);
    expect(tabs[index].focus).toHaveBeenCalled();
  }
  const preventDefault = vi.fn();
  act(() => keydown({ key: 'Tab', preventDefault }));
  expect(preventDefault).not.toHaveBeenCalled();
});

it('preserves the poll and the current proposal step across the simulated outage', async () => {
  await click('Campus sports');
  expect(active().textContent).toContain('You tied music and sports');
  expect(active().textContent).toContain('Campus sportsYour vote4 votes');
  await click('Try a spending vote →');
  await click('Review & vote →');
  await render({ offline: true });
  act(() => folder.current.openRadio());
  expect(byRole('tab')[0].focus).toHaveBeenCalled();
  expect(active().textContent).toContain('Station copy · Demo');
  expect(active().textContent).toContain('Campus sportsYour vote4 votes');
  await click('Try again ↺');
  await click('Interviews');
  expect(active().textContent).toContain('InterviewsYour vote3 votes');
  await click('Bakery');
  expect(active().textContent).toContain('Votes so far');
});

it('distinguishes an approved expense from a tie, and leaves comparison to the parent', async () => {
  await click('Bakery');
  await click('Review & vote →');
  await click('Vote yes');
  expect(active().textContent).toContain('After purchase$1,500');
  await click('Reset ↺');
  await click('Review & vote →');
  await click('Vote no');
  expect(active().textContent).toContain('Budget unchanged$6,000');
  expect(onCompare).not.toHaveBeenCalled();
  await click('Compare rules ↑');
  expect(onCompare).toHaveBeenCalledOnce();
});

it.each([
  [undefined, 'Shares'],
  [{ useTokenSymbol: false, symbol: 'tRL' }, 'Shares'],
  [{ useTokenSymbol: true, symbol: 'tRL' }, 'tRL'],
  [{ useTokenSymbol: true, symbol: ' ' }, 'Shares'],
])('uses the configured unit through task submission, review and approval (%j)', async (settings, label) => {
  await render(settings && { tokenLabel: resolveTokenLabel(settings) });
  await click('Open source');
  expect(active().textContent).toContain(`Reward10 ${label}`);
  await click('Submit a fix →');
  expect(active().textContent).toContain(`Reward10 ${label}`);
  await click('See review →');
  expect(active().textContent).toContain(`You earned10 ${label}`);
  expect(active().textContent).toContain(`What are ${label}?`);
});

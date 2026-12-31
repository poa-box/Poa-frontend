import React, { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { mountedNodes } from '@/test/mountedHost';
import { resolveTokenLabel } from '@/util/tokenLabel';
import Bakery from '@/components/marketing/landing/Bakery';
import OvenVote from '@/components/marketing/landing/OvenVote';

vi.mock('next/link', () => ({ default: ({ href, children }) => <a href={href}>{children}</a> }));
vi.mock('next/image', () => ({ default: () => null }));

let host;
beforeEach(() => { host = createParityHost(); });
afterEach(async () => {
  await host.unmount();
  vi.unstubAllGlobals();
});

function BakeryExample({ tokenLabel }) {
  const [rule, setRule] = useState(0);
  return <>
    <Bakery tokenLabel={tokenLabel} onVote={() => setRule(1)} />
    <OvenVote rule={rule} tokenLabel={tokenLabel} onRule={setRule} />
  </>;
}

it.each([
  [undefined, 'Shares'],
  [{ useTokenSymbol: false, symbol: 'LoAf' }, 'Shares'],
  [{ useTokenSymbol: true, symbol: 'LoAf' }, 'LoAf'],
  [{ useTokenSymbol: true, symbol: '' }, 'Shares'],
  [{ useTokenSymbol: true }, 'Shares'],
])('keeps the approved reward separate from the voting weight (%j)', async (settings, label) => {
  await host.render(<BakeryExample tokenLabel={settings && resolveTokenLabel(settings)} />);
  const receipt = host.nodes().find(node => host.props(node)?.['aria-label'] === 'Example bakery task');
  receipt.scrollIntoView = vi.fn();
  const action = host.nodes().find(node => node.tagName === 'BUTTON' && node.textContent.includes('See what Jo earned'));
  action.focus = vi.fn();
  expect(receipt.textContent).toContain(`Jo’s balance25 ${label}`);
  await host.click(action);
  expect(receipt.textContent).toContain(`After approval+10 ${label}`);
  expect(receipt.textContent).toContain(`Jo’s new total35 of 100 ${label}`);
  await host.click(action);
  const checkVote = (name, weights, yes) => {
    expect(host.props(host.button(name))['aria-pressed']).toBe(true);
    const ballots = host.nodes().filter(node => node.tagName === 'LI');
    expect(ballots).toHaveLength(4);
    ballots.forEach((vote, index) => expect(vote.textContent).toContain(`${weights[index]}% of the vote`));
    expect(host.container.textContent).toContain(`${yes}% yes${100 - yes}% no`);
    expect(host.container.textContent).toContain(yes > 50 ? 'Approved ·' : 'Tie ·');
    const slip = host.nodes().find(node => node.tagName === 'DIALOG');
    expect(slip.textContent).toContain(yes > 50 ? `Approved${yes}% yes` : 'Tie50% yes');
    expect(slip.textContent).toContain(label);
  };
  checkVote('50 / 50', [30, 25, 17.5, 27.5], 55);
  await host.click(host.button(`By ${label}`));
  checkVote(`By ${label}`, [35, 25, 10, 30], 60);
  await host.click(host.button('Equal votes'));
  checkVote('Equal votes', [25, 25, 25, 25], 50);
  await host.click(host.button('Reset'));
  expect(action.focus).toHaveBeenCalledOnce();
  expect(receipt.textContent).toContain(`Jo’s balance25 ${label}`);
});

it('recalculates the receipt and the four ballots together when a visitor compares rules inside the dialog', async () => {
  await host.render(<BakeryExample />);
  const dialog = host.nodes().find(node => node.tagName === 'DIALOG');
  const inside = label => mountedNodes(dialog).find(node => node.tagName === 'BUTTON' && node.textContent === label);
  const values = tag => mountedNodes(dialog).filter(node => node.tagName === tag).map(node => node.textContent);
  const assertSelected = label => {
    expect(host.props(host.button(label))['aria-pressed']).toBe(true);
    expect(host.props(inside(label))['aria-pressed']).toBe(true);
  };
  assertSelected('Equal votes');
  expect(values('SPAN')).toContain('1 of 4 bakers');
  expect(dialog.textContent).toContain('Why a tie?');
  expect(dialog.textContent).toContain('Ari 25% + Kit 25% = 50% no');
  expect(dialog.textContent).toContain('The $4,500 stays in the budget.');
  expect(values('DD')).toEqual(['25%', '+ 25%', '50% yes']);
  await host.click(inside('50 / 50'));
  assertSelected('50 / 50');
  expect(dialog.textContent).toContain('Why 55% yes?');
  expect(dialog.textContent).toContain('35 of 100 Shares (35%)');
  expect(dialog.textContent).toContain('Ari 17.5% + Kit 27.5% = 45% no');
  expect(values('DT')).toEqual(['Jo(25% + 35%) ÷ 2', 'Sam(25% + 25%) ÷ 2', 'Approved']);
  expect(values('DD')).toEqual(['30%', '+ 25%', '55% yes']);
  expect(host.container.textContent).toContain('55% yes45% no');
  await host.click(inside('By Shares'));
  assertSelected('By Shares');
  expect(dialog.textContent).toContain('Why 60% yes?');
  expect(dialog.textContent).toContain('Ari 10% + Kit 30% = 40% no');
  expect(dialog.textContent).toContain('The bakers can buy the oven.');
  expect(values('SPAN')).toEqual(['35 of 100 Shares', '25 of 100 Shares']);
  expect(values('DD')).toEqual(['35%', '+ 25%', '60% yes']);
  expect(host.container.textContent).toContain('60% yes40% no');
  expect(dialog.textContent).toContain('at least three voters and more than 50% support');
  expect(dialog.textContent).not.toContain('55% yes');
});

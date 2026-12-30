import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { TurnoutMeter } from '@/components/voting/meters/TurnoutMeter';
import { VoterRoster } from '@/components/voting/VoterRoster';
import { computeVoterRoster, turnoutInputs } from '@/components/voting/votingDisplay';

const poll = { isOngoing: true, tallyComplete: true, isHatRestricted: false, votes: [{ voter: '0xAA' }], quorum: 3 };
const people = [{ address: '0xaa', name: 'Kim' }, { address: '0xbb', name: 'Em' }];
const render = (proposal, awaitingCount = false) => renderToStaticMarkup(
  <>
    <TurnoutMeter {...turnoutInputs(proposal, 20)} variant="full" awaitingCount={awaitingCount} />
    <VoterRoster roster={computeVoterRoster(proposal, people)} live={proposal.isOngoing && !awaitingCount} />
  </>
);

it('shows progress toward quorum and a qualified live directory without asserting eligibility', () => {
  const html = render(poll);
  expect(html).toContain('Kim voted');
  expect(html).toContain('About 20 current members');
  expect(html).toContain('No vote shown (1)');
  expect(html).toContain('Em');
  expect(html).toContain('aria-label="Progress toward quorum"');
  expect(html).toContain('aria-valuemax="3"');
  expect(html).not.toMatch(/of 20|Waiting on/);
});

it.each([
  { isHatRestricted: true, restrictedHatIds: ['5'] },
  { isHatRestricted: true, restrictedHatIds: [] },
  { isHatRestricted: undefined },
  { isOngoing: false },
  { isExpired: true },
])('shows only voters when the current member list is inappropriate (%j)', updates => {
  const html = render({ ...poll, ...updates });
  expect(html).toContain('Kim voted');
  expect(html).not.toMatch(/No vote shown|Em|20 current members/);
  if (updates.isOngoing === false) expect(html).not.toContain('progressbar');
});

it('drops current membership context at the deadline before the feed updates', () => {
  const html = render(poll, true);
  expect(html).toContain('quorum 3');
  expect(html).not.toMatch(/needs|No vote shown|20 current members/);
});

it('preserves known names without listing possible nonvoters from a partial feed', () => {
  const html = render({ ...poll, tallyComplete: false });
  expect(html).toContain('Kim voted');
  expect(html).not.toMatch(/No vote shown|Em/);
});

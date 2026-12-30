import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChakraProvider } from '@chakra-ui/react';
import { expect, it } from 'vitest';
import ProposalCard from '@/components/voting/ProposalCard';

it('keeps opening a proposal and counting votes as separate keyboard actions', () => {
  const proposal = {
    title: 'Fund a workshop',
    type: 'Hybrid',
    actionSummaries: ['Fund a workshop'],
    isOngoing: true,
    isExpired: true,
    options: [],
  };
  const html = renderToStaticMarkup(
    <ChakraProvider>
      <ProposalCard proposal={proposal} onOpen={() => {}} onFinalize={() => {}} />
    </ChakraProvider>
  );
  expect(html).not.toMatch(/<article[^>]*role="button"/);
  expect(html).toMatch(/<button[^>]*aria-label="Open Fund a workshop — voting ended, awaiting count"[^>]*>Fund a workshop<\/button>.*<button[^>]*>Count the votes<\/button>/s);
  expect(html.match(/>Fund a workshop</g)).toHaveLength(1);
});

const proposalRow = updates => renderToStaticMarkup(
  <ChakraProvider>
    <ProposalCard proposal={{
      title: 'Build a garden', type: 'Hybrid', isOngoing: true, endTimestamp: Date.now() / 1000 + 36 * 3600,
      options: [{ name: 'Yes', percentage: 75, votes: 3 }, { name: 'No', percentage: 25, votes: 1 }],
      totalVotes: 4, ...updates,
    }} />
  </ChakraProvider>
);

it('keeps turnout visible but never shows percentages before the viewer votes or the deadline passes', () => {
  const live = proposalRow({});
  expect(live).toContain('4 voted');
  expect(live).toContain('Yes · No');
  expect(live).not.toContain('>75%<');
  expect(proposalRow({ userHasVoted: true })).toContain('>75%<');
  expect(proposalRow({ isExpired: true })).toContain('>75%<');
});

it('uses only a recorded outcome to declare a winner and keeps the breakdown accessible', () => {
  const closed = { isOngoing: false, winningOption: 0 };
  const unknown = proposalRow(closed);
  expect(unknown).not.toMatch(/Yes won|Decision Applied/);
  expect(unknown).toContain('Result not verified');
  const applied = proposalRow({ ...closed, wasExecuted: true });
  expect(applied).toContain('Decision Applied');
  expect(applied).toContain('Yes won');
  expect(applied).toContain('Vote breakdown');
});

it('states the quorum after voting ends without asking for more votes', () => {
  const open = proposalRow({ quorum: 5 });
  expect(open).toContain('needs');
  const ended = proposalRow({ quorum: 5, isExpired: true });
  expect(ended).toContain('quorum 5');
  expect(ended).not.toContain('needs');
});

it('keeps choices but avoids meaningless zero bars while awaiting a count', () => {
  const ended = {
    isExpired: true, totalVotes: 0,
    options: [{ name: 'Yes', percentage: 0, votes: 0 }, { name: 'No', percentage: 0, votes: 0 }],
  };
  const html = proposalRow({ ...ended, tallyKnown: true });
  expect(html).toContain('View choices');
  expect(html).toContain('Yes · No');
  expect(html).not.toContain('>0%<');
  expect(proposalRow({ ...ended, tallyKnown: false })).toContain('Provisional results');
  expect(proposalRow({ isExpired: true, totalVotes: 1 })).not.toContain('Early result');
});

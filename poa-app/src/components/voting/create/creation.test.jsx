import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChakraProvider } from '@chakra-ui/react';
import { describe, expect, it } from 'vitest';
import IntentGallery, { INTENT_OPTIONS } from '@/components/voting/create/IntentGallery';
import BallotReview from '@/components/voting/create/BallotReview';
import { TRANSFER_DESTINATION } from '@/lib/voting/treasuryBatches';

function render(component) {
  return renderToStaticMarkup(<ChakraProvider>{component}</ChakraProvider>)
    .replace(/<style[^>]*>.*?<\/style>/gs, '');
}

describe('creating a vote', () => {
  it.each([true, false])('groups choices by the authority needed to submit them (poll access %s)', canPoll => {
    const html = render(<IntentGallery accessV2 canCreatePoll={canPoll} canCreateProposal={!canPoll} />);
    const sections = html.match(/<section.*?<\/section>/gs);
    expect(sections).toHaveLength(2);
    for (const [index, section] of sections.entries()) {
      const binding = index === 1;
      const locked = binding ? canPoll : !canPoll;
      const options = INTENT_OPTIONS.filter(option => option.binding === binding);
      expect(section).toContain(binding ? 'Binding proposals' : 'Poll');
      expect(section.match(/<button /g)).toHaveLength(options.length);
      expect(section.match(/aria-disabled="true"/g) || []).toHaveLength(locked ? options.length : 0);
      expect(section.includes('Ask an admin for access.')).toBe(locked);
    }
  });

  it('keeps choices disabled without reporting a denial while permissions are being checked', () => {
    const html = render(<IntentGallery accessV2 canCreatePoll={false} canCreateProposal={false} creatorStatus="Checking permissions…" />);
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(INTENT_OPTIONS.length);
    expect(html).toContain('Checking permissions…');
    expect(html).not.toContain('Ask an admin for access.');
  });

  it('previews only the options and rules relevant to a poll', () => {
    const html = render(<BallotReview
      proposal={{ type: 'normal', name: 'Meeting time', options: ['Tuesday', '', 'Thursday'], time: 72 }}
      whoCanVoteLabel="Coordinators"
    />);
    expect(html).toContain('Each eligible member has one vote');
    expect(html).toContain('Coordinators');
    expect(html).toContain('Tuesday');
    expect(html).toContain('Thursday');
    expect(html).not.toContain('Binding proposal');
  });

  it('shows the full payment recipient and the selected asset on the binding ballot', () => {
    const recipient = '0x1111111111111111111111111111111111111111';
    const html = render(<BallotReview
      proposal={{
        type: 'transferFunds', name: 'Pay the designer', time: 24, transferDestination: TRANSFER_DESTINATION.ADDRESS,
        transferSourceLabel: 'the treasury', transferAddress: recipient, transferAmount: '12.50',
      }}
      symbol="xDAI"
      whoCanVoteLabel="Finance"
    />);
    expect(html).toContain(recipient);
    expect(html).toContain('12.50 xDAI');
    expect(html).toContain('Paid from the treasury');
    expect(html).toContain('Binding proposal');
    expect(html).not.toContain('one vote');
  });
});

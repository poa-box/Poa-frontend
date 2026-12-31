import React, { useState } from 'react';
import { Button, Modal, ModalOverlay, ModalContent, ModalBody, ModalCloseButton, ModalHeader, ModalFooter } from '@chakra-ui/react';
import { TemplateDetailPanel } from '@/features/deployer/steps/TemplateStep';
import Image from 'next/image';
import Link from 'next/link';
import { MarketingRoot } from '@/components/marketing/primitives';
import MarketingNav from '@/components/marketing/chrome/MarketingNav';
import MarketingFooter from '@/components/marketing/chrome/MarketingFooter';
import { RICH_TEMPLATE_LIST, getRichTemplateById } from '@/features/deployer/templates';
import styles from './TemplatePicker.module.css';

export const examples = {
  'worker-coop': {
    label: 'Worker cooperative',
    title: 'Run the bakery together',
    story: 'The early shift wants a second oven. Everyone at the bakery gets an equal say.',
    color: '#ffe09c',
  },
  'open-source': {
    label: 'Open-source project',
    title: 'Plan the next release',
    story: 'Ship today or finish offline maps first? Contributors and maintainers weigh in.',
    color: '#ceefc6',
  },
  'creative-collective': {
    label: 'Creative collective',
    title: 'Share a print studio',
    story: 'More ink or a bigger gallery? Artists and curators decide how to spend their summer budget.',
    color: '#ffbad6',
  },
  'community-dao': {
    label: 'Community organization',
    title: 'Grow a neighborhood garden',
    story: 'Neighbors choose where to plant fruit trees. Delegates organize planting day.',
    color: 'var(--sun)',
  },
  'student-org': {
    label: 'Student organization',
    title: 'Pass the mic to new hosts',
    story: 'Graduation’s coming. The students running campus radio choose their next station lead together.',
    color: 'var(--sky)',
  },
  custom: {
    label: 'Custom',
    title: 'Open a repair café',
    story: 'Volunteer mechanics set their own rules for welcoming new fixers and buying tools.',
    color: '#ffa583',
  },
};

function StartingRules({ template }) {
  const { roles, voting } = template.defaults;
  return (
    <dl className={styles.rules}>
      <div>
        <dt>Roles</dt>
        <dd>{roles.map(role => role.name).join(' · ')}</dd>
      </div>
      <div>
        <dt>Voting</dt>
        <dd>{voting.participationWeight
          ? `${voting.democracyWeight}% equal voice · ${voting.participationWeight}% contribution`
          : 'One equal vote per eligible member'}</dd>
      </div>
    </dl>
  );
}

export default function TemplatePicker({
  headingRef, selectedId, onUse, onQuestions, onRestartQuestions, onExit, onSignIn, onCreate, connected, isAuthHydrated, onAccount, children,
}) {
  const [panel, setPanel] = useState(null);
  const [preview, setPreview] = useState(getRichTemplateById(selectedId) || RICH_TEMPLATE_LIST[0]);
  const example = examples[preview.id];
  const resuming = preview.id === selectedId && !!onRestartQuestions;
  const switching = panel === 'switch' || panel === 'switchQuestions';
  const closePanel = () => setPanel(null);

  function chooseTemplate() {
    // Keep the original draft until the visitor confirms the switch.
    if (onRestartQuestions && !resuming) setPanel('switch');
    else onUse(preview);
  }

  // The header, guides and footer all leave the page-local draft behind.
  // Intercept same-tab links before Next's Link handles the click.
  function confirmNavigation(event) {
    if (!selectedId || !onExit || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const href = link.getAttribute('href');
    if (!href.startsWith('/') || href.startsWith('//') || /^\/create\/?$/.test(href)) return;
    event.preventDefault();
    onExit(href);
  }

  return (
    <MarketingRoot className="pa-create" onClickCapture={confirmNavigation}>
      <MarketingNav
        hideStart
        mounted
        isAuthHydrated={isAuthHydrated}
        isConnected={connected}
        onSignInOpen={onSignIn}
        accountMenuItem={{ text: 'My account', onClick: onAccount }}
      />
      <main className={`pa-shell ${styles.page}`}>
        {children}
        <div className={styles.intro}>
          <h1 tabIndex={-1} ref={headingRef}>What are you<br /> <em>starting together?</em></h1>
          <p>Start with a template. Make it yours. Rules, votes and financial records are public.</p>
          <Image className={styles.builder} src="/images/poa-hardhat.webp" alt="" width={260} height={260} unoptimized />
        </div>
        <div className={styles.picker}>
          <div role="group" aria-label="Templates" className={styles.choices}>
            {RICH_TEMPLATE_LIST.map((template, index) => (
              <button
                key={template.id}
                type="button"
                aria-pressed={template.id === preview.id}
                onClick={() => setPreview(template)}
              >
                <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
                {examples[template.id].label}
              </button>
            ))}
          </div>
          <section className={styles.preview} style={{ backgroundColor: example.color }}>
            <div aria-live="polite" aria-atomic="true">
              <h2>{example.title}</h2>
              <p>{example.story}</p>
              {!resuming && <StartingRules template={preview} />}
              {resuming && <p className={styles.saved}>Your changes are still here.</p>}
            </div>
            <div className={styles.handoff}>
              <p>{!connected && 'Try setup before signing in. '}Network fees may apply.</p>
              <button type="button" className={styles.use} onClick={chooseTemplate}>
                {resuming ? 'Resume setup' : 'Use this template'}
                <svg width="22" height="18" viewBox="0 0 22 18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M1 9h19m-8-8 8 8-8 8" />
                </svg>
              </button>
              {onQuestions && preview.discoveryQuestions?.length > 0 && !resuming && (
                <button type="button" className={styles.tailor}
                  onClick={() => onRestartQuestions ? setPanel('switchQuestions') : onQuestions(preview)}>
                  {preview.variations ? 'Help me choose voting rules' : 'Help me plan my rules'}
                </button>
              )}
            </div>
          </section>
        </div>
        <div className={styles.links}>
          {resuming && preview.discoveryQuestions?.length > 0 && (
            <button type="button" onClick={onRestartQuestions}>Answer questions again</button>
          )}
          <button type="button" onClick={() => setPanel('details')}>{resuming ? 'View original template' : 'View template details'}</button>
          <Link href="/docs/create/">Plan your organization</Link>
          <Link href="/docs/deployment-wizard/">Read the setup guide</Link>
          <Link href="/docs/roles-and-permissions/">Explore roles and permissions</Link>
        </div>
        <div className={styles.links}>
          {isAuthHydrated && !connected && <button type="button" onClick={onCreate}>Create account</button>}
          <button type="button" onClick={() => onExit('/')}>Exit</button>
        </div>
      </main>
      <MarketingFooter />
      <Modal isOpen={!!panel} onClose={closePanel} size={switching ? 'lg' : '4xl'} scrollBehavior="inside" isCentered>
        <ModalOverlay />
        <ModalContent aria-label={switching ? undefined : 'Template details'} bg="#fffdf4" color="#171721" fontFamily="'Public Sans', sans-serif">
          {switching ? <>
            <ModalHeader fontFamily="'Bricolage Grotesque', sans-serif" fontSize="2xl">Switch templates?</ModalHeader>
            <ModalBody>
              Choosing {example.label} will replace your roles, permissions, voting rules, tools and starter projects.
              Your organization’s name and description will stay.
            </ModalBody>
            <ModalFooter gap={3} flexWrap="wrap">
              <Button autoFocus variant="ghost" onClick={() => { setPreview(getRichTemplateById(selectedId)); closePanel(); }}>
                Keep current setup
              </Button>
              <Button colorScheme="red" onClick={() => panel === 'switchQuestions' ? onQuestions(preview) : onUse(preview)}>Switch templates</Button>
            </ModalFooter>
          </> : <>
            <ModalCloseButton />
            <ModalBody py={8}>
              <TemplateDetailPanel template={preview} onBack={closePanel} onContinue={chooseTemplate} />
            </ModalBody>
          </>}
        </ModalContent>
      </Modal>
    </MarketingRoot>
  );
}

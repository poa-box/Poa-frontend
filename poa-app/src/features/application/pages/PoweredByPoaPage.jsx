import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { FiArrowLeft, FiArrowRight, FiArrowUpRight } from 'react-icons/fi';
import { usePOContext } from '@/context/POContext';
import { useOrgName } from '@/hooks/useOrgName';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import { orgUrl } from '@/util/orgUrl';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import styles from '@/features/application/pages/OrgEntry.module.css';

export default function PoweredByPoaPage() {
  const org = useOrgName();
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const orgGate = useOrgGate();
  if (orgGate) return orgGate;

  return (
    <>
      <Navbar />
      <main className={`poa-commons ${styles.story}`}>
        <header className={styles.intro}>
          <div>
            <Link href={orgUrl(org, 'home')}><FiArrowLeft aria-hidden /> About {org}</Link>
            <h1>{org} is powered by Poa.</h1>
            <p>Poa is open-source software for communities that want to share ownership.
              The people doing the work and the people it serves can decide together what to build and how to share its value.</p>
          </div>
          <Image src="/images/docs/nature-in-conversation.webp" alt="" width={1536} height={1024} />
        </header>
        <section className={styles.principles} aria-label="What this means for members">
          <div>
            <h2>Make everyday contributions count</h2>
            <p>Who organized the meeting, welcomed new members or kept a project moving?
              Approved tasks can earn {tokenLabel}, a record of participation that can carry weight in decisions under the group’s rules.</p>
            <Link href={orgUrl(org, 'tasks')}>Explore the work <FiArrowRight aria-hidden /></Link>
          </div>
          <div>
            <h2>Try better ways to decide together</h2>
            <p>Should every member’s vote count equally? Should past work also count?
              Communities can vote to change their rules. The public record lets other groups learn from each experiment.</p>
            <Link href={orgUrl(org, 'rules')}>See this organization’s rules <FiArrowRight aria-hidden /></Link>
          </div>
          <div>
            <h2>Keep going when things change</h2>
            <p>Leaders move on. Websites come and go. Members can run a compatible copy of Poa using the same public records,
              adapt the software and share improvements with the next community.</p>
            <a href="https://github.com/poa-box" target="_blank" rel="noopener noreferrer">
              View the source <FiArrowUpRight aria-hidden />
            </a>
          </div>
        </section>
        <footer className={styles.footer}>
          <Link href="/docs/what-is-poa/">How Poa works <FiArrowRight aria-hidden /></Link>
          <Link href="/explore/">Explore organizations <FiArrowRight aria-hidden /></Link>
          <Link href="/create/">Start an organization <FiArrowRight aria-hidden /></Link>
        </footer>
      </main>
    </>
  );
}

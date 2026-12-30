import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { FiArrowRight, FiCheck, FiChevronRight, FiClock, FiEdit3 } from 'react-icons/fi';
import { MY_WORK_ID } from '@/components/TaskManager/taskViewIds';
import { useNow } from '@/hooks/useNow';
import { useVoteLanes } from '@/hooks/useVoteLanes';
import { profileDecisions, profileTaskHref, profileWork } from '@/lib/profile/hub';
import { rewardLabel } from '@/lib/tasks/rewardLabel';
import { deadlineSeverity, formatRemaining } from '@/util/deadlineUtils';
import { orgUrl } from '@/util/orgUrl';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import styles from '@/components/profileHub/Activity.module.css';

const ROW_LIMIT = 3;

function ActivitySection({ title, href, linkLabel, count, children }) {
  const action = count > ROW_LIMIT ? `View all ${count}` : 'View all';
  return (
    <section aria-label={title}>
      <header className={styles.heading}>
        <h2>{title}</h2>
        <Link href={href} className={styles.link} aria-label={`${action} ${linkLabel}`}>
          {action} <FiArrowRight aria-hidden />
        </Link>
      </header>
      {children}
    </section>
  );
}

function ActivityLink({ href, title, subtitle, children }) {
  return (
    <Link href={href} className={styles.row}>
      <span className={styles.name}>
        <strong>{title}</strong>
        {subtitle && <span className={styles.subtitle}>{subtitle}</span>}
      </span>
      <span className={styles.details}>{children}</span>
      <FiChevronRight aria-hidden />
    </Link>
  );
}

function ProjectNotice({ hasTasks, refetchProjects }) {
  const [retrying, setRetrying] = useState(false);
  async function retry() {
    setRetrying(true);
    try {
      await refetchProjects();
    } catch {
      // The project error keeps this notice and retry action on screen.
    } finally {
      setRetrying(false);
    }
  }
  return (
    <p className={styles.note} role="status">
      {hasTasks ? 'Your task list may be out of date.' : 'Your tasks couldn’t load.'}{' '}
      {refetchProjects && (
        <button type="button" className={styles.link} onClick={retry} disabled={retrying}>
          {retrying ? 'Retrying…' : 'Try again'}
        </button>
      )}
    </p>
  );
}

function AvailableWork({ recommendedTasks, userDAO, tokenLabel }) {
  const suggestions = recommendedTasks.filter(task => task.status === 'Open' && !task.isIndexing).slice(0, 2);
  return (
    <>
      <p className={styles.note}>
        No tasks in progress.{' '}
        {suggestions.length ? 'Here’s some available work.' : (
          <Link className={styles.link} href={orgUrl(userDAO, 'tasks')}>Explore tasks <FiArrowRight aria-hidden /></Link>
        )}
      </p>
      {suggestions.map(task => {
        const reward = rewardLabel(task);
        return (
          <ActivityLink key={task.id} href={profileTaskHref(task, userDAO)}
            title={task.title || 'Untitled task'} subtitle={task.projectTitle}>
            {Number(reward) > 0 && <span className={styles.reward}>{reward} {tokenLabel}</span>}
          </ActivityLink>
        );
      })}
    </>
  );
}

export default function ProfileActivity({
  claimedTasks, flatTasks, recommendedTasks = [], projectsLoading, projectsError, refetchProjects,
  userDAO, tokenLabel = DEFAULT_TOKEN_LABEL, userAddress,
}) {
  const now = useNow(30000);
  const { all: proposals, loading: decisionsLoading, error: decisionsError } = useVoteLanes();
  const work = useMemo(() => profileWork(claimedTasks, flatTasks, userAddress), [claimedTasks, flatTasks, userAddress]);
  const decisions = useMemo(() => profileDecisions(proposals, now), [proposals, now]);
  const workCount = projectsError || projectsLoading ? null : work.length;

  return (
    <>
      <ActivitySection title="Your work" href={orgUrl(userDAO, 'tasks', { projectId: MY_WORK_ID })}
        count={workCount} linkLabel={workCount > ROW_LIMIT ? 'tasks' : 'your work'}>
        {projectsError && <ProjectNotice hasTasks={work.length > 0} refetchProjects={refetchProjects} />}
        {work.slice(0, ROW_LIMIT).map(task => (
          <ActivityLink key={task.id} href={profileTaskHref(task, userDAO)}
            title={task.isIndexing ? 'Saving your task…' : task.title || 'Untitled task'} subtitle={task.projectName}>
            {task.status === 'Submitted' ? (
              <span className={styles.review}><FiClock aria-hidden /> In review</span>
            ) : (
              <span className={styles.active}><FiEdit3 aria-hidden /> In progress</span>
            )}
            {task.deadline !== null && (
              <span data-severity={deadlineSeverity(task.deadline, now)}>{formatRemaining(task.deadline, now)}</span>
            )}
          </ActivityLink>
        ))}
        {!projectsError && work.length === 0 && (projectsLoading
          ? <p className={styles.note} role="status">Loading tasks…</p>
          : <AvailableWork recommendedTasks={recommendedTasks} userDAO={userDAO} tokenLabel={tokenLabel} />)}
      </ActivitySection>
      <ActivitySection title="Open decisions" href={orgUrl(userDAO, 'voting')}
        count={!decisionsLoading && !decisionsError && decisions.length} linkLabel="decisions">
        {decisionsError ? (
          <p role="status" className={styles.note}>Decisions couldn’t load. Open Voting to try again.</p>
        ) : decisions.length ? decisions.slice(0, ROW_LIMIT).map(proposal => (
          <ActivityLink key={proposal.id} href={orgUrl(userDAO, 'voting', { poll: proposal.id })}
            title={proposal.title === 'Indexing...' ? 'Saving decision…' : proposal.title || 'Untitled decision'}
            subtitle={formatRemaining(Number(proposal.endTimestamp), now)}>
            {proposal.userHasVoted ? (
              <span className={styles.done}><FiCheck aria-hidden /> Voted</span>
            ) : (
              <span className={styles.active}>Voting open</span>
            )}
          </ActivityLink>
        )) : (
          <p className={styles.note} role="status">{decisionsLoading ? 'Loading decisions…' : 'No decisions open for voting.'}</p>
        )}
      </ActivitySection>
    </>
  );
}

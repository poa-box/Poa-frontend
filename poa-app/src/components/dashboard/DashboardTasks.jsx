import React, { useState } from 'react';
import Link from 'next/link';
import { FiArrowRight, FiChevronRight, FiClock } from 'react-icons/fi';
import { ALL_TASKS_ID } from '@/components/TaskManager/taskViewIds';
import { orgUrl } from '@/util/orgUrl';
import { DIFFICULTY_DOTS, getDifficultyColor, formatEstTime } from '@/util/taskUtils';
import { getTokenByAddress, hasBounty } from '@/util/tokens';
import { rewardLabel } from '@/lib/tasks/rewardLabel';
import styles from '@/components/dashboard/Dashboard.module.css';

function TaskFacts({ task }) {
  const level = String(task.difficulty || '').toLowerCase().replace(/\s/g, '');
  const description = level === 'veryhard' ? 'Very hard' : task.difficulty;
  const dots = DIFFICULTY_DOTS[level] || 0;
  const hours = Number(task.estHours);
  return (
    <span className={styles.facts}>
      {task.projectTitle && <span>{task.projectTitle}</span>}
      {description && (
        <span className={styles.difficulty}>
          <span className={styles.dots} style={{ color: getDifficultyColor(level) }} aria-hidden>
            {Array.from({ length: dots }, (_, i) => <i key={i} />)}
          </span>
          {description}
        </span>
      )}
      {hours > 0 && Number.isFinite(hours) && (
        <span><FiClock aria-hidden />{formatEstTime(hours)}</span>
      )}
      {task.requiresApplication && <span>Application required</span>}
    </span>
  );
}

export default function DashboardTasks({ userDAO, tokenLabel, projects }) {
  const { recommendedTasks: tasks = [], taskTotals, projectsLoading, projectsError, refetchProjects } = projects;
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await refetchProjects();
    } finally {
      setRetrying(false);
    }
  };
  const open = orgUrl(userDAO, 'tasks', { projectId: ALL_TASKS_ID, view: 'list', filters: 'open' });
  return (
    <section className={styles.tasks}>
      <div className={styles.heading}>
        <h2>Open tasks</h2>
        {!projectsLoading && tasks.length > 3 && (
          <Link href={open} className={styles.action}>
            {projectsError ? 'View open tasks' : `View all ${tasks.length}`} <FiArrowRight aria-hidden />
          </Link>
        )}
      </div>
      {projectsError && (
        <p className={styles.note} role="alert">
          {tasks.length ? 'Open tasks may be out of date.' : 'Couldn’t load open tasks.'}{' '}
          <button className={styles.action} type="button" disabled={retrying} onClick={retry}>
            {retrying ? 'Retrying…' : 'Try again'}
          </button>
        </p>
      )}
      {projectsLoading && !tasks.length ? (
        <p className={styles.note} role="status">Loading open tasks…</p>
      ) : tasks.length ? (
        tasks.slice(0, 3).map(task => (
          <Link className={styles.task} key={task.id}
            href={orgUrl(userDAO, 'tasks', { task: task.id, ...(task.projectId && { projectId: task.projectId }) })}>
            <span>
              <strong>{task.isIndexing ? 'Loading task…' : task.title}</strong>
              <TaskFacts task={task} />
            </span>
            <span className={styles.amount}>
              {rewardLabel(task)} {tokenLabel}
              {hasBounty(task.bountyToken, task.bountyPayoutRaw) && (
                <small>+{task.bountyPayoutExact ?? task.bountyPayout} {getTokenByAddress(task.bountyToken).symbol}</small>
              )}
            </span>
            <FiChevronRight aria-hidden />
          </Link>
        ))
      ) : !projectsError && (
        <p className={styles.note}>
          {taskTotals?.active == null ? 'Open tasks are unavailable.' : 'No open tasks right now.'}{' '}
          <Link className={styles.action} href={orgUrl(userDAO, 'tasks')}>View all tasks <FiArrowRight aria-hidden /></Link>
        </p>
      )}
    </section>
  );
}

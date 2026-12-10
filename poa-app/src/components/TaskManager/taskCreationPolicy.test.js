import { describe, expect, it } from 'vitest';
import { creationOptions, creationProject } from '@/components/TaskManager/taskCreationPolicy';

describe('task creation project selection', () => {
  const projects = [{ id: '1', name: 'Same' }, { id: '2', name: 'Same' }, { id: '3', name: 'Other' }];
  it('retains the selected stable ID and never falls back from a stale ID to a different project', () => {
    expect(creationProject(projects, '2', 'Same')).toBe(projects[1]);
    expect(creationProject(projects, 'missing', 'Other')).toBeNull();
    expect(creationProject(projects, null, 'Same')).toBeNull();
    expect(creationProject(projects, null, 'Other')).toBe(projects[2]);
  });
  it('offers only currently allowed authority decisions, excluding denied and unresolved projects', () => {
    const states = { 1: 'unknown', 2: 'denied', 3: 'allowed' };
    const decide = (_, project) => ({ create: { state: states[project.id] } });
    expect(creationOptions(projects, decide)).toEqual({ eligible: [projects[2]], hasUnknown: true });
    states[1] = 'allowed';
    expect(creationOptions(projects, decide)).toEqual({ eligible: [projects[0], projects[2]], hasUnknown: false });
    states[1] = 'denied';
    expect(creationOptions(projects, decide)).toEqual({ eligible: [projects[2]], hasUnknown: false });
    states[3] = 'denied';
    expect(creationOptions(projects, decide)).toEqual({ eligible: [], hasUnknown: false });
  });
});

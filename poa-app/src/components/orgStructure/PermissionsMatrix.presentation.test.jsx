import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import PermissionsMatrix from '@/components/orgStructure/PermissionsMatrix';
const fixture = vi.hoisted(() => ({ label: 'Shares' }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ tokenLabel: fixture.label }) }));
vi.mock('@chakra-ui/react', async () => {
  const React = await import('react');
  return Object.fromEntries(['Box', 'Table', 'Thead', 'Tbody', 'Tr', 'Th', 'Td', 'Text', 'Icon', 'Tooltip', 'Skeleton', 'HStack', 'VStack', 'Divider', 'Collapse'].map(name => [name, ({ children, as, ...props }) => {
    if (name === 'Icon') return null;
    return React.createElement(as === 'button' ? 'button' : 'div', {
      'aria-expanded': props['aria-expanded'], 'aria-controls': props['aria-controls'], id: props.id,
      'aria-label': props['aria-label'],
    }, children);
  }]));
});
const columns = ['TaskManager_EditMeta', 'TaskManager_EditFull', 'EducationHub_Creator', 'ParticipationToken_Member', 'TaskManager_Budget'].map(key => ({ key }));
const render = () => renderToStaticMarkup(<PermissionsMatrix roles={[{ hatId: '1', name: 'Care team', memberCount: 2 }]}
  permissionColumns={columns} permissionsMatrix={{ '1': { TaskManager_EditMeta: true, TaskManager_EditFull: false, EducationHub_Creator: 'inherited', ParticipationToken_Member: true } }} />);

describe('permissions presentation', () => {
  it('starts with a role summary and keeps each permission and its exact status in details', () => {
    const html = render();
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-controls=');
    expect(html).toContain('2 members · 2 allowed · 1 from groups · 1 unavailable');
    expect(html).toContain('Edit task text: Allowed');
    expect(html).toContain('Edit tasks and rewards: Not allowed');
    expect(html).toContain('Create learning: Inherited from a group');
    expect(html).toContain('Manage task budgets: Permission unavailable');
  });
  it.each(['Shares', 'MiXeD'])('preserves the configured ownership label %s', label => {
    fixture.label = label;
    expect(render()).toContain(`${label}: Allowed`);
  });
});

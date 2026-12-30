import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { SectionHistoryProvider, useSectionLinks } from '@/hooks/useSectionLinks';

let host;
const scope = { org: 'Studio', orgId: 'org-1', orgChainId: 100, accountAddress: '0xabc', isAuthHydrated: true };
const params = { projectId: '__all__', view: 'list', filters: 'open', q: 'a & b' };
function Nav({ pages = ['tasks', 'learn', 'voting'], ...props }) {
  const link = useSectionLinks(props);
  return <span>{JSON.stringify(pages.map(link))}</span>;
}
async function visit(pathname, query = {}, overrides = {}) {
  const router = { pathname, query, isReady: true };
  await host.render(<SectionHistoryProvider><Nav key={pathname} {...scope} {...overrides} router={router} /></SectionHistoryProvider>);
  return JSON.parse(host.container.textContent);
}
beforeEach(() => { host = createParityHost(); });
afterEach(async () => { await host.unmount(); vi.unstubAllGlobals(); });

describe('organization navigation', () => {
  it('remembers only the selected settings section and treasury filter for the current member', async () => {
    const pages = ['settings', 'treasury'];
    await visit('/settings', { section: 'appearance', draft: 'ignore' });
    await visit('/treasury', { activity: 'out', amount: '123' });
    expect(await visit('/account', {}, { pages })).toEqual([
      '/settings/?org=Studio&section=appearance', '/treasury/?org=Studio&activity=out',
    ]);
    expect(await visit('/profile', {}, { pages, accountAddress: '0xdef' })).toEqual([
      '/settings/?org=Studio', '/treasury/?org=Studio',
    ]);
  });
  it('resumes a task view, learning tab and vote type without reopening dialogs or actions', async () => {
    await visit('/tasks', { ...params, task: '34', openDrafts: '1' });
    await visit('/voting', { kind: 'polls', propose: 'role', poll: 'bind-3', prefill_value: '12' });
    await visit('/learn', { filter: 'completed', module: '8' });
    expect(await visit('/dashboard')).toEqual([
      '/tasks/?org=Studio&projectId=__all__&view=list&filters=open&q=a+%26+b',
      '/learn/?org=Studio&filter=completed', '/voting/?org=Studio&kind=polls',
    ]);
    await visit('/tasks');
    expect((await visit('/dashboard'))[0]).toBe('/tasks/?org=Studio');
  });
  it.each([{ orgId: 'org-2' }, { orgChainId: 2 }, { accountAddress: '0xdef' },
    { accountAddress: null }, { isAuthHydrated: false }, { tourActive: true }])(
    'never restores views into a different or unresolved scope %j', async overrides => {
      await visit('/tasks', params);
      expect((await visit('/dashboard', {}, overrides))[0]).toBe('/tasks/?org=Studio');
    },
  );
});

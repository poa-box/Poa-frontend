import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import WhiteLabelUrlCleaner from '@/components/WhiteLabelUrlCleaner';
import { createParityHost } from '@/test/parityHost';
import { accountEntryUrl, accountReturnTarget } from '@/lib/navigation/accountReturn';

const router = vi.hoisted(() => ({ replace: vi.fn(), events: { on: vi.fn(), off: vi.fn() } }));
vi.mock('next/router', () => ({ useRouter: () => router }));
let host;
beforeEach(() => {
  host = createParityHost();
  router.replace.mockReset();
});
afterEach(async () => { await host.unmount(); vi.unstubAllGlobals(); });

async function clean(path) {
  window.location = new URL(path, 'https://poa.earth');
  await host.render(<WhiteLabelUrlCleaner />);
  return router.replace.mock.calls.at(-1)?.[0];
}

it('returns to the same view after both URLs lose the host default', async () => {
  const source = await clean('/tasks/?org=Test6&view=list&q=a+b#task');
  expect(source).toBe('/tasks/?view=list&q=a+b#task');
  window.location = new URL(accountEntryUrl('Test6', source), window.location);
  router.events.on.mock.calls.at(-1)[1]();
  const account = new URL(router.replace.mock.calls.at(-1)[0], window.location);
  expect(account.searchParams.has('org')).toBe(false);
  const query = Object.fromEntries(account.searchParams);
  expect(accountReturnTarget(query)).toBe('/tasks/?view=list&q=a+b&org=Test6#task');
  expect(accountReturnTarget({ ...query, org: 'Other' })).toBe('/home/?org=Other');
  expect(accountReturnTarget({ returnTo: '/tasks/?org=Other' })).toBe('/home/?org=Test6');
  window.location = new URL('https://dao.kublockchain.com/account/');
  expect(accountReturnTarget(query)).toBe('/home/?org=Kansas%20Blockchain');
  window.location = new URL('https://poa.box/account/');
  expect(accountReturnTarget(query)).toBe('/');
});

it.each(['org=Test6&userDAO=Other', 'org=Test6&org=Other'])(
  'leaves ambiguous organization selectors intact for %s', async query => {
    await clean('/dashboard/?' + query);
    expect(router.replace).not.toHaveBeenCalled();
  },
);

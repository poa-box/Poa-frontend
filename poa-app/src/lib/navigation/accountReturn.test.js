import { describe, it, expect } from 'vitest';
import { accountEntryUrl, accountReturnTarget } from '@/lib/navigation/accountReturn';
describe('account return provenance', () => {
  it('round trips exact org/page/filter/hash through a refreshable URL', () => {
    const source = '/tasks/?org=Test6&projectId=123&view=board#task';
    const url = new URL(accountEntryUrl('Test6', source), 'https://poa.invalid');
    expect(accountReturnTarget(Object.fromEntries(url.searchParams))).toBe(source);
    expect(accountReturnTarget({ userDAO: 'Mixed Case' })).toBe('/home/?org=Mixed%20Case');
  });
  it('drops stale context on organization changes and has no account-specific stored state', () => {
    expect(accountReturnTarget({ org: 'Other', returnTo: '/tasks/?org=Test6' })).toBe('/home/?org=Other');
    expect(accountReturnTarget({ returnTo: '/tasks/?org=Test6' })).toBe('/');
  });
  it.each(['javascript:alert(1)', 'data:text/html,test', '/%2f%2fevil.test?org=Test6', '/%5cevil.test?org=Test6', '/account%2f?org=Test6', 'https://evil.test', '//evil.test', '/\\evil.test', '/account/?org=Test6', '/tasks/?org=Test6&org=Other', '/tasks/?org=Test6&userDAO=Other', '/%2f%2fevil.test'])('rejects unsafe/ambiguous return %s', (returnTo) => {
    expect(accountReturnTarget({ org: 'Test6', returnTo })).toBe('/home/?org=Test6');
  });
  it('rejects array query values', () => {
    expect(accountReturnTarget({ org: ['Test6'], returnTo: ['/tasks/?org=Test6'] })).toBe('/');
  });
});

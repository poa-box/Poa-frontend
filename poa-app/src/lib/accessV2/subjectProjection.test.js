import { expect, it } from 'vitest';
import { subjectProjection } from '@/lib/accessV2/subjectProjection';

it('shares the normalized roles only for the same observation and scope', () => {
  const scope = { chainId: 100, endpoint: 'a', contract: 'authority', orgId: 'studio' };
  const snapshot = { data: {}, coverage: { status: 'complete' } };
  const first = subjectProjection(snapshot, scope);
  expect(subjectProjection(snapshot, { ...scope })).toBe(first);
  expect(subjectProjection({ ...snapshot }, scope)).not.toBe(first);
  expect(subjectProjection(null, scope)).not.toBe(first);
  for (const field of Object.keys(scope)) {
    const current = subjectProjection(snapshot, scope);
    const different = subjectProjection(snapshot, { ...scope, [field]: 'elsewhere' });
    expect(different).not.toBe(current);
    expect(subjectProjection(snapshot, scope)).not.toBe(different);
  }
});

import { authoritySubjectRows } from '@/lib/accessV2/authorityEvidence';
import { normalizeAuthoritySubjects } from '@/lib/accessV2/normalize';

// Computing effective permissions walks the complete role and group graph.
// Share that work across panels that use the very same immutable observation.
// The store publishes a new snapshot on refresh (and null on failure).
const projections = new WeakMap();

export function subjectProjection(snapshot, scope) {
  if (!snapshot) return normalizeAuthoritySubjects([]);
  const cached = projections.get(snapshot);
  if (cached && cached.scope.orgId === scope.orgId && cached.scope.chainId === scope.chainId
    && cached.scope.endpoint === scope.endpoint && cached.scope.contract === scope.contract) {
    return cached.value;
  }
  const value = normalizeAuthoritySubjects(authoritySubjectRows(snapshot), { snapshot, scope });
  projections.set(snapshot, { scope, value });
  return value;
}

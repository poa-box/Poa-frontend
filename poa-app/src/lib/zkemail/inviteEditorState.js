import { normalizeDomain, normalizeEmail } from '@/lib/accessV2/joinConfig';

export const ZERO_INVITE_ROOT = `0x${'0'.repeat(64)}`;
const isRoot = value => /^0x[0-9a-f]{64}$/i.test(value || '');

// Saving metadata is not proposal submission. The editor cannot observe a proposal's
// lifecycle; only a verified live root can establish that a saved list is in use.
export function inviteEditorState({ baseline, error, dirty, staged, activeRoot, liveStatus, canWrite = true }) {
  const ready = baseline !== null && !error;
  const activeKnown = liveStatus === 'known' && isRoot(activeRoot);
  const hasLive = activeKnown && activeRoot.toLowerCase() !== ZERO_INVITE_ROOT;
  const matches = activeKnown && isRoot(staged?.root) && staged.root.toLowerCase() === activeRoot.toLowerCase();
  const state = error ? 'error' : !ready ? 'loading' : dirty ? 'draft'
    : !activeKnown ? 'status-unavailable' : matches || (!staged && hasLive) ? 'active'
    : staged?.cid && isRoot(staged.root) ? 'saved' : 'empty';
  return { state, hasLive, canEdit: ready && canWrite,
    canSave: ready && dirty && canWrite,
    canPropose: state === 'saved' && canWrite };
}

export function normalizeInviteInput(type, value) {
  const normalized = type === 'domain' ? normalizeDomain(value) : type === 'email' ? normalizeEmail(value) : null;
  return normalized && normalized.length <= 192 ? normalized : null;
}

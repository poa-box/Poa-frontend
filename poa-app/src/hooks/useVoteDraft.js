import { useCallback, useEffect, useRef, useState } from 'react';
import { usePOContext } from '@/context/POContext';
import { useAuth } from '@/context/authState';

// Older versions stored one draft per organization. Only an explicit restore
// claims one of those drafts for the current member.
const STORAGE_PREFIX = 'poa:voteDraft:';
const DEBOUNCE_MS = 500;

// Keep the selections for review, never the approval to block a member.
// Apply this to old drafts as well as new writes.
export function resetVoteConfirmations(proposal) {
  const clean = { ...proposal };
  if (clean.electionConfirmBans) clean.electionConfirmBans = false;
  if (clean.roleRemovalConfig?.confirmBans || clean.roleRemovalConfig?.liveReconciled) {
    clean.roleRemovalConfig = { ...clean.roleRemovalConfig, confirmBans: false, liveReconciled: false };
  }
  return clean;
}

function loadDraft(key) {
  if (!key || typeof window === 'undefined') return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? resetVoteConfirmations(parsed) : null;
  } catch {
    return null;
  }
}

function writeDraft(key, draft) {
  try {
    window.localStorage.setItem(key, JSON.stringify(resetVoteConfirmations(draft)));
    return true;
  } catch {
    return false;
  }
}

function removeDraft(key) {
  if (!key) return;
  try {
    window.localStorage.removeItem(key);
  } catch {}
}

// The payment planner resolves its source asynchronously. A fresh balance
// read or a reset of transient permissions is not an edit to a prefilled form.
function editSignature(proposal) {
  const clean = resetVoteConfirmations(proposal);
  delete clean.transferSource;
  delete clean.transferFinalizeIds;
  delete clean.transferSourceLabel;
  try {
    return JSON.stringify(clean);
  } catch {
    // An unsupported prefill cannot be autosaved. Keep its existing draft.
    return undefined;
  }
}

/**
 * A proposal counts as "worth saving" once the user has typed anything
 * meaningful — otherwise a freshly-opened default form would persist an empty
 * draft and the restore prompt would appear on every open.
 */
function isMeaningful(proposal) {
  if (!proposal || typeof proposal !== 'object') return false;
  if (proposal.name && proposal.name.trim() !== '') return true;
  if (proposal.description && proposal.description.trim() !== '') return true;
  if ((proposal.options || []).some(o => (o || '').trim() !== '')) return true;
  if (proposal.transferAddress && proposal.transferAddress.trim() !== '') return true;
  if (proposal.transferAmount && String(proposal.transferAmount).trim() !== '') return true;
  if (proposal.setterTemplate) return true;
  if ((proposal.electionCandidates || []).length > 0) return true;
  if (proposal.roleConfig?.name && proposal.roleConfig.name.trim() !== '') return true;
  // ACCESS V2 writes the create-role screen's answers to `roleFormV2` instead (and it may be a
  // GROUP). Same rule, same reason: a named thing is work worth keeping.
  if (proposal.roleFormV2?.name && proposal.roleFormV2.name.trim() !== '') return true;
  if (proposal.roleRemovalConfig?.subjectId) return true;
  if ((proposal.roleRemovalConfig?.members || []).length > 0) return true;
  // The stepped wizard makes "decision made, nothing typed yet" a normal place
  // to sit — a category picked, the role being elected chosen, a parent role
  // selected. That is real work, and it used to persist as nothing.
  if (proposal.setterCategory) return true;
  if (proposal.electionRoleId) return true;
  if (proposal.roleConfig?.parentHatId) return true;
  return false;
}

export function useVoteDraft({ isOpen, proposal, deepLinkedOpen = false }) {
  const { orgId, orgChainId } = usePOContext();
  const { accountAddress, isAuthHydrated } = useAuth();
  const legacyKey = orgId ? `${STORAGE_PREFIX}${orgId}` : null;
  const key = legacyKey && orgChainId && isAuthHydrated && accountAddress
    ? `${legacyKey}:${orgChainId}:${accountAddress.toLowerCase()}` : null;
  const [pending, setPending] = useState(null);
  const offered = isOpen && key && pending?.key === key ? pending : null;
  const queued = useRef(null);
  const baseline = useRef(null);
  const suppressRef = useRef(false);

  const cancelSave = useCallback(() => {
    if (!queued.current) return;
    clearTimeout(queued.current.timer);
    queued.current = null;
  }, []);
  const flushSave = useCallback(() => {
    const save = queued.current;
    if (!save) return;
    cancelSave();
    writeDraft(save.key, save.proposal);
  }, [cancelSave]);

  useEffect(() => {
    if (!isOpen || !key) return;
    const saved = loadDraft(key);
    const draft = saved || loadDraft(legacyKey);
    setPending(draft ? { key, draft, legacy: !saved } : null);
    baseline.current = draft || deepLinkedOpen ? editSignature(proposal) : null;
    suppressRef.current = false;
    return flushSave;
    // Snapshot the opening form once. Edits are handled by the debounce below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, key, legacyKey, flushSave]);

  useEffect(() => {
    cancelSave();
    if (!isOpen || !key) return;
    if (suppressRef.current) {
      suppressRef.current = false;
      return;
    }
    if (!isMeaningful(proposal)) return;
    if (baseline.current !== null) {
      if (baseline.current === editSignature(proposal)) return;
      baseline.current = null;
      setPending(null);
    }
    queued.current = { key, proposal, timer: setTimeout(flushSave, DEBOUNCE_MS) };
  }, [isOpen, key, proposal, cancelSave, flushSave]);

  const clear = useCallback(() => {
    cancelSave();
    baseline.current = null;
    suppressRef.current = true;
    removeDraft(key);
    setPending(null);
  }, [key, cancelSave]);

  const startFresh = useCallback(() => {
    if (offered?.legacy) removeDraft(legacyKey);
    clear();
  }, [clear, offered, legacyKey]);

  const markRestored = useCallback(() => {
    cancelSave();
    if (offered?.legacy && writeDraft(key, offered.draft)) removeDraft(legacyKey);
    baseline.current = null;
    suppressRef.current = true;
    setPending(null);
  }, [key, legacyKey, offered, cancelSave]);

  return { orgId, pendingDraft: offered?.draft || null, clear, startFresh, markRestored };
}

export default useVoteDraft;

/**
 * useVotingIntro — drives the voting page's "learn how this works" coach-mark.
 *
 * Owns the storage IO around the pure schedule in
 * `@/lib/voting/votingIntro` (visit 1 + visit 3, then retire; see that file for
 * the product rationale). The permanent counter lives in localStorage; a
 * sessionStorage marker makes one browser session count as one visit, so
 * bouncing between pages doesn't burn both touches in a minute.
 *
 * @param {string|null} orgId — POContext orgId; nothing runs until it resolves,
 *        so a member's counter is never shared between orgs.
 * @param {{ suppressed?: boolean }} opts — `suppressed` holds the nudge back
 *        while something else owns the screen (guided tour, open modal). It only
 *        defers: the nudge returns when the screen is free, so the visit that
 *        earned it isn't spent on a hint nobody could see.
 * @returns {{ nudge: 'first'|'reminder'|null, dismiss: () => void, markLearned: () => void }}
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  recordVisit,
  isFinalNudge,
  VISITS_KEY,
  INTRO_DONE_KEY,
  SESSION_KEY,
} from '@/lib/voting/votingIntro';

/** Returns null when storage is unavailable (locked-down browser / private mode). */
function readStored(orgId) {
  try {
    return {
      visits: Number(window.localStorage.getItem(VISITS_KEY(orgId))),
      introDone: window.localStorage.getItem(INTRO_DONE_KEY(orgId)) === '1',
      // Already counted in this tab's session — a re-navigation, not a new visit.
      countedThisSession: window.sessionStorage.getItem(SESSION_KEY(orgId)) === '1',
    };
  } catch {
    return null;
  }
}

function writeStored(orgId, { visits, introDone }) {
  try {
    window.localStorage.setItem(VISITS_KEY(orgId), String(visits));
    if (introDone) window.localStorage.setItem(INTRO_DONE_KEY(orgId), '1');
    window.sessionStorage.setItem(SESSION_KEY(orgId), '1');
    return true;
  } catch {
    return false;
  }
}

export function useVotingIntro(orgId, { suppressed = false } = {}) {
  const [nudge, setNudge] = useState(null);

  // Resolve the inline hint with the board. Delaying it would move voting
  // controls after the member has started interacting with them.
  const countedOrg = useRef(null);
  useEffect(() => {
    if (countedOrg.current === orgId) return;
    countedOrg.current = orgId;
    const stored = orgId && readStored(orgId);
    const next = stored && !stored.countedThisSession ? recordVisit(stored) : null;
    setNudge(next && writeStored(orgId, next) ? next.nudge : null);
  }, [orgId]);

  const retire = useCallback(() => {
    if (!orgId || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(INTRO_DONE_KEY(orgId), '1');
    } catch {
      /* storage disabled — nothing was scheduled anyway */
    }
  }, [orgId]);

  /** The member has met the explainer — retire the intro for good. */
  const markLearned = useCallback(() => {
    retire();
    setNudge(null);
  }, [retire]);

  /** Dismissed without opening it. The last scheduled nudge retires anyway. */
  const dismiss = useCallback(() => {
    if (isFinalNudge(nudge)) retire();
    setNudge(null);
  }, [nudge, retire]);

  return { nudge: suppressed ? null : nudge, dismiss, markLearned };
}

export default useVotingIntro;

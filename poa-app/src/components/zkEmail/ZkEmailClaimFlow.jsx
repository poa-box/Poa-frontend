import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { keyframes } from '@emotion/react';
import {
  Box, Button, Input, Progress, Text, useClipboard, useDisclosure,
} from '@chakra-ui/react';
import Link from 'next/link';
import { FiArrowLeft, FiArrowUpRight, FiCheck, FiCopy, FiMail, FiUpload } from 'react-icons/fi';
import styles from '@/components/zkEmail/Claim.module.css';
import { useRouter } from 'next/router';
import { useWalletUI } from '@/context/WalletContext';
import WalletActionButton from '@/components/common/WalletActionButton';
import { gql } from '@apollo/client';
import { useAuth } from '@/context/authState';
import { usePOContext } from '@/context/POContext';
import { useUserContext } from '@/context/UserContext';
import { useRefreshEmit, RefreshEvent } from '@/context/RefreshContext';
import { getClient } from '@/util/apolloClient';
import { useClaimZkEmailRole, ZK_CLAIM_STEPS } from '@/hooks/useClaimZkEmailRole';
import { useZkEmailInviteSummary, hatKey } from '@/hooks/useZkEmailInviteSummary';
import { useOrgName } from '@/hooks/useOrgName';
import { orgUrl } from '@/util/orgUrl';
import { buildCommand, buildMailto, prefetchCircuitArtifacts } from '@/lib/zkemail/prover';
import SubmissionRecovery from '@/components/account/SubmissionRecovery';
import EnrollmentRecoveryNotice from '@/components/passkey/EnrollmentRecoveryNotice';
import SignInModal from '@/components/passkey/SignInModal';
import { OrgProfileReturnStatus, useOrgProfileReturn } from '@/components/join/OrgProfileReturn';
import { decodeContractRevert } from '@/lib/errors/contractErrors';
import { ZkEmailInvitesAbi } from '@poa-box/core/abis/ZkEmailInvites';
import { claimSubmissionUnconfirmed } from '@/lib/zkemail/claimErrors';
import { fetchClaimEmail } from '@/lib/zkemail/claimInbox';
import { readRawEmail } from '@/lib/zkemail/rawEmail';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';

// Optional claim inbox (a Cloudflare Email Worker — see cloudflare-worker-claim-inbox/). When BOTH
// the address and the worker URL are set, the user just sends the email — the page picks up the
// DELIVERED (always DKIM-signed) copy automatically, from any mail app. Manual .eml upload stays
// as the permissionless fallback either way. Unset = manual-upload-only.
const CLAIM_INBOX = process.env.NEXT_PUBLIC_ZKEMAIL_INBOX || '';
const CLAIM_INBOX_URL = (process.env.NEXT_PUBLIC_ZKEMAIL_INBOX_URL || '').replace(/\/$/, '');
const INBOX_ENABLED = Boolean(CLAIM_INBOX && CLAIM_INBOX_URL);

const POLL_INTERVAL_MS = 2000;
const POLL_WINDOW_MS = 600_000; // keep listening for 10 min per step-2 visit

/** Submit-failure copy: bundler/paymaster reverts are hex soup — translate the common ones. The
 *  prove is cached, so every one of these is retryable with a single tap.
 *
 *  The bundler nests the real revert bytes in its own AA2x/AA3x envelope, so the
 *  regexes below never see a contract error NAME — only a raw selector. Decode the
 *  revert data first (shared with every other tx path via contractErrors.js), and
 *  fall back to the envelope patterns for genuinely bundler-side failures. */
function friendlyRetryMessage(error) {
  if (claimSubmissionUnconfirmed(error)) return 'Your earlier claim is still unconfirmed. Check its status before trying again.';
  const raw = String(error?.userMessage || error?.message || '');

  // Transport/paymaster failures FIRST — they're transient and retryable, and the
  // retry framing matters more than the underlying selector. This ordering also
  // dodges a real name collision: `BudgetExceeded` is declared by both
  // PaymasterHubErrors (gas budget) and BudgetLib (project token budget), so the
  // shared selector map's copy would be wrong here.
  if (/AA33|paymaster|Ineligible|BudgetExceeded/i.test(raw)) {
    return 'The organization couldn’t cover the fee this time. Your verification is saved. Try again in a moment.';
  }
  if (/AA31|prefund|insufficient funds/i.test(raw)) {
    return 'The fee couldn’t be covered. Your verification is saved. Try again shortly.';
  }
  if (/timeout|timed out|network|fetch/i.test(raw)) {
    return 'We lost the connection. Your verification is saved. Please try again.';
  }

  // Everything else: decode the revert bytes the bundler wrapped. The name-based
  // regexes below never matched these — a bundler envelope carries a raw selector,
  // not an error name — which is why an unreadable hex string used to reach the UI.
  const decoded = decodeContractRevert(error, raw, ZkEmailInvitesAbi);
  if (decoded?.message) return decoded.message;

  if (/EmailAlreadyRegistered/i.test(raw)) {
    return 'This email address has already registered here — ask an org admin to re-open it if you need to register again.';
  }
  if (/nullifier/i.test(raw)) {
    return 'This email was already used for a claim. Send a fresh email to claim again.';
  }
  if (decoded?.reason) return decoded.reason;
  return raw.length > 180 ? `${raw.slice(0, 177)}…` : raw;
}

/* ───────────────────────── Claim celebration + welcome ───────────────────────── */

// Confirms the subgraph has indexed the new member (User entity id = `${orgId}-${address}`, lowercase).
const CONFIRM_MEMBER_INDEXED = gql`
  query ConfirmMemberIndexed($id: ID!) {
    user(id: $id) {
      id
    }
  }
`;

const confettiFall = keyframes`
  0%   { transform: translate3d(0, -8vh, 0) rotate(0deg); opacity: 1; }
  100% { transform: translate3d(var(--drift), 108vh, 0) rotate(660deg); opacity: 0.85; }
`;
const CONFETTI_COLORS = ['#38B2AC', '#9F7AEA', '#F6E05E', '#F687B3', '#63B3ED', '#68D391'];

/** Lightweight confetti burst — pure CSS keyframes (house style, no dependency), honors reduced motion. */
function ConfettiBurst() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 36 }, (_, i) => ({
        left: `${(i * 61) % 100}%`,
        delay: `${((i * 37) % 100) / 100}s`,
        duration: `${2.2 + ((i * 53) % 100) / 60}s`,
        drift: `${(((i * 29) % 100) - 50) * 2}px`,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        w: `${6 + ((i * 13) % 6)}px`,
        h: `${10 + ((i * 17) % 8)}px`,
      })),
    [],
  );
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return null;
  }
  return (
    <Box position="fixed" inset={0} pointerEvents="none" overflow="hidden" zIndex={1400} aria-hidden>
      {pieces.map((c, i) => (
        <Box
          key={i}
          position="absolute"
          top="-16px"
          left={c.left}
          w={c.w}
          h={c.h}
          bg={c.color}
          borderRadius="2px"
          style={{ '--drift': c.drift }}
          animation={`${confettiFall} ${c.duration} ${c.delay} cubic-bezier(0.25, 0.8, 0.6, 1) forwards`}
        />
      ))}
    </Box>
  );
}

/**
 * Post-claim welcome: celebrates, shows WHO you now are (roles, verified email, account) from
 * in-memory claim data (never a fresh subgraph query — indexing lags the mint by seconds), points at
 * what to do next, and tracks profile indexing so the hand-off to /profile isn't a shrug.
 */
function ClaimWelcome({ tokenLabel = DEFAULT_TOKEN_LABEL, org, username, accountAddress, roleNames, verifiedAs, profileReady, onProfile, onClaimAnother }) {
  const short = accountAddress ? `${accountAddress.slice(0, 6)}…${accountAddress.slice(-4)}` : '';
  return (
    <>
      <h2>{username ? `You’re in, ${username}.` : 'You’re in.'}</h2>
      <dl className={styles.receipt}>
        {roleNames.length > 0 && <><dt>Your role{roleNames.length > 1 ? 's' : ''}:</dt><dd>{roleNames.join(', ')}</dd></>}
        {verifiedAs && <><dt>Verified as</dt><dd>{verifiedAs}</dd></>}
        {short && <><dt>Your account</dt><dd>{short}</dd></>}
      </dl>
      <p role="status">{profileReady ? 'Your profile is ready.' : 'Setting up your profile…'}</p>
      <Button color="white" bg="var(--commons-link)" _hover={{ bg: '#083f87' }}
        w="full" h="46px" mt={4} onClick={onProfile} isDisabled={!org}>
        Go to your profile →
      </Button>
      <div className={styles.links}>
        <Link href={orgUrl(org, 'tasks')}>Pick up a task and earn {tokenLabel}</Link>
        <Link href={orgUrl(org, 'voting')}>Vote on active proposals</Link>
        <Link href={orgUrl(org, 'learn')}>Learn &amp; Earn</Link>
        <Button variant="link" minH="44px" color="var(--commons-link)" onClick={onClaimAnother}>
          Claim another
        </Button>
      </div>
    </>
  );
}

/** Only use eligibility details from an invite list verified for this organization. */
function Eligibility({ summary }) {
  if (summary.status !== 'active') return null;
  const { domains, emailCount } = summary;
  const groups = new Map();
  for (const { domain, roleNames } of domains) {
    const roles = roleNames.join(', ');
    if (!groups.has(roles)) groups.set(roles, []);
    groups.get(roles).push(`@${domain}`);
  }
  if (!groups.size) return <p>Use the address that received your invitation.</p>;

  const rows = Array.from(groups, ([roles, names]) => (
    <li key={roles}>
      <strong>{names.join(', ')}</strong>
      {roles && <span>Join as {roles}</span>}
    </li>
  ));

  const addresses = (
    <>
      <ul className={styles.domains}>{rows}</ul>
      {emailCount > 0 && <p>Personal invitations also work. Use the address that received yours.</p>}
    </>
  );
  return domains.length > 4
    ? <details><summary>Eligible email addresses</summary>{addresses}</details>
    : <><p>Use an email address ending in</p>{addresses}</>;
}

function InviteStatus({ summary }) {
  const messages = {
    unknown: 'We couldn’t check the invitation list. Try again in a moment.',
    degraded: 'Email invitations are active. We couldn’t load the list, but you can still verify an invited address.',
    dormant: 'This organization hasn’t activated email invitations yet.',
    absent: 'Email invitations are unavailable for this organization.',
  };
  if (summary.status === 'active') return null;
  return (
    <div role="status" className={styles.notice}>
      <p>{messages[summary.status] || 'Checking email invitations…'}</p>
      {messages[summary.status] && <Button variant="link" minH="44px" color="var(--commons-link)" onClick={summary.refresh}>Check again</Button>}
    </div>
  );
}

// The member only makes three decisions. The automatic checks belong to the
// email step, and signing/submitting must keep the last step selected.
function Steps({ phase, submitting }) {
  const current = phase === 1 ? 0 : phase === 4 || submitting ? 2 : 1;
  return (
    <ol aria-label="Email verification progress" className={styles.steps}>
      {['Account', 'Email', 'Claim'].map((label, index) => (
        <li key={label} aria-current={index === current ? 'step' : undefined} data-done={index < current}>
          <span>{index < current ? '✓' : index + 1}</span> {label}
        </li>
      ))}
    </ol>
  );
}

function CopyLine({ label, value, clip, copyLabel }) {
  return (
    <div className={styles.line}>
      <span>{label}</span>
      <code>{value}</code>
      <Button size="sm" minH="40px" minW="40px" variant="ghost" color="var(--commons-link)"
        onClick={clip.onCopy} aria-label={copyLabel} title={copyLabel}>
        {clip.hasCopied ? <FiCheck /> : <FiCopy />}
      </Button>
      {clip.hasCopied && <span role="status" className={styles.srOnly}>{label} copied</span>}
    </div>
  );
}

function ManualUpload({ onPick, busy, fileName }) {
  return (
    <div className={styles.upload}>
      <h3>Use the received copy</h3>
      <p>Open the second inbox on a computer. Download the original message as an <b>.eml</b> file.</p>
      <details>
        <summary>How do I download it?</summary>
        <ul>
          <li><b>Gmail on the web</b> — open the email → More (⋮) → Show original → Download original.</li>
          <li><b>Outlook on the web</b> — open the email → More (⋯) → Save as (.eml).</li>
          <li><b>Apple Mail on Mac</b> — select the email → File → Save As → Raw Message Source.</li>
        </ul>
        <p>Sent copies, forwarded messages, screenshots and PDFs won’t work.</p>
      </details>
      <Button onClick={onPick} isDisabled={busy} variant="outline" color="var(--commons-link)" borderColor="#b0bdcf"
        width="100%" minH="46px" leftIcon={<FiUpload />}>
        {fileName ? 'Choose another .eml file' : 'Choose .eml file'}
      </Button>
      {fileName && <p className={styles.note}>Last file · {fileName}</p>}
    </div>
  );
}

function SendEmail({ claimer, busy, fileName, onPick, pollTimedOut, restartPoll, onCompose }) {
  const subject = buildCommand(claimer);
  const to = INBOX_ENABLED ? CLAIM_INBOX : '';
  const subjectClip = useClipboard(subject);
  const inboxClip = useClipboard(to);
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}`;
  const upload = <ManualUpload onPick={onPick} busy={busy} fileName={fileName} />;
  return (
    <>
      <h2>Send a verification email</h2>
      <p>
        {INBOX_ENABLED
          ? <>Send from your invited address to <b>{to}</b>. Keep the prefilled subject unchanged, then return here.</>
          : <>Send from your invited address to <b>a different inbox you can open</b>. Use your provider’s website or official app. Keep the prefilled subject unchanged.</>}
      </p>
      <p className={styles.note}>First use may download about 640 MB per verification file. Wi-Fi is best.</p>
      <div className={styles.compose}>
        <a className={styles.primary} href={buildMailto({ to, claimer })} onClick={onCompose}>
          Open my mail app <FiArrowUpRight />
        </a>
        <a href={gmail} target="_blank" rel="noopener noreferrer" onClick={onCompose}>
          Open Gmail <FiArrowUpRight />
        </a>
      </div>
      <details className={styles.message}>
        <summary>{INBOX_ENABLED ? 'Copy the address or subject' : 'Copy the subject manually'}</summary>
        {INBOX_ENABLED && <CopyLine label="To" value={to} clip={inboxClip} copyLabel="Copy address" />}
        <CopyLine label="Subject" value={subject} clip={subjectClip} copyLabel="Copy full subject" />
      </details>
      {INBOX_ENABLED ? (
        <>
          <div role="status" className={styles.wait}>
            {pollTimedOut ? (
              <>
                <p>Haven’t seen your email yet. Check your Outbox, sender and subject. You can safely send it again.</p>
                <Button variant="link" color="var(--commons-link)" minH="44px" onClick={restartPoll}>Keep watching</Button>
              </>
            ) : <p>Waiting for your email. This can take a minute.</p>}
          </div>
          <details className={styles.fallback}>
            <summary>Use an .eml file instead</summary>
            <p>To skip the claim inbox, send the same subject to another inbox you control.</p>
            {upload}
          </details>
        </>
      ) : upload}
    </>
  );
}

/**
 * Keep the visible Account → Email → Claim steps derived from the hook.
 * Verification can receive mail automatically or from a downloaded file.
 * Signing always needs a fresh user action after verification.
 */
export default function ZkEmailClaimFlow() {
  const { account, openConnectModal, openAccountModal } = useWalletUI();
  const { isAuthenticated, accountAddress } = useAuth();
  const {
    claim,
    claimScope,
    existingAccountRecovery,
    finishClaim,
    ready,
    step,
    error,
    reset,
    pendingAccount,
    prepareNewPasskey,
    discardPendingPasskey,
    newAccountReady,
    hasPendingEnrollment, pendingEnrollment, checkPendingEnrollment, isChecking, recoveryError, recoveryStatus,
    canRestart, restartExistingAccount,
    claimerAddress,
    meta,
    proveProgress,
  } = useClaimZkEmailRole();
  const summary = useZkEmailInviteSummary();

  // A failed claim must be impossible to miss (live feedback: an error went unnoticed).
  useEffect(() => {
    if (step === ZK_CLAIM_STEPS.ERROR && errorAlertRef.current) {
      errorAlertRef.current.scrollIntoView?.({ block: 'nearest' });
    }
  }, [step]);
  const { orgId, subgraphUrl, roleNames: roleNamesMap, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const { optimisticJoin, graphUsername } = useUserContext();
  const { emit } = useRefreshEmit();
  const router = useRouter();
  const org = useOrgName();
  const fileRef = useRef(null);
  const [fileName, setFileName] = useState('');
  const [readingFile, setReadingFile] = useState(false);
  const [fileError, setFileError] = useState(null);
  const ioScope = useMemo(() => ({ claimScope }), [claimScope]);
  const currentIoScope = useRef(ioScope);
  currentIoScope.current = ioScope;
  const mounted = useRef(true);
  const manualRead = useRef(null);
  const claimCallback = useRef(claim);
  claimCallback.current = claim;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const usernameId = useId();
  const [username, setUsername] = useState('');
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [pollTick, setPollTick] = useState(0); // bump to restart a timed-out poll window
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const lastInboxEmlRef = useRef(null); // don't re-claim an inbox eml that already failed
  const errorAlertRef = useRef(null); // scroll failures into view — testers missed the bottom alert
  const signInDisclosure = useDisclosure();
  const panelRef = useRef(null);

  const busy = readingFile ||
    step === ZK_CLAIM_STEPS.CHECKING ||
    step === ZK_CLAIM_STEPS.PROVING ||
    step === ZK_CLAIM_STEPS.SIGNING ||
    step === ZK_CLAIM_STEPS.SUBMITTING;

  const hasClaimTarget = Boolean(claimerAddress);
  const stepsLive = summary.status === 'active' || summary.status === 'degraded';
  const done = step === ZK_CLAIM_STEPS.DONE;
  // A visitor who signs in here may already belong to the organization.
  // Preserve a signed-in member's deliberate claim visit and the claim welcome.
  const profileReturn = useOrgProfileReturn({ enabled: !done, afterSignInOnly: true });

  /* ── Post-claim: celebrate, bridge the subgraph indexing gap, then hand off to /profile. ── */
  const [showConfetti, setShowConfetti] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const optimisticDoneRef = useRef(false);

  const claimedAddress = meta?.claimer || accountAddress;
  const claimedUsername = meta?.username || (isAuthenticated ? graphUsername : username);

  // Names for the hats just claimed (in-memory `meta.hatIds` -> POContext role-name map; hatKey
  // normalizes hex allowlist ids vs decimal subgraph ids).
  const claimedRoleNames = useMemo(() => {
    if (!meta?.hatIds?.length) return [];
    const normalized = {};
    Object.entries(roleNamesMap || {}).forEach(([id, name]) => {
      const k = hatKey(id);
      if (k) normalized[k] = name;
    });
    return [...new Set(meta.hatIds.map((h) => normalized[hatKey(h)]).filter(Boolean))];
  }, [meta, roleNamesMap]);

  // Optimistic membership: the profile hub renders correctly the moment the user
  // lands on it (UserContext.optimisticJoin sets hatIds/username with a stale-response lock and its
  // own delayed refetch) instead of flashing the pre-claim welcome screen while the subgraph indexes.
  useEffect(() => {
    if (!done) {
      optimisticDoneRef.current = false;
      setShowConfetti(false);
      setProfileReady(false);
      return undefined;
    }
    // UserContext only accepts an optimistic join for its restored current account.
    // One-step confirmation can precede passkey activation by a render.
    if (!isAuthenticated || accountAddress?.toLowerCase() !== claimedAddress?.toLowerCase() || optimisticDoneRef.current) return undefined;
    optimisticDoneRef.current = true;
    setShowConfetti(true);
    try {
      optimisticJoin({ address: claimedAddress, hatIds: meta?.hatIds || [], username: claimedUsername || undefined });
    } catch (_) {
      /* optimistic-only — the poll below still refreshes real data */
    }
  }, [done, isAuthenticated, accountAddress, claimedAddress, claimedUsername, meta?.hatIds, optimisticJoin]);

  // Keep the burst's lifetime independent of late username or provider callback updates.
  useEffect(() => {
    if (!showConfetti) return undefined;
    const confettiTimer = setTimeout(() => setShowConfetti(false), 4500);
    return () => clearTimeout(confettiTimer);
  }, [showConfetti]);

  // Poll the subgraph until OUR new membership is actually indexed, then push one more refetch —
  // covers gateways slower than the ~7s waitForSubgraphBlock window (whose single refetch can land
  // on stale data and never retry). Bounded; purely a freshness/UX concern.
  useEffect(() => {
    if (!(done && orgId && subgraphUrl && claimedAddress)) return undefined;
    let alive = true;
    const id = `${orgId}-${claimedAddress}`.toLowerCase();
    const client = getClient(subgraphUrl);
    const startedAt = Date.now();
    (async () => {
      while (alive && Date.now() - startedAt < 90_000) {
        try {
          const { data } = await client.query({
            query: CONFIRM_MEMBER_INDEXED,
            variables: { id },
            fetchPolicy: 'network-only',
          });
          if (data?.user?.id) {
            if (alive) {
              setProfileReady(true);
              emit(RefreshEvent.ROLE_CLAIMED, { indexed: true });
            }
            return;
          }
        } catch (_) {
          /* transient — keep polling */
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
    })();
    return () => {
      alive = false;
    };
  }, [done, orgId, subgraphUrl, claimedAddress, emit]);

  // Single derived phase — no second state machine to drift from the hook.
  const phase = useMemo(() => {
    if (step === ZK_CLAIM_STEPS.DONE) return 5;
    if (ready && !busy) return 4;
    if (busy) return 3;
    if (hasClaimTarget) return 2;
    return 1;
  }, [step, ready, busy, hasClaimTarget]);
  const sendPhase = phase === 2 && !profileReturn;
  const circuitToWarm = summary.domains?.length ? 'domain' : 'email';

  useEffect(() => {
    lastInboxEmlRef.current = null;
    manualRead.current = null;
    setFileName(''); setReadingFile(false); setFileError(null); setPollTimedOut(false);
  }, [ioScope]);

  const onFile = useCallback(
    async (e) => {
      const file = e.target.files?.[0];
      // Clearing immediately also permits reselecting the same file after a failure.
      e.target.value = '';
      if (!file || busy || manualRead.current || currentIoScope.current !== ioScope || !mounted.current) return;
      const attempt = { ioScope };
      manualRead.current = attempt; // Wins over an already in-flight inbox response.
      setReadingFile(true); setFileError(null);
      const current = () => mounted.current && currentIoScope.current === ioScope && manualRead.current === attempt;
      try {
        const emlText = await readRawEmail(file);
        if (!current()) return;
        setFileName(file.name);
        await claim(emlText);
      } catch (error) {
        if (current()) setFileError(error.message || 'Could not read this email file. Choose the original .eml file again.');
      } finally {
        if (current()) { manualRead.current = null; setReadingFile(false); setPollTick(value => value + 1); }
      }
    },
    [claim, busy, ioScope],
  );

  const onCreatePasskey = useCallback(async () => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    try {
      await prepareNewPasskey(username);
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }, [prepareNewPasskey, username]);

  // A single file can be ~640 MB. Start warming only after an explicit
  // compose action, never when opening the page or returning from sign-in.
  // For mixed lists the email itself tells us which file is needed.
  const onCompose = () => {
    if (summary.status !== 'active' || (summary.emailCount && summary.domains.length)) return;
    if (typeof navigator !== 'undefined' && navigator.connection?.saveData) return;
    prefetchCircuitArtifacts(circuitToWarm);
  };

  const lastPhase = useRef(phase);
  useEffect(() => {
    if (phase !== lastPhase.current) panelRef.current?.focus?.();
    lastPhase.current = phase;
  }, [phase]);

  // Inbox responses and manual files share a scope and a synchronous read lock. A stale
  // response cannot poison deduplication or invoke a new session's claim callback.
  useEffect(() => {
    if (!(INBOX_ENABLED && sendPhase && claimerAddress && stepsLive)) return undefined;
    let alive = true;
    let wake;
    let timer;
    const controller = new AbortController();
    const current = () => alive && mounted.current && currentIoScope.current === ioScope && !manualRead.current;
    setPollTimedOut(false);
    const startTime = Date.now();
    const deadline = startTime + POLL_WINDOW_MS;
    (async () => {
      while (current() && Date.now() < deadline) {
        try {
          const eml = await fetchClaimEmail(CLAIM_INBOX_URL, claimerAddress, { signal: controller.signal,
            timeoutMs: Math.min(10_000, deadline - Date.now()) });
          if (!current()) return;
          if (eml && eml !== lastInboxEmlRef.current) {
            lastInboxEmlRef.current = eml;
            setFileName('');
            await claimCallback.current(eml);
          }
        } catch (_) {
          // A failed convenience inbox never disables the manual file fallback.
        }
        if (!current()) return;
        if (Date.now() >= deadline) break;
        // Keep the fast path for prompt delivery. An idle inbox doesn't
        // need a network request every two seconds for all ten minutes.
        const elapsed = Date.now() - startTime;
        const interval = elapsed < 30_000 ? POLL_INTERVAL_MS : elapsed < 120_000 ? 5_000 : 10_000;
        await new Promise(resolve => {
          wake = resolve;
          timer = setTimeout(resolve, Math.min(interval, Math.max(0, deadline - Date.now())));
        });
      }
      if (current()) setPollTimedOut(true);
    })();
    return () => { alive = false; controller.abort(); clearTimeout(timer); wake?.(); };
  }, [sendPhase, claimerAddress, stepsLive, pollTick, ioScope]);

  const enrollmentRecoveryNotice = <EnrollmentRecoveryNotice enrollment={{ hasPendingEnrollment, pendingEnrollment,
    checkPendingEnrollment, isChecking, recoveryError, recoveryStatus, canRestart, restartExistingAccount }} />;

  if (profileReturn) return <div className={styles.status}><OrgProfileReturnStatus result={profileReturn} /></div>;

  const restartPoll = () => {
    lastInboxEmlRef.current = null;
    setPollTick(t => t + 1);
  };
  const submitting = step === ZK_CLAIM_STEPS.SIGNING || step === ZK_CLAIM_STEPS.SUBMITTING;
  const failed = step === ZK_CLAIM_STEPS.ERROR && error;
  const canCreate = newAccountReady && !hasPendingEnrollment && username.trim().length >= 3 && !creating;

  return (
    <div className={styles.page}>
      <div className={styles.layout}>
        <header className={styles.intro}>
          {!done && <FiMail className={styles.envelope} aria-hidden />}
          <h1>{done ? `Welcome to ${org}!` : 'Claim a role with your email'}</h1>
          {!done && (
            <>
              <p>{org}</p>
              {phase <= 2 && <Eligibility summary={summary} />}
              {phase === 1 && stepsLive && (
                <p>{INBOX_ENABLED
                  ? 'You’ll send one email to verify your address.'
                  : 'You’ll need a second inbox and a computer to save the verification email.'}</p>
              )}
              <Link href={orgUrl(org, 'join')}><FiArrowLeft /> Back to membership</Link>
            </>
          )}
        </header>

        <section className={styles.panel} ref={panelRef} tabIndex={-1} aria-label="Email invitation">
          {stepsLive && !done && <Steps phase={phase} submitting={submitting} />}
          {enrollmentRecoveryNotice}
          {existingAccountRecovery && <SubmissionRecovery {...existingAccountRecovery} />}

          {!done && <InviteStatus summary={summary} />}
          {!isAuthenticated && pendingAccount && (summary.status === 'dormant' || (stepsLive && phase === 2)) && (
            <div className={styles.identity}>
              <p>Claiming as <b>{pendingAccount.username}</b>
                {summary.status === 'dormant' && <> · {pendingAccount.accountAddress}. Your setup stays available.</>}
              </p>
              <Button variant="link" size="sm" minH="44px" color="var(--commons-link)" onClick={discardPendingPasskey}>
                Start over
              </Button>
            </div>
          )}

          {stepsLive && (
            <>
              {(fileError || failed) && phase !== 4 && (
                <div ref={errorAlertRef} role="alert" className={styles.failure}>
                  {fileError && <p>{fileError}</p>}
                  {failed && (
                    <>
                      {phase === 2 && <b>That try didn’t go through</b>}
                      <p>{claimSubmissionUnconfirmed(error) ? friendlyRetryMessage(error) : error.message || 'Something went wrong.'}</p>
                      {phase === 2 && INBOX_ENABLED && lastInboxEmlRef.current && (
                        <Button variant="link" color="var(--commons-link)" minH="44px" size="sm" onClick={restartPoll}>
                          Retry with the received email
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}

              {phase === 1 && (
                <>
                  <h2>Set up your account</h2>
                  <p>Use a passkey to sign in with your face, fingerprint or device PIN.</p>
                  <form onSubmit={event => { event.preventDefault(); if (canCreate) return onCreatePasskey(); }}>
                    <Text as="label" htmlFor={usernameId} fontWeight="600">Pick a username</Text>
                    <Input id={usernameId} aria-describedby={`${usernameId}-hint`} value={username}
                      onChange={event => setUsername(event.target.value)} autoComplete="username"
                      autoCapitalize="none" spellCheck={false} isDisabled={creating}
                      h="46px" mt={2} borderColor="#a3adbd" focusBorderColor="var(--commons-link)" />
                    <p className={styles.hint} id={`${usernameId}-hint`}>Use at least 3 characters.</p>
                    <Button type="submit" color="white" bg="var(--commons-link)" _hover={{ bg: '#083f87' }}
                      w="full" h="48px"
                      isLoading={creating} loadingText="Creating passkey…" isDisabled={!canCreate}
                      _disabled={{ bg: '#e5e9f1', color: '#505d73', opacity: 1, cursor: 'not-allowed' }}>
                      Create passkey &amp; continue
                    </Button>
                  </form>
                  <div className={styles.signIn}>
                    <p>Already have an account?</p>
                    <Button variant="link" minH="44px" size="sm" color="var(--commons-link)" onClick={signInDisclosure.onOpen}>
                      Sign in with passkey
                    </Button>
                    <WalletActionButton variant="link" minH="44px" size="sm" color="var(--commons-link)"
                      action={account ? openAccountModal : openConnectModal}>
                      {account ? account.displayName : 'Connect a wallet'}
                    </WalletActionButton>
                  </div>
                </>
              )}

              {phase === 2 && (
                <SendEmail claimer={claimerAddress} busy={busy} fileName={fileName}
                  onPick={() => fileRef.current?.click()} pollTimedOut={pollTimedOut} restartPoll={restartPoll}
                  onCompose={onCompose} />
              )}

              {phase === 3 && (
                <div role="status">
                  <h2>{step === ZK_CLAIM_STEPS.SIGNING ? 'Confirm your claim'
                    : submitting ? 'Submitting your claim' : 'Verifying your email'}</h2>
                  <p>{step === ZK_CLAIM_STEPS.CHECKING ? 'Checking your invitation…'
                    : step === ZK_CLAIM_STEPS.PROVING
                      ? proveProgress?.phase === 'download'
                        ? `Downloading verification files · part ${proveProgress.done} of ${proveProgress.total}`
                        : proveProgress?.phase === 'assemble' ? 'Preparing verification files…'
                          : 'Keep this page open. This usually takes 15–40 seconds.'
                      : submitting ? 'Follow any prompts on your device and keep this page open.'
                        : 'Reading the email file…'}</p>
                  {step === ZK_CLAIM_STEPS.PROVING && proveProgress?.phase === 'download' && (
                    <Progress aria-label="Verification download" mt={4}
                      value={(proveProgress.done / Math.max(proveProgress.total, 1)) * 100}
                      size="sm" colorScheme="blue" borderRadius="full" />
                  )}
                </div>
              )}

              {/* Keep signing on its own user gesture after verification. */}
              {phase === 4 && (
                <>
                  <h2>Email verified</h2>
                  <p>{isAuthenticated ? 'Confirm to add this role to your account.'
                    : 'Confirm to create your account and claim your role.'}</p>
                  {failed && (
                    <div ref={errorAlertRef} role="alert" className={styles.failure}>
                      {friendlyRetryMessage(error)}
                    </div>
                  )}
                  <Button bg="var(--commons-link)" color="white" _hover={{ bg: '#083f87' }}
                    w="full" h="48px" mt={5} onClick={finishClaim}>
                    {failed ? 'Retry claim' : 'Finish & claim my role'}
                  </Button>
                </>
              )}
            </>
          )}

          {done && (
            <>
              {showConfetti && <ConfettiBurst />}
              <ClaimWelcome
                tokenLabel={tokenLabel}
                org={org}
                username={claimedUsername}
                accountAddress={claimedAddress}
                roleNames={claimedRoleNames}
                verifiedAs={meta?.mode === 'email' ? meta?.fromEmail : meta?.domain ? `@${meta.domain}` : ''}
                profileReady={profileReady}
                onProfile={() => router.push(`/profile/?org=${encodeURIComponent(org)}`)}
                onClaimAnother={() => { reset(); setFileName(''); }}
              />
            </>
          )}
        </section>
      </div>

      {/* Some platform pickers hide valid email files if an accept filter is
          set. Validate the content and retain the input through step changes. */}
      <input ref={fileRef} type="file" hidden onChange={onFile} />
      <SignInModal isOpen={signInDisclosure.isOpen} onClose={signInDisclosure.onClose}
        onSuccess={() => {}} onCreateAccount={signInDisclosure.onClose} />
    </div>
  );
}

/**
 * EmailInviteListField — what a member actually votes on when the group is asked to
 * change who can join by email.
 *
 * The proposal commits a merkle root on-chain, but a voter is being asked to hand out
 * roles in their own group. So this fetches the saved list and shows the people, and —
 * because approving REPLACES the previous list — leads with what changes: who is
 * gaining an invite and who is losing one. The hashes stay behind a disclosure.
 *
 * It also writes a plain-language `summary` back into the form, which becomes the
 * proposal's title on the board, so members can read the change without opening it.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box, HStack, VStack, Text, Spinner, Button, Divider, Icon,
} from '@chakra-ui/react';
import { FiAlertTriangle, FiRefreshCw } from 'react-icons/fi';
import { useIPFScontext } from '@/context/ipfsContext';
import { usePOContext } from '@/context/POContext';
import { getNetworkByChainId } from '@/config/networks';
import { readCommitment, FALLBACK_RPCS } from '@/hooks/useZkEmailInviteSummary';
import { assertRootMatches } from '@/lib/zkemail/allowlist';
import {
  readInvites, diffInvites, describeWho, inviteKey, inviteRoleNames, summarizeProposal, describeProposal,
} from '@/lib/zkemail/inviteDisplay';

const ZERO = '0x0000000000000000000000000000000000000000000000000000000000000000';

function InviteRow({ invite, ctx, tone }) {
  const names = inviteRoleNames(invite, ctx);
  const who = describeWho(invite);
  const isDomain = invite.type === 'domain';
  return (
    <HStack
      justify="space-between"
      align="start"
      py={2}
      spacing={3}
      borderTop="1px solid"
      borderColor="var(--commons-line)"
    >
      <Text fontSize="sm" color="var(--commons-ink)" wordBreak="break-word">
        {isDomain ? (
          <>
            <Text as="span" color="var(--commons-muted)">Anyone at </Text>
            <Text as="span" fontWeight="600">{invite.identifier}</Text>
          </>
        ) : who}
      </Text>
      {!!names.length && (
        <Text fontSize="sm" textAlign="right" color={tone === 'rose' ? 'red.700' : 'var(--commons-violet)'}>
          {names.join(', ')}
        </Text>
      )}
    </HStack>
  );
}

function Band({ label, tone, invites, ctx, note }) {
  if (!invites?.length) return null;
  const color = tone === 'rose' ? 'red.700' : tone === 'green' ? 'green.700' : 'var(--commons-ink)';
  return (
    <Box mt={4}>
      <Text fontWeight="600" fontSize="sm" color={color}>
        {label} ({invites.length})
      </Text>
      {note && (
        <Text fontSize="xs" color="var(--commons-muted)" mt={1}>
          {note}
        </Text>
      )}
      <Box mt={1}>
        {invites.map((i) => (
          <InviteRow key={inviteKey(i)} invite={i} ctx={ctx} tone={tone} />
        ))}
      </Box>
    </Box>
  );
}

export default function EmailInviteListField({ cid, root, onReport }) {
  const { safeFetchFromIpfs, bytes32ToIpfsCid } = useIPFScontext();
  const { roleHatIds, roleNames, zkEmailInvitesAddress, orgChainId } = usePOContext();

  const [state, setState] = useState('idle'); // idle | loading | ready | error
  const [invites, setInvites] = useState([]);
  const [current, setCurrent] = useState(null); // null = unknown / no list live yet
  const [showKept, setShowKept] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const ctx = useMemo(() => ({ roleHatIds, roleNames }), [roleHatIds, roleNames]);

  // The list this vote would approve. Readiness depends on THIS and nothing else —
  // the comparison below is a separate, best-effort effect, because gating on it
  // would let a slow public RPC block the proposal from being created at all.
  useEffect(() => {
    let alive = true;
    if (!cid || cid === ZERO) { setState('idle'); return undefined; }
    setState('loading');
    (async () => {
      try {
        const doc = await safeFetchFromIpfs(bytes32ToIpfsCid(cid));
        if (!alive) return;

        // The document and the hash are two independent URL-supplied values, so a
        // mismatched pair would render one list while committing a different one.
        // Every other zkEmail surface binds them with assertRootMatches; so do we.
        assertRootMatches(doc, root);

        setInvites(readInvites(doc));
        setState('ready');
      } catch {
        if (alive) { setState('error'); setInvites([]); }
      }
    })();
    return () => { alive = false; };
  }, [cid, root, attempt, safeFetchFromIpfs, bytes32ToIpfsCid]);

  // What's live today, so we can show what this vote CHANGES. Deliberately not part
  // of readiness: if it can't be read we show the plain list and claim nothing about
  // removals, rather than blocking the vote.
  //
  // Read through an ORG-CHAIN rpc, not the shared service — that factory's provider
  // is bound to the home chain, so an org contract on another chain reads back
  // data="0x". Public RPCs also rate-limit browsers, hence the fallback list.
  useEffect(() => {
    let alive = true;
    setCurrent(null);
    (async () => {
      try {
        const network = getNetworkByChainId(orgChainId);
        if (!zkEmailInvitesAddress || !network) return;
        const rpcs = [network.rpcUrl, ...(FALLBACK_RPCS[orgChainId] || [])].filter(Boolean);
        const active = await readCommitment(rpcs, zkEmailInvitesAddress);
        if (!alive) return;

        if (!active?.root || active.root === ZERO) {
          setCurrent([]); // nothing live yet — every invite here is new
          return;
        }
        if (!active.cid || active.cid === ZERO) return;

        const liveDoc = await safeFetchFromIpfs(bytes32ToIpfsCid(active.cid));
        if (!alive || !liveDoc) return;
        // Same binding on the live side: an unverified doc would misreport removals.
        assertRootMatches(liveDoc, active.root);
        setCurrent(readInvites(liveDoc));
      } catch { /* leave current null — no comparison shown */ }
    })();
    return () => { alive = false; };
  }, [attempt, zkEmailInvitesAddress, orgChainId, safeFetchFromIpfs, bytes32ToIpfsCid]);

  const diff = useMemo(
    () => (state === 'ready' ? diffInvites(invites, current) : null),
    [state, invites, current],
  );

  // Feed the readable flag plus the plain-language title and description back into
  // the form, so the proposal members see is written from the real list, not a hash.
  //
  // ONE callback, carrying all three. The parent merges into form state by spreading
  // a captured `values`, so two calls in the same tick each start from the same stale
  // object and the second silently erases the first. Reporting them separately wiped
  // the readable flag and the template's own guard then blocked submit.
  //
  // Guard on the payload actually changing, too: each report re-renders us with fresh
  // callback identities and re-runs this effect, so an unguarded call is an infinite
  // loop rather than a wasted render.
  const reportedRef = useRef('');
  useEffect(() => {
    const readable = state === 'ready';
    const summary = readable ? summarizeProposal(diff, invites, ctx) : '';
    const signature = `${readable}|${summary}`;
    if (signature === reportedRef.current) return;
    reportedRef.current = signature;
    onReport?.({
      readable,
      summary,
      details: readable ? describeProposal(diff, invites, ctx) : '',
    });
  }, [state, diff, invites, onReport, ctx]);

  if (!cid || cid === ZERO) {
    return (
      <Box bg="gray.50" p={3} borderRadius="md">
        <Text fontSize="sm" color="var(--commons-ink)">
          This proposal needs a saved invitation list.
        </Text>
        <Text fontSize="xs" color="var(--commons-muted)" mt={1}>
          Save your list under “Who can join by email” in Settings, then start the vote there.
        </Text>
      </Box>
    );
  }

  if (state === 'loading' || state === 'idle') {
    return (
      <Box bg="gray.50" p={3} borderRadius="md">
        <HStack spacing={3}>
          <Spinner size="sm" color="var(--commons-violet)" />
          <Text fontSize="sm" color="var(--commons-muted)">Loading the list this vote would approve…</Text>
        </HStack>
      </Box>
    );
  }

  if (state === 'error') {
    return (
      <Box role="alert" p={3} bg="red.50" borderRadius="md">
        <HStack align="start" spacing={3}>
          <Icon as={FiAlertTriangle} color="red.700" mt="2px" />
          <Box>
            <Text fontSize="sm" color="red.800" fontWeight="600">
              We couldn’t load the list this vote would approve.
            </Text>
            <Text fontSize="xs" color="var(--commons-muted)" mt={1}>
              Don’t approve it until you can read it.
            </Text>
            <Button
              mt={3} size="xs" variant="outline" colorScheme="red"
              leftIcon={<Icon as={FiRefreshCw} />}
              onClick={() => setAttempt((n) => n + 1)}
            >
              Try again
            </Button>
          </Box>
        </HStack>
      </Box>
    );
  }

  const total = invites.length;
  const showComparison = diff && !diff.isFirstList;
  const keptCount = diff?.kept?.length || 0;

  return (
    <Box>
      <Text fontWeight="600" fontSize="sm">Proposed invitations ({total})</Text>
      {showComparison && (
        <Text fontSize="sm" color="var(--commons-muted)">This replaces the current list.</Text>
      )}

      {showComparison ? (
        <>
          <Band label="New" tone="green" invites={diff.added} ctx={ctx} />
          <Band
            label="Losing their invite" tone="rose" invites={diff.removed} ctx={ctx}
            note="They keep any role they already claimed. They just can’t use their invite again."
          />
          <Band label="Different roles" tone="purple" invites={diff.changed} ctx={ctx} />
          {keptCount > 0 && (
            <Box mt={4}>
              <HStack justify="space-between">
                <Text fontWeight="600" fontSize="sm" color="var(--commons-muted)">Staying ({keptCount})</Text>
                <Button size="sm" variant="link" minH="36px" aria-expanded={showKept} color="var(--commons-link)" onClick={() => setShowKept((v) => !v)}>
                  {showKept ? 'Hide' : 'Show all'}
                </Button>
              </HStack>
              {showKept ? (
                <Box mt={1}>
                  {diff.kept.map((i) => (
                    <InviteRow key={inviteKey(i)} invite={i} ctx={ctx} />
                  ))}
                </Box>
              ) : (
                <Text fontSize="xs" color="var(--commons-muted)" mt={1} noOfLines={1}>
                  {diff.kept.slice(0, 2).map(describeWho).join(', ')}
                  {keptCount > 2 ? ` and ${keptCount - 2} more` : ''}
                </Text>
              )}
            </Box>
          )}
          {!diff.added.length && !diff.removed.length && !diff.changed.length && (
            <Text fontSize="sm" color="var(--commons-muted)" mt={3}>
              Nothing changes. This list is the same as the one already in use.
            </Text>
          )}
        </>
      ) : (
        <Box mt={3}>
          {invites.map((i) => (
            <InviteRow key={inviteKey(i)} invite={i} ctx={ctx} />
          ))}
          {!invites.length && (
            <Text fontSize="sm" color="var(--commons-muted)">This list is empty. Nobody could join with it.</Text>
          )}
        </Box>
      )}

      <Divider my={3} borderColor="var(--commons-line)" />
      <Button size="sm" variant="link" minH="36px" aria-expanded={showDetails} color="var(--commons-link)" onClick={() => setShowDetails((v) => !v)}>
        {showDetails ? 'Hide the details' : 'Check the details'}
      </Button>
      {showDetails && (
        <VStack align="stretch" spacing={1} mt={2}>
          <Text fontSize="xs" color="var(--commons-muted)">
            These go with the vote so the list can’t be swapped after it passes.
          </Text>
          <Text fontSize="xs" fontFamily="mono" color="var(--commons-muted)" wordBreak="break-all">
            Fingerprint of this list  {root || '—'}
          </Text>
          <Text fontSize="xs" fontFamily="mono" color="var(--commons-muted)" wordBreak="break-all">
            Stored copy  {cid}
          </Text>
        </VStack>
      )}
    </Box>
  );
}

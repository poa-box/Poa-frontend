import { useAccount, useSwitchChain } from '@/context/WalletContext';
/**
 * EmailAllowlistEditor — "Who can join by email", the admin half of email invites.
 *
 * Two deliberate acts, and admins reliably conflate them, so the UI is built around
 * making the difference unmissable:
 *
 *   1. SAVE (here). Build the list — whole domains or single addresses, each granting
 *      roles — upload the JSON to IPFS, and record `{ cid, root }` in the org metadata
 *      via `updateOrgMetaAsAdmin`. Same non-clobbering pattern as OrgMetadataEditor
 *      (re-fetch the full metadata, merge one field). No vote. Nothing goes live.
 *   2. APPROVE (the voting page). The group votes on the saved list. Only a passing
 *      vote writes the root the contract verifies. "Ask the group to approve" hands
 *      the saved list to the `email-invites` proposal template via a deep link.
 *
 * Saving always builds a WHOLE replacement list, so the editor prefills with whatever
 * is live today — dropping a row is a revocation, and it has to be an authored act
 * rather than an accident of starting from an empty form.
 *
 * VOCABULARY: nothing user-facing says allowlist, merkle, root, CID, stage, or
 * activate. The hashes exist, but they are derived from the saved list and live behind
 * "Check the details" — a person should never read one to use this feature.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  Checkbox,
  CheckboxGroup,
  Collapse,
  Flex,
  HStack,
  IconButton,
  Input,
  Select,
  Stack,
  Tag,
  Text,
  VStack,
  useToast,
} from '@chakra-ui/react';
import { CloseIcon } from '@chakra-ui/icons';
import { useQuery } from '@apollo/client';
import { useIPFScontext } from '@/context/ipfsContext';
import { useWeb3Services, useTransactionWithNotification } from '@/hooks/useWeb3Services';
import { usePOContext } from '@/context/POContext';
import { useOrgStructure } from '@/hooks/useOrgStructure';
import { useAuth } from '@/context/authState';
import { ipfsCidToBytes32 } from '@/services/web3/utils/encoding';
import { executeCoreIntent } from '@/services/web3/core/coreIntent';
import { ORG_INFRASTRUCTURE_QUERY, ORG_METADATA_QUERY, prepareOrganizationMetadataUpdate } from '@/lib/organization/metadataUpdate';
import { useOrganizationWriteScope } from '@/lib/organization/useOrganizationWriteScope';
import { replaceInviteRows, verifiedInviteRows } from '@/lib/accessV2/roleEmailAllowlist';
import { verifyAllowlistDocument } from '@poa-box/core/email/allowlist';
import { RefreshEvent } from '@/context/RefreshContext';
import { describeWho, inviteKey, inviteRoleNames } from '@/lib/zkemail/inviteDisplay';
import { getClient } from '@/util/apolloClient';
import { inviteEditorState, normalizeInviteInput } from '@/lib/zkemail/inviteEditorState';
import { getSubgraphUrl, getNetworkByChainId } from '@/config/networks';
import { SettingsGuide } from '@/components/settings/SettingsGuide';
import styles from '@/components/settings/Settings.module.css';

export function StatusPlate({ state, hasLive, onPropose }) {
  const messages = {
    loading: ['Checking invitation status', 'Loading the current invite list before you can edit it.'],
    error: ['Current list unavailable', 'Your edits are still here. Load the current list before making changes.'],
    draft: ['Unsaved changes', 'Save this replacement list, then ask the group to approve it.'],
    saved: ['Saved, ready for a proposal', hasLive
      ? 'This saved list is not in use. The current invitations remain in use until a replacement is approved and carried out.'
      : 'This saved list is not in use. Create a proposal, then the group must approve it and carry out the change.'],
    active: ['In use', 'The published list is in use. People still need to meet the joining requirements for their roles.'],
    'status-unavailable': ['Invitation status unavailable', 'The list is loaded, but we cannot confirm which invitations are in use. Retry to check before proposing.'],
    empty: ['Build your list', 'Add an email address or domain and choose which roles to offer.'],
  };
  const [title, description] = messages[state];
  const unavailable = state === 'error' || state === 'status-unavailable';
  return <Box role="status" borderRadius="lg" bg={unavailable ? '#fff5e8' : state === 'active' ? '#e7f8f1' : '#f5f7fb'} p={4}>
    <Stack spacing={3}>
      <Box>
        <Text fontWeight="600">{title}</Text>
        <Text fontSize="sm" color="var(--commons-muted)" mt={1}>{description}</Text>
      </Box>
      {onPropose && (
        <Button color="white" bg="var(--commons-violet)" _hover={{ bg: '#4c2687' }} alignSelf="start" onClick={onPropose}>
          Ask the group to approve
        </Button>
      )}
    </Stack>
  </Box>;
}

/** One line of the list. Hairline-ruled, not a card — the list reads as a document. */
function InviteRow({ entry, roleCtx, onRemove, isDisabled }) {
  // Shared with the voting surface. Matches hat ids numerically, because a saved
  // document stores them as 0x-hex while POContext hands back decimal strings —
  // a string compare silently rendered every row with no role at all.
  const names = inviteRoleNames(entry, roleCtx);
  return (
    <HStack
      justify="space-between"
      align="center"
      py={2.5}
      spacing={3}
      borderTop="1px solid"
      borderColor="warmGray.200"
      role="group"
    >
      <HStack spacing={2} flexWrap="wrap" flex="1" minW={0}>
        <Text fontSize="sm" color="warmGray.900" wordBreak="break-word">
          {entry.type === 'domain' ? (
            <>
              <Text as="span" color="warmGray.600">Anyone at </Text>
              <Text as="span" fontWeight="600">{entry.identifier}</Text>
            </>
          ) : describeWho(entry)}
        </Text>
        {names.map((n) => (
          <Tag key={n} size="sm" borderRadius="full" bg="warmGray.100" color="warmGray.700" fontSize="11px">
            {n}
          </Tag>
        ))}
      </HStack>
      <IconButton
        aria-label={`Remove ${describeWho(entry)}`}
        icon={<CloseIcon boxSize={2.5} />}
        size="xs"
        variant="ghost"
        color="warmGray.600"
        opacity={1}
        _groupHover={{ opacity: 1 }}
        _focusVisible={{ opacity: 1 }}
        onClick={onRemove}
        isDisabled={isDisabled}
      />
    </HStack>
  );
}

/**
 * Order-insensitive fingerprint of a list, for telling edited from saved.
 *
 * Hat ids must be normalized: a saved document stores them as '0x'-hex while rows
 * added in the composer carry decimal strings. Comparing the raw strings made
 * "remove a prefilled row and add it back" look like a permanent edit, which pinned
 * the plate to "Not saved yet" and hid the "Ask the group to approve" button.
 */
const normalizeHat = (h) => { try { return BigInt(h).toString(); } catch { return String(h); } };
const signature = (list) => JSON.stringify(
  (list || [])
    .map((e) => `${inviteKey(e)}:${(e.hatIds || []).map(normalizeHat).sort().join(',')}`)
    .sort(),
);

const ZERO_ROOT = '0x0000000000000000000000000000000000000000000000000000000000000000';

function EmailAllowlistForm({ orgId, orgChainId, currentName }) {
  const toast = useToast();
  const { addToIpfs, safeFetchFromIpfs, bytes32ToIpfsCid } = useIPFScontext();
  const router = useRouter();
  const { factory, txManager, isReady, zkEmailInvites } = useWeb3Services();
  const { executeWithNotification } = useTransactionWithNotification();
  const { isPasskeyUser, accountAddress } = useAuth();
  const captureScope = useOrganizationWriteScope({ orgId, chainId: orgChainId, account: accountAddress, factory, txManager });
  const { roleHatIds, roleNames, zkEmailInvitesAddress } = usePOContext();
  const { chain: connectedChain } = useAccount();
  const { switchChainAsync } = useSwitchChain();

  // `defaultEligible` roles are open to everyone. QuickJoin rejects claiming an open
  // hat (POP #185, H-03), so an invite pointing at one can never be redeemed — surface
  // that here rather than letting invitees discover it after a 30-second proof.
  const { roles: structureRoles } = useOrgStructure();
  const openHatIds = useMemo(
    () => new Set((structureRoles || []).filter((r) => r.openKnown && r.isOpen).map((r) => normalizeHat(r.hatId))),
    [structureRoles],
  );

  const roles = useMemo(
    () =>
      (roleHatIds || []).map((hatId, index) => ({
        hatId: String(hatId),
        index,
        name: roleNames?.[hatId] || roleNames?.[String(hatId)] || `Role ${index + 1}`,
        isOpen: openHatIds.has(normalizeHat(hatId)),
        joinKnown: structureRoles?.some(role => normalizeHat(role.hatId) === normalizeHat(hatId) && role.openKnown && role.vouchingKnown),
      })),
    [roleHatIds, roleNames, openHatIds, structureRoles],
  );

  const roleCtx = useMemo(() => ({ roleHatIds, roleNames }), [roleHatIds, roleNames]);

  const orgSubgraphUrl = orgChainId ? getSubgraphUrl(orgChainId) : null;
  const orgClient = useMemo(() => getClient(orgSubgraphUrl), [orgSubgraphUrl]);
  const { data: infraData } = useQuery(ORG_INFRASTRUCTURE_QUERY, { client: orgClient, skip: !orgSubgraphUrl });
  const orgRegistryAddress = infraData?.poaManagerContracts?.[0]?.orgRegistryProxy || null;

  // The org's current metadata hash — used to re-fetch + preserve all metadata when staging, and to
  // read the currently-staged allowlist for status display.
  const { data: orgData, loading: orgLoading, error: orgError, refetch: refetchMetadata } = useQuery(ORG_METADATA_QUERY, {
    client: orgClient,
    variables: { id: orgId },
    skip: !orgSubgraphUrl || !orgId,
  });
  const metadataHash = orgData?.organization?.metadataHash || null;
  const [retryVersion, setRetryVersion] = useState(0);
  const [staged, setStaged] = useState(null);
  const [stagedLoading, setStagedLoading] = useState(true);
  const [listError, setListError] = useState(null);
  const [verifiedSource, setVerifiedSource] = useState(null);
  useEffect(() => {
    let alive = true;
    setStagedLoading(true);
    (async () => {
      if (orgLoading) return;
      try {
        if (orgError || orgData?.organization?.id?.toLowerCase() !== orgId?.toLowerCase()
          || !Object.prototype.hasOwnProperty.call(orgData?.organization || {}, 'metadataHash')
          || (orgData.organization.metadataHash !== null && typeof orgData.organization.metadataHash !== 'string')) {
          throw new Error('Could not read your group’s current details. Please reload before saving.');
        }
        let meta = {};
        if (metadataHash && !/^0x0+$/i.test(metadataHash)) {
          meta = await safeFetchFromIpfs(bytes32ToIpfsCid(metadataHash));
          if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error('Could not read your group’s saved details.');
        }
        if (alive) {
          if (meta.zkEmailAllowlist && (typeof meta.zkEmailAllowlist.cid !== 'string'
            || !meta.zkEmailAllowlist.cid || !/^0x[0-9a-f]{64}$/i.test(meta.zkEmailAllowlist.root || ''))) {
            throw new Error('Could not read your group’s saved invite list.');
          }
          setStaged(meta.zkEmailAllowlist || null);
          setStagedLoading(false);
        }
      } catch (error) {
        if (alive) { setListError(error.message); setStagedLoading(false); }
      }
    })();
    return () => { alive = false; };
  }, [orgId, orgChainId, metadataHash, orgLoading, orgError, orgData, safeFetchFromIpfs, bytes32ToIpfsCid, retryVersion]);

  // entries: [{ type:'domain'|'email', identifier:string, hatIds:string[] }]
  const [entries, setEntries] = useState([]);
  const [draftType, setDraftType] = useState('domain');
  const [draftId, setDraftId] = useState('');
  const [draftHats, setDraftHats] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [active, setActive] = useState(null);
  const activeRoot = active?.root || null;
  const [liveStatus, setLiveStatus] = useState('loading');
  const prefilledRef = useRef(false);
  const [verifiedKey, setVerifiedKey] = useState(null);
  const sourceKey = staged?.cid ? `${staged.cid}:${staged.root}` : `live:${activeRoot}`;
  const draftSnapshot = useRef(null);
  // Signature of the list as it was loaded, so we can tell "edited" from "saved".
  const [baseline, setBaseline] = useState(null);
  draftSnapshot.current = { entries, baseline };

  useEffect(() => {
    prefilledRef.current = false;
    setEntries([]);
    setBaseline(null);
    setVerifiedSource(null);
    setListError(null);
    setActive(null);
    setLiveStatus('loading');
    setSubmitting(false);
    setDraftId('');
    setDraftHats([]);
  }, [orgId, orgChainId]);

  useEffect(() => { setSubmitting(false); }, [orgId, orgChainId, accountAddress, factory, txManager]);

  // Read the live root, so the plate can tell "in use" from "waiting on the group".
  useEffect(() => {
    let alive = true;
    setActive(null);
    setLiveStatus('loading');
    (async () => {
      if (!zkEmailInvitesAddress) {
        if (alive) { setActive({ root: ZERO_ROOT }); setLiveStatus('known'); }
        return;
      }
      if (!zkEmailInvites) return;
      try {
        const { root, cid } = await zkEmailInvites.getActiveAllowlist(zkEmailInvitesAddress);
        if (!/^0x[0-9a-f]{64}$/i.test(root || '')) throw new Error('Current invite status unavailable');
        if (alive) { setActive({ root, cid }); setLiveStatus('known'); }
      } catch (_) {
        if (alive) setLiveStatus('unavailable');
      }
    })();
    return () => { alive = false; };
  }, [zkEmailInvites, zkEmailInvitesAddress, retryVersion]);

  // A positive saved/live list must be read and verified before a replacement
  // can be authored. A failed prefill never becomes an empty baseline.
  useEffect(() => {
    let alive = true;
    (async () => {
      if ((prefilledRef.current && verifiedKey === sourceKey) || stagedLoading || listError) return;
      try {
        let source = staged?.cid ? { cid: staged.cid, root: staged.root } : null;
        if (!source && zkEmailInvitesAddress) {
          // Reuse the same verified read as the status message. Fetching the
          // active list twice can give the editor and status different versions.
          if (!zkEmailInvites || liveStatus === 'loading') return;
          if (!active || typeof active.cid !== 'string') {
            throw new Error('Could not read the current invite list. Please reload before saving.');
          }
          if (active.root !== ZERO_ROOT) source = { cid: bytes32ToIpfsCid(active.cid), root: active.root };
        }
        const verified = source
          ? verifyAllowlistDocument(await safeFetchFromIpfs(source.cid), { orgId, root: source.root }) : null;
        if (!alive) return;
        const current = verified ? verifiedInviteRows(verified) : [];
        prefilledRef.current = true;
        setVerifiedSource(verified);
        const snapshot = draftSnapshot.current;
        if (snapshot.baseline === null || signature(snapshot.entries) === snapshot.baseline) setEntries(current);
        setVerifiedKey(sourceKey);
        setBaseline(signature(current));
      } catch (error) {
        if (alive) setListError(error.message || 'Could not read the invite list. Please reload before saving.');
      }
    })();
    return () => { alive = false; };
  }, [orgId, orgChainId, staged, stagedLoading, listError, zkEmailInvites, zkEmailInvitesAddress, safeFetchFromIpfs, bytes32ToIpfsCid, sourceKey, verifiedKey, active, liveStatus]);

  const addEntry = () => {
    if (!editor.canEdit || submitting) return;
    const id = normalizeInviteInput(draftType, draftId);
    if (draftType === 'domain' && !id) {
      return toast({ title: 'Enter a valid domain, like acme.com', status: 'error', duration: 3000 });
    }
    if (draftType === 'email' && !id) {
      return toast({ title: 'Enter a valid email address', status: 'error', duration: 3000 });
    }
    if (draftHats.some(id => !roles.find(role => role.hatId === id)?.joinKnown)) return toast({ title: 'Joining rules are still loading', status: 'info' });
    if (!draftHats.length) return toast({ title: 'Pick at least one role', status: 'error', duration: 3000 });
    if (entries.some((e) => e.type === draftType && e.identifier === id)) {
      return toast({ title: 'That’s already on the list', status: 'warning', duration: 2000 });
    }
    setEntries((prev) => [...prev, { type: draftType, identifier: id, hatIds: draftHats }]);
    setDraftId('');
    setDraftHats([]);
  };

  const removeEntry = (i) => !submitting && editor.canEdit && setEntries((prev) => prev.filter((_, idx) => idx !== i));

  const stage = async () => {
    const scope = captureScope();
    if (!editor.canSave) return toast({ title: 'Please reload the current list before saving', status: 'error' });
    if (!entries.length) return toast({ title: 'Add at least one person or domain', status: 'error', duration: 3000 });
    if (!isReady || !factory) return toast({ title: 'Your account is still loading', status: 'error', duration: 3000 });
    if (!orgRegistryAddress) return toast({ title: 'Couldn’t load organization settings. Try again.', status: 'error' });
    setSubmitting(true);
    try {
      if (entries.some(entry => entry.hatIds.some(id => !roles.some(role => normalizeHat(role.hatId) === normalizeHat(id) && role.joinKnown)))) {
        throw new Error('Joining rules are still loading. Check the roles before saving.');
      }
      if (entries.some(entry => entry.hatIds.some(id => openHatIds.has(normalizeHat(id))))) throw new Error('Choose a role that requires an invitation.');
      // 1. Build the allowlist + its merkle tree, roleIndexes resolved for display.
      const withIdx = entries.map((e) => ({
        ...e,
        roleIndexes: e.hatIds.map((h) => roles.find((r) => r.hatId === h)?.index).filter((x) => x !== undefined),
      }));
      if (withIdx.some(entry => entry.hatIds.some(id => !roles.some(role => normalizeHat(role.hatId) === normalizeHat(id))))) {
        throw new Error('An invite refers to a role that is no longer available. Remove it before saving.');
      }
      const { doc, json, root } = replaceInviteRows({ orgId, entries: withIdx, verifiedSource });
      const nextVerified = verifyAllowlistDocument(doc, { orgId, root });
      const nextRows = verifiedInviteRows(nextVerified);
      scope.assertCurrent();

      // 2. Upload the allowlist file.
      const alRes = await addToIpfs(json);
      if (!alRes?.path) throw new Error('Couldn’t save the list. Please try again.');

      scope.assertCurrent();
      const { intent } = await prepareOrganizationMetadataUpdate({
        client: orgClient, orgId, orgRegistryAddress,
        updates: { zkEmailAllowlist: { cid: alRes.path, root, entryCount: entries.length } },
        fetchMetadata: safeFetchFromIpfs, uploadMetadata: addToIpfs, assertCurrent: scope.assertCurrent,
      });

      if (!isPasskeyUser && orgChainId && connectedChain?.id !== orgChainId) {
        toast({ title: `Switching to ${getNetworkByChainId(orgChainId)?.name || 'the org network'}…`, status: 'info' });
        await switchChainAsync({ chainId: orgChainId });
      }

      scope.assertCurrent();
      const result = await executeWithNotification(
        () => {
          scope.assertCurrent();
          return executeCoreIntent(factory, txManager, intent);
        },
        {
          pendingMessage: 'Saving the list…',
          successMessage: 'List saved. Ask the group to approve it to turn it on.',
          errorMessage: 'Couldn’t save the list',
          refreshEvent: RefreshEvent.METADATA_UPDATED,
        },
      );
      if (!result?.success || !scope.isCurrent()) return;
      // Reflect the save immediately. `staged` is driven by a subgraph query that
      // lags the tx by seconds, so without this the plate says "Not set up" and the
      // "Ask the group to approve" button never appears after a first save.
      setStaged({ cid: alRes.path, root, entryCount: entries.length });
      setVerifiedKey(`${alRes.path}:${root}`);
      setVerifiedSource(nextVerified);
      setEntries(nextRows);
      setBaseline(signature(nextRows));
    } catch (e) {
      if (!scope.isCurrent()) return;
      toast({ title: 'Error', description: e.message || String(e), status: 'error', duration: 5000 });
    } finally {
      if (scope.isCurrent()) setSubmitting(false);
    }
  };

  const isDirty = baseline !== null && signature(entries) !== baseline;
  const editor = inviteEditorState({ baseline: stagedLoading || verifiedKey !== sourceKey ? null : baseline, error: listError, dirty: isDirty, staged,
    activeRoot, liveStatus, canWrite: Boolean(isReady && accountAddress) });

  const retry = async () => {
    setListError(null);
    setStagedLoading(true);
    setLiveStatus('loading');
    try { await refetchMetadata(); } catch (_) { /* effect reports the read failure */ }
    setRetryVersion(value => value + 1);
  };

  const goToVote = () => {
    if (!editor.canPropose) return;
    return router.push(`/voting/?${new URLSearchParams({
      org: currentName || '', propose: 'email-invites',
      prefill_root: staged.root, prefill_cid: ipfsCidToBytes32(staged.cid),
    })}`);
  };

  const openRoles = [...draftHats, ...entries.flatMap((e) => e.hatIds || [])]
    .some((h) => openHatIds.has(normalizeHat(h)));

  return (
    <div className={styles.columns}>
      <VStack align="stretch" spacing={5}>
        <Box>
          <h2>Who can join by email</h2>
          <Text mt={2} color="var(--commons-muted)" fontSize="sm">
            Invite people to apply for roles by verifying an email address.
          </Text>
        </Box>
        <StatusPlate state={editor.state} hasLive={editor.hasLive} onPropose={editor.canPropose ? goToVote : null} />
        {(['error', 'status-unavailable'].includes(editor.state)) && (
          <Button variant="outline" alignSelf="start" onClick={retry}>Retry loading invitations</Button>
        )}
        <Box>
          {entries.length > 0 && (
            <Box>
              <Text fontWeight="600" fontSize="sm" mb={2}>Invitation list ({entries.length})</Text>
              {entries.map((e, i) => (
                <InviteRow
                  key={inviteKey(e)}
                  entry={e}
                  roleCtx={roleCtx}
                  isDisabled={!editor.canEdit || submitting}
                  onRemove={() => removeEntry(i)}
                />
              ))}
            </Box>
          )}
          <div hidden={editor.state === 'error' || editor.state === 'loading'}>
            <Box as="fieldset" className={styles.composer} disabled={!editor.canEdit || submitting}
              borderTop={entries.length ? '1px solid' : undefined} borderColor="var(--commons-line)" pt={entries.length ? 4 : 0}>
              <Text className={styles.fieldLabel}>Who to invite</Text>
              <Stack direction={{ base: 'column', lg: 'row' }} spacing={2} align={{ lg: 'center' }}>
                <Select
                  size="sm" w={{ lg: '14rem' }} borderRadius="lg" flexShrink={0}
                  aria-label="Invitation type"
                  value={draftType}
                  onChange={(e) => setDraftType(e.target.value)}
                >
                  <option value="domain">Everyone at a domain</option>
                  <option value="email">One person</option>
                </Select>
                <Input
                  size="sm" borderRadius="lg"
                  placeholder={draftType === 'domain' ? 'acme.com' : 'alice@acme.com'}
                  aria-label={draftType === 'domain' ? 'Email domain' : 'Email address'}
                  value={draftId}
                  onChange={(e) => setDraftId(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addEntry(); } }}
                />
              </Stack>
              {draftType === 'domain' && (
                <Text fontSize="xs" color="warmGray.600" mt={1}>
                  Anyone who verifies an address at this domain can use the invitation.
                </Text>
              )}

              <Text fontSize="sm" color="warmGray.600" mt={3} mb={1}>
                Roles to offer
              </Text>
              <CheckboxGroup value={draftHats} onChange={(v) => setDraftHats(v.map(String))}>
                <Flex gap={3} wrap="wrap" role="group" aria-label="Invitation roles">
                  {roles.map((r) => (
                    <Checkbox key={r.hatId} value={r.hatId} size="sm" isDisabled={!r.joinKnown || r.isOpen}>
                      {r.name}{!r.joinKnown && ' (checking joining rules)'}
                      {r.isOpen && (
                        <Text as="span" fontSize="xs" color="coral.700" ml={1}>
                          (already open to everyone)
                        </Text>
                      )}
                    </Checkbox>
                  ))}
                </Flex>
              </CheckboxGroup>

              {openRoles && (
                <Alert status="warning" mt={3} borderRadius="lg" fontSize="sm">
                  <AlertIcon />
                  <Box>
                    That role is already open to everyone. Choose a role that requires an invitation.
                  </Box>
                </Alert>
              )}

              <Button mt={3} variant="outline" color="var(--commons-link)" borderRadius="lg" onClick={addEntry}>
                Add to the list
              </Button>
            </Box>
            <div className={styles.save}>
              <p>Publishing replaces the entire list. People removed lose their invitation but keep roles they already claimed.</p>
              <Button color="white" bg="var(--commons-violet)" _hover={{ bg: '#4c2687' }}
                onClick={stage} isLoading={submitting} loadingText="Saving…"
                isDisabled={submitting || entries.length === 0 || !editor.canSave}>
                Save the list
              </Button>
            </div>
          </div>
          {staged?.cid && (
            <Box mt={4}>
              <Button
                size="sm" variant="link" color="var(--commons-link)"
                aria-expanded={showDetails}
                onClick={() => setShowDetails((v) => !v)}
              >
                {showDetails ? 'Hide the details' : 'Check the details'}
              </Button>
              <Collapse in={showDetails} animateOpacity>
                <VStack align="stretch" spacing={1} mt={2}>
                  <Text fontSize="xs" color="warmGray.600">
                    These go with the vote so the list can’t be swapped after it passes.
                  </Text>
                  <Text fontSize="xs" fontFamily="mono" color="warmGray.600" wordBreak="break-all">
                    Fingerprint of this list  {staged.root}
                  </Text>
                  <Text fontSize="xs" fontFamily="mono" color="warmGray.600" wordBreak="break-all">
                    Stored copy  {staged.cid}
                  </Text>
                </VStack>
              </Collapse>
            </Box>
          )}
        </Box>
      </VStack>
      <SettingsGuide title="How invites work">
        <ol className={styles.instructions}>
          <li><strong>Save the list.</strong> This prepares the changes for a vote. Current invitations stay as they are.</li>
          <li><strong>Submit a proposal.</strong> Open the proposal in Voting, review the list and submit it for members to decide.</li>
          <li><strong>Publish the approved list.</strong> Follow the vote in Voting. Invitations work once the decision takes effect.</li>
        </ol>
      </SettingsGuide>
    </div>
  );
}

export default function EmailAllowlistEditor(props) {
  const { accountAddress } = useAuth();
  return <EmailAllowlistForm key={`${props.orgId}:${props.orgChainId}:${accountAddress?.toLowerCase() || ''}`} {...props} />;
}

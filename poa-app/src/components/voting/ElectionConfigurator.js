import { ACTION_REASON } from '@poa-box/core/authority/lifecycle';
/**
 * ElectionConfigurator
 * Template-style election configuration component with guided flow.
 * Select Role -> Select Incumbents at Stake -> Add candidates -> Preview.
 *
 * Key concept: a hat (e.g. "Executive") may be held by many people with
 * different actual roles (VP, Treasurer, etc.). The user picks which specific
 * incumbent(s) will lose the hat if they don't win the election — not all
 * holders automatically.
 */

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  VStack,
  HStack,
  Box,
  Text,
  Button,
  Input,
  SimpleGrid,
  Alert,
  AlertIcon,
  Badge,
  Icon,
  IconButton,
  InputGroup,
  InputLeftElement,
  Checkbox,
  Select,
  Spinner,
} from '@chakra-ui/react';
import {
  FiChevronRight,
  FiRepeat,
  FiSearch,
  FiUserPlus,
} from 'react-icons/fi';
import { AddIcon, DeleteIcon } from '@chakra-ui/icons';
import { utils, constants as ethersConstants } from 'ethers';
import { commonsChoiceGroupStyles } from '@/components/shared/commonsDialog';
import { applyAutoCopy } from '@/components/voting/create/autoCopy';
import { usePOContext } from '@/context/POContext';

/**
 * Derive current holders of a hat from leaderboard data
 */
function getCurrentHolders(hatId, leaderboardData) {
  if (!hatId || !leaderboardData) return [];
  const hatIdStr = String(hatId);
  return leaderboardData
    .filter(user => user.hatIds.map(String).includes(hatIdStr))
    .map(user => ({ address: user.address, name: user.name }));
}

import { ELECTION_TITLE_PREFIX as TITLE_PREFIX, ELECTION_DESCRIPTION_PREFIX as DESCRIPTION_PREFIX } from '@/lib/voting/proposalDefaults';
export { TITLE_PREFIX, DESCRIPTION_PREFIX };

/**
 * Build the auto-generated description from candidate names.
 * Uses Oxford-comma prose: "alice", "alice and bob", "alice, bob, and charlie".
 */
function buildElectionDescription(candidates) {
  const names = (candidates || [])
    .map(c => c?.name?.trim())
    .filter(Boolean);
  if (names.length === 0) return '';
  if (names.length === 1) return `${DESCRIPTION_PREFIX}${names[0]}`;
  if (names.length === 2) return `${DESCRIPTION_PREFIX}${names[0]} and ${names[1]}`;
  const head = names.slice(0, -1).join(', ');
  return `${DESCRIPTION_PREFIX}${head}, and ${names[names.length - 1]}`;
}

/**
 * Stable identity for a holder list, so we can tell a real membership change
 * from a fresh array carrying the same people.
 */
function holderAddressKey(holders) {
  return (holders || [])
    .map(h => String(h.address).toLowerCase())
    .sort()
    .join(',');
}

/**
 * Role card for step 1 selection
 */
const RoleCard = ({ role, holderCount, holderNames, holdersKnown = true, onClick }) => (
  <HStack
    as="button" type="button" textAlign="left" px={2} py={3} minH="48px"
    borderBottom="1px solid" borderColor="var(--commons-line)" onClick={onClick}
    _hover={{ bg: 'blue.50' }}
  >
    <Box as="span" minW={0} flex={1}>
      <Text as="span" display="block" fontSize="sm" fontWeight="600">{role.name}</Text>
      {holdersKnown && (
        <Text as="span" fontSize="13px" color="var(--commons-muted)">
          {holderCount === 0 ? 'Nobody holds it yet'
            : holderCount === 1 ? 'Held by ' + holderNames[0] : holderCount + ' people hold it'}
        </Text>
      )}
    </Box>
    <Icon as={FiChevronRight} color="var(--commons-link)" aria-hidden />
  </HStack>
);

/**
 * Main ElectionConfigurator component
 */
const EMPTY_HOLDERS = [];

const ElectionConfigurator = ({
  proposal,
  onChange,
  allRoles = [],
  leaderboardData = [],
  // ACCESS V2 — who holds a role. On a migrated org the roster comes from the MembershipAuthority
  // (a role created after cutover has no hat, and nobody who joined since holds a hat token), so
  // the modal passes a resolver and this component asks IT instead of deriving from the hat lists
  // in `leaderboardData`. Absent on a legacy org, where every path below is byte-identical.
  resolveHolders = null,
  holdersReady = undefined,
  holdersLoading = false,
  removalPreflights = [],
}) => {
  const [step, setStep] = useState(proposal.electionRoleId ? 2 : 1);
  const [searchQuery, setSearchQuery] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [confirmRoleChange, setConfirmRoleChange] = useState(false);
  // Org data arrives from POContext a beat after the modal opens. Ask POContext
  // directly rather than inferring from "still empty" on a timer: an empty org
  // is genuinely indistinguishable from a slow one, and a timer shows the
  // failure alert to anyone on a slow subgraph while data is still in flight.
  const { poContextLoading } = usePOContext();
  const rolesResolved = allRoles.length > 0;
  const holdersResolved = holdersReady !== undefined ? Boolean(holdersReady) : leaderboardData.length > 0;
  const orgDataLoading = (proposal.electionRoleId && holdersLoading) || (poContextLoading && (!rolesResolved || !holdersResolved));

  // The one place "who holds this role?" is answered — the authority's roster when the modal
  // supplies one, the legacy hat lists otherwise.
  const holdersOf = useCallback(
    (roleId) => (resolveHolders ? resolveHolders(roleId) : getCurrentHolders(roleId, leaderboardData)),
    [resolveHolders, leaderboardData]
  );

  // Holders of the selected hat, re-derived from LIVE leaderboardData rather
  // than trusted from the one-shot snapshot handleRoleSelect took: that click
  // can happen before the org resolves, and a snapshot taken then is empty
  // forever — the incumbent picker would never render and the UI would claim
  // "no one holds this role" while the election revokes nothing.
  const liveHolders = useMemo(
    () => holdersOf(proposal.electionRoleId),
    [proposal.electionRoleId, holdersOf]
  );

  // All holders of the selected hat (for display / selection). The persisted
  // snapshot only covers the window before leaderboardData arrives (e.g. a
  // draft restored straight into step 2).
  const allHolders = holdersResolved ? liveHolders : (proposal.electionCurrentHolders || EMPTY_HOLDERS);

  // Write the live holders back through so the draft, the incumbent picker and
  // the submit-time fall-through all agree with what is on screen.
  useEffect(() => {
    if (!proposal.electionRoleId || !holdersResolved) return;
    if (holderAddressKey(liveHolders) === holderAddressKey(proposal.electionCurrentHolders)) return;
    onChange({ electionCurrentHolders: liveHolders });
  }, [
    proposal.electionRoleId,
    proposal.electionCurrentHolders,
    liveHolders,
    holdersResolved,
    onChange,
  ]);

  // Only the incumbents the user selected to be at stake
  const selectedIncumbents = proposal.electionSelectedIncumbents || EMPTY_HOLDERS;

  // Drop selected incumbents who are no longer holders. The checkbox list is
  // rendered from the live holders, so someone who leaves the role mid-session
  // would otherwise stay selected while being invisible — unremovable, and
  // still landing in the revoke batch at submit. Unlike electionCurrentHolders,
  // this array gets no fresh on-chain override before it is encoded.
  useEffect(() => {
    if (!proposal.electionRoleId || !holdersResolved || selectedIncumbents.length === 0) return;
    const holderSet = new Set(liveHolders.map(h => String(h.address).toLowerCase()));
    const stillHolding = selectedIncumbents.filter(
      h => holderSet.has(String(h.address).toLowerCase())
    );
    if (stillHolding.length !== selectedIncumbents.length) {
      onChange({ electionSelectedIncumbents: stillHolding });
    }
  }, [
    proposal.electionRoleId,
    holdersResolved,
    liveHolders,
    selectedIncumbents,
    onChange,
  ]);

  const candidates = proposal.electionCandidates || [];

  // Selected role name
  const selectedRoleName = useMemo(() => {
    if (!proposal.electionRoleId) return '';
    const role = allRoles.find(r => String(r.hatId) === String(proposal.electionRoleId));
    return role?.name || '';
  }, [proposal.electionRoleId, allRoles]);

  // Members available to add as candidates (exclude already-added)
  const availableMembers = useMemo(() => {
    const addedAddresses = new Set(
      (proposal.electionCandidates || []).map(c => c.address.toLowerCase())
    );
    let members = leaderboardData.filter(
      user => user.hasUsername && !addedAddresses.has(user.address.toLowerCase())
    );

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      members = members.filter(
        user =>
          user.name.toLowerCase().includes(q) ||
          user.address.toLowerCase().includes(q)
      );
    }

    // Sort: selected incumbents first, then other holders, then everyone else
    const incumbentAddresses = new Set(selectedIncumbents.map(h => h.address.toLowerCase()));
    const holderAddresses = new Set(allHolders.map(h => h.address.toLowerCase()));
    members.sort((a, b) => {
      const aScore = incumbentAddresses.has(a.address.toLowerCase()) ? 0
        : holderAddresses.has(a.address.toLowerCase()) ? 1 : 2;
      const bScore = incumbentAddresses.has(b.address.toLowerCase()) ? 0
        : holderAddresses.has(b.address.toLowerCase()) ? 1 : 2;
      return aScore - bScore;
    });

    return members;
  }, [leaderboardData, proposal.electionCandidates, searchQuery, allHolders, selectedIncumbents]);

  // Check if a candidate is a selected incumbent (hat at stake)
  const isSelectedIncumbent = useCallback(
    (address) =>
      selectedIncumbents.some(h => h.address.toLowerCase() === address.toLowerCase()),
    [selectedIncumbents]
  );

  // Check if an address holds the hat at all
  const isCurrentHolder = useCallback(
    (address) =>
      allHolders.some(h => h.address.toLowerCase() === address.toLowerCase()),
    [allHolders]
  );

  // Fallback role options (exclude the elected role)
  const fallbackRoleOptions = useMemo(() => {
    if (!proposal.electionRoleId) return [];
    return allRoles.filter(r => String(r.hatId) !== String(proposal.electionRoleId));
  }, [allRoles, proposal.electionRoleId]);

  // Fallback role display name for preview
  const fallbackRoleName = useMemo(() => {
    if (!proposal.electionFallbackRoleId) return '';
    const role = allRoles.find(r => String(r.hatId) === String(proposal.electionFallbackRoleId));
    return role?.name || '';
  }, [proposal.electionFallbackRoleId, allRoles]);

  // Handle fallback role selection
  const handleFallbackRoleChange = useCallback((e) => {
    const fallbackHatId = e.target.value;
    if (!fallbackHatId) {
      onChange({ electionFallbackRoleId: '', electionFallbackHolders: [] });
      return;
    }
    // Pre-compute which addresses currently hold the fallback hat
    const holders = holdersOf(fallbackHatId);
    const holderAddresses = holders.map(h => h.address);
    onChange({
      electionFallbackRoleId: fallbackHatId,
      electionFallbackHolders: holderAddresses,
    });
  }, [onChange, holdersOf]);

  // Handle role selection (step 1 -> 2)
  const handleRoleSelect = useCallback(
    (role) => {
      const holders = holdersOf(role.hatId);
      const updates = {
        electionRoleId: role.hatId,
        electionCurrentHolders: holders,
        electionSelectedIncumbents: [],
        electionCandidates: [],
        electionFallbackRoleId: '',
        electionFallbackHolders: [],
      };

      // Suggest a title for the new role, and reset the description because the
      // candidate list just reset. applyAutoCopy only touches a field that is
      // empty or still exactly the copy we last generated, so anything the
      // member typed on the details step survives coming Back here.
      Object.assign(
        updates,
        applyAutoCopy(proposal, {
          title: `${TITLE_PREFIX}${role.name}`,
          description: '',
        })
      );

      onChange(updates);
      setStep(2);
      setSearchQuery('');
      setConfirmRoleChange(false);
    },
    [onChange, holdersOf, proposal]
  );

  // Toggle an incumbent's selection (whose hat is at stake)
  const handleToggleIncumbent = useCallback(
    (holder) => {
      const current = proposal.electionSelectedIncumbents || [];
      const isSelected = current.some(
        h => h.address.toLowerCase() === holder.address.toLowerCase()
      );

      const updated = isSelected
        ? current.filter(h => h.address.toLowerCase() !== holder.address.toLowerCase())
        : [...current, { name: holder.name, address: holder.address,
          ...(() => { const row = removalPreflights.find(row => row.account.toLowerCase() === holder.address.toLowerCase());
            return row ? { ban: row.reason === ACTION_REASON.RemovalIneffective, expectedReason: row.reason, expectedSourceSet: row.sourceSet } : {}; })() }];

      onChange({ electionSelectedIncumbents: updated, electionConfirmBans: false });
    },
    [onChange, proposal.electionSelectedIncumbents, removalPreflights]
  );

  // Handle adding a candidate from member list
  const handleAddMember = useCallback(
    (member) => {
      const alreadyAdded = (proposal.electionCandidates || []).some(
        c => c.address.toLowerCase() === member.address.toLowerCase()
      );
      if (alreadyAdded) return;

      const nextCandidates = [
        ...(proposal.electionCandidates || []),
        { name: member.name, address: member.address },
      ];
      const update = {
        electionCandidates: nextCandidates,
        ...applyAutoCopy(proposal, {
          description: buildElectionDescription(nextCandidates),
        }),
      };
      onChange(update);
      setSearchQuery('');
    },
    [onChange, proposal]
  );

  // Handle manual candidate entry
  const handleAddManual = useCallback(() => {
    if (!manualName.trim() || !manualAddress.trim()) return;
    if (!utils.isAddress(manualAddress.trim())) return;
    // Block the zero address — it's a valid hex address but minting a hat to
    // it reverts on-chain. If the user wants an "abstain" option, they should
    // use the "Allow voters to reject all candidates" toggle.
    if (manualAddress.trim() === ethersConstants.AddressZero) return;

    const alreadyAdded = (proposal.electionCandidates || []).some(
      c => c.address.toLowerCase() === manualAddress.trim().toLowerCase()
    );
    if (alreadyAdded) return;

    const nextCandidates = [
      ...(proposal.electionCandidates || []),
      { name: manualName.trim(), address: manualAddress.trim() },
    ];
    const update = {
      electionCandidates: nextCandidates,
      ...applyAutoCopy(proposal, {
        description: buildElectionDescription(nextCandidates),
      }),
    };
    onChange(update);
    setManualName('');
    setManualAddress('');
  }, [manualName, manualAddress, onChange, proposal]);

  // Handle removing a candidate
  const handleRemoveCandidate = useCallback(
    (index) => {
      const nextCandidates = (proposal.electionCandidates || []).filter(
        (_, i) => i !== index
      );
      const update = {
        electionCandidates: nextCandidates,
        ...applyAutoCopy(proposal, {
          description: buildElectionDescription(nextCandidates),
        }),
      };
      onChange(update);
    },
    [onChange, proposal]
  );

  // Everything the member has configured under the current role, in the order
  // it reads on screen. Used to spell out what "Change role" destroys.
  const workAtRisk = useMemo(() => {
    const bits = [];
    if (candidates.length > 0) {
      bits.push(`${candidates.length} candidate${candidates.length === 1 ? '' : 's'}`);
    }
    if (selectedIncumbents.length > 0) {
      bits.push(
        `${selectedIncumbents.length} incumbent${selectedIncumbents.length === 1 ? '' : 's'} at stake`
      );
    }
    if (proposal.electionFallbackRoleId) bits.push('the fallback role');
    return bits;
  }, [candidates.length, selectedIncumbents.length, proposal.electionFallbackRoleId]);

  // Start over with a different role. This is NOT the wizard's Back — it wipes
  // the whole election config, so it is labelled "Change role" and asks first
  // whenever there is anything to lose.
  const handleChangeRole = useCallback(() => {
    if (step !== 2) return;
    setStep(1);
    setConfirmRoleChange(false);
    const updates = {
      electionRoleId: '',
      electionCandidates: [],
      electionCurrentHolders: [],
      electionSelectedIncumbents: [],
      electionFallbackRoleId: '',
      electionFallbackHolders: [],
      electionIncludeNoOneOption: false,
      // Clear the copy this flow generated; anything the member typed stays.
      ...applyAutoCopy(proposal, { title: '', description: '' }),
    };
    onChange(updates);
  }, [step, onChange, proposal]);

  // First press arms the confirmation when there is configuration to discard.
  const handleChangeRoleClick = useCallback(() => {
    if (workAtRisk.length === 0) {
      handleChangeRole();
      return;
    }
    setConfirmRoleChange(true);
  }, [workAtRisk.length, handleChangeRole]);

  return (
    <VStack spacing={4} align="stretch">
      {/* Step 1: Select Role */}
      {step === 1 && (
        <>
          <Text fontSize="sm" color="var(--commons-ink)" fontWeight="medium">
            Which role is up for election?
          </Text>

          {/* Don't offer a role grid built from half-loaded org data — picking
              a role then reads back zero holders and the election silently
              revokes nothing. */}
          {orgDataLoading && (
            <HStack role="status" spacing={3} py={8} justify="center">
              <Spinner size="sm" color="var(--commons-violet)" />
              <Text fontSize="sm" color="var(--commons-muted)">
                Loading this organization&apos;s roles and members...
              </Text>
            </HStack>
          )}

          {!orgDataLoading && rolesResolved && (
            <SimpleGrid columns={{ base: 1, sm: 2 }} spacingX={4} spacingY={0}>
              {allRoles.map((role) => {
                const holders = holdersOf(role.hatId);
                return (
                  <RoleCard
                    key={role.hatId}
                    role={role}
                    holderCount={holders.length}
                    holderNames={holders.map(h => h.name)}
                    holdersKnown={holdersResolved}
                    onClick={() => handleRoleSelect(role)}
                  />
                );
              })}
            </SimpleGrid>
          )}

          {!orgDataLoading && !rolesResolved && (
            <Text fontSize="sm" color="var(--commons-muted)">
              No roles available in this organization.
            </Text>
          )}

          {/* Roles loaded but the member list never did: the election can still
              be built, but nobody can be put at stake, so say so up front. */}
          {!orgDataLoading && rolesResolved && !holdersResolved && (
            <Alert
              status="warning"
              borderRadius="md"
              bg="orange.50"
            >
              <AlertIcon color="orange.700" />
              <Text fontSize="sm" color="orange.900">
                Current role holders are unavailable. You can still add candidates by address,
                but this election won’t remove anyone from a role.
              </Text>
            </Alert>
          )}
        </>
      )}

      {/* Step 2: Configure Incumbents & Candidates */}
      {step === 2 && (
        <>
          {/* Role header. The control on the right restarts the whole election
              config — it is NOT the wizard's Back (which only navigates), so it
              is labelled, iconed and confirmed differently. */}
          <HStack justify="space-between" align="center">
            <HStack spacing={2}>
              <Text fontSize="xs" color="var(--commons-muted)">
                Role
              </Text>
              <Text fontSize="sm" color="var(--commons-ink)" fontWeight="bold">
                {/* A restored draft can land here before allRoles resolves —
                    don't imply the role vanished. */}
                {selectedRoleName || (rolesResolved ? 'Unknown role' : 'Loading...')}
              </Text>
            </HStack>
            {!confirmRoleChange && (
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<FiRepeat />}
                onClick={handleChangeRoleClick}
                color="var(--commons-muted)"
                _hover={{ color: 'var(--commons-link)' }}
              >
                Change role
              </Button>
            )}
          </HStack>

          {confirmRoleChange && (
            <Alert
              status="warning"
              borderRadius="md"
              bg="orange.50"
            >
              <AlertIcon color="orange.700" />
              <VStack align="stretch" spacing={2} flex="1">
                <Text fontSize="sm" color="orange.900">
                  Changing roles restarts the election and discards{' '}
                  {workAtRisk.join(', ')}. Your own title and description stay.
                </Text>
                <HStack spacing={2}>
                  <Button size="xs" colorScheme="red" onClick={handleChangeRole}>
                    Discard and change role
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    color="var(--commons-ink)"
                    onClick={() => setConfirmRoleChange(false)}
                  >
                    Keep this role
                  </Button>
                </HStack>
              </VStack>
            </Alert>
          )}

          {/* Current holders are still loading. Showing the "no one holds this
              role" alert here would be a confident lie — the org just hasn't
              resolved yet. */}
          {!holdersResolved && orgDataLoading && (
            <HStack
              spacing={3}
              p={3}
              bg="gray.50"
              borderRadius="md"
              border="1px solid var(--commons-line)"
            >
              <Spinner size="sm" color="var(--commons-violet)" />
              <Text fontSize="sm" color="var(--commons-muted)">
                Loading who currently holds {selectedRoleName || 'this role'}...
              </Text>
            </HStack>
          )}

          {/* Members never loaded. Honest dead end rather than a wrong claim. */}
          {!holdersResolved && !orgDataLoading && (
            <Alert
              status="warning"
              borderRadius="md"
              bg="orange.50"
            >
              <AlertIcon color="orange.700" />
              <Text fontSize="sm" color="orange.900">
                Current role holders are unavailable. The winner can join {selectedRoleName || 'this role'},
                but everyone else keeps it. Reopen this vote to try loading the list again.
              </Text>
            </Alert>
          )}

          {/* Incumbent Selection — pick which holders' hats are at stake */}
          {holdersResolved && allHolders.length > 0 && (
            <Box>
              <Text fontSize="sm" color="var(--commons-ink)" fontWeight="medium" mb={1}>
                Whose role is at stake?
              </Text>
              <Text fontSize="xs" color="var(--commons-muted)" mb={3}>
                Selected members lose the role unless they win. Everyone else keeps it.
              </Text>
              <VStack spacing={2} align="stretch" sx={commonsChoiceGroupStyles}>
                {allHolders.map((holder) => {
                  const checked = selectedIncumbents.some(
                    h => h.address.toLowerCase() === holder.address.toLowerCase()
                  );
                  return (
                    <Checkbox
                      key={holder.address}
                      spacing={3} colorScheme="purple"
                      isChecked={checked}
                      onChange={() => handleToggleIncumbent(holder)}
                    >
                      <Text as="span" fontSize="sm">{holder.name}</Text>
                      <Text as="span" ml={2} fontSize="xs" color="var(--commons-muted)">
                        {holder.address.slice(0, 6)}…{holder.address.slice(-4)}
                      </Text>
                    </Checkbox>
                  );
                })}
              </VStack>
            </Box>
          )}

          {/* Info when no holders exist — only once we actually know that */}
          {holdersResolved && allHolders.length === 0 && (
            <Alert
              status="info"
              borderRadius="md"
              bg="blue.50"
            >
              <AlertIcon color="var(--commons-link)" />
              <Text fontSize="sm" color="var(--commons-ink)">
                No one currently holds this role. The winner is added to it.
              </Text>
            </Alert>
          )}

          {/* Warning about selected incumbents */}
          {selectedIncumbents.length > 0 && (
            <Alert
              status="warning"
              borderRadius="md"
              bg="orange.50"
            >
              <AlertIcon color="orange.700" />
              <Text fontSize="sm" color="orange.900">
                {selectedIncumbents.length === 1
                  ? `${selectedIncumbents[0].name} will lose ${selectedRoleName} if they don't win`
                  : `${selectedIncumbents.length} selected holders will lose ${selectedRoleName} if they don't win`}
                {proposal.electionFallbackRoleId
                  ? ` and be downgraded to ${fallbackRoleName}.`
                  : '. Add them as candidates if they should be eligible to keep it.'}
              </Text>
            </Alert>
          )}

          {selectedIncumbents.some(person => person.ban) && (
            <Checkbox isChecked={proposal.electionConfirmBans === true}
              onChange={event => onChange({ electionConfirmBans: event.target.checked })}>
              Block the selected losing incumbents from reclaiming this role. A later vote can restore access.
            </Checkbox>
          )}

          {/* Fallback Role for Losers — only show when incumbents are selected */}
          {selectedIncumbents.length > 0 && fallbackRoleOptions.length > 0 && (
            <Box>
              <Text fontSize="sm" color="var(--commons-ink)" fontWeight="medium" mb={1}>
                Replacement role (optional)
              </Text>
              <Text fontSize="xs" color="var(--commons-muted)" mb={2}>
                Selected members who don’t win receive this role instead.
              </Text>
              <Select
                aria-label="Replacement role" placeholder="None — they simply leave the role"
                value={proposal.electionFallbackRoleId || ''}
                onChange={handleFallbackRoleChange}
                size="sm"
              >
                {fallbackRoleOptions.map(role => (
                  <option key={role.hatId} value={role.hatId}>
                    {role.name}
                  </option>
                ))}
              </Select>
            </Box>
          )}

          {/* "No One" option — for uncontested or abstain-allowed elections */}
          <Box>
            <Checkbox
              isChecked={Boolean(proposal.electionIncludeNoOneOption)}
              onChange={(e) => onChange({ electionIncludeNoOneOption: e.target.checked })}
              colorScheme="blue"
            >
              <Text fontSize="sm" color="var(--commons-ink)" fontWeight="medium">
                Allow voters to reject all candidates
              </Text>
            </Checkbox>
            <Text fontSize="xs" color="var(--commons-muted)" mt={1} ml={6}>
              Adds a &quot;No One&quot; option. If voters choose it, nobody gains or loses the role.
            </Text>
          </Box>

          {/* Member Search */}
          <Box>
            <Text fontSize="sm" color="var(--commons-ink)" fontWeight="medium" mb={2}>
              Add candidates
            </Text>
            <InputGroup mb={2}>
              <InputLeftElement pointerEvents="none">
                <Icon as={FiSearch} color="var(--commons-muted)" />
              </InputLeftElement>
              <Input
                aria-label="Search candidates by name or address" placeholder="Search members by name or address"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </InputGroup>

            {/* Member Results */}
            {searchQuery.trim() && (
              <Box
                maxH="160px"
                overflowY="auto"
                borderRadius="md"
                border="1px solid var(--commons-line)"
                bg="white"
              >
                {availableMembers.length > 0 ? (
                  availableMembers.slice(0, 10).map((member) => (
                    <HStack
                      as="button" type="button" w="full" textAlign="left" minH="44px"
                      key={member.address}
                      p={2}
                      cursor="pointer"
                      _hover={{ bg: 'blue.50' }}
                      onClick={() => handleAddMember(member)}
                      justify="space-between"
                    >
                      <HStack spacing={2}>
                        <Text fontSize="sm" color="var(--commons-ink)">
                          {member.name}
                        </Text>
                        {isSelectedIncumbent(member.address) && (
                          <Badge
                            colorScheme="orange"
                            variant="subtle"
                            fontSize="xs"
                          >
                            At Stake
                          </Badge>
                        )}
                        {!isSelectedIncumbent(member.address) && isCurrentHolder(member.address) && (
                          <Badge
                            colorScheme="purple"
                            variant="subtle"
                            fontSize="xs"
                          >
                            Holder
                          </Badge>
                        )}
                      </HStack>
                      <Text fontSize="xs" color="var(--commons-muted)">
                        {member.address.slice(0, 6)}...{member.address.slice(-4)}
                      </Text>
                    </HStack>
                  ))
                ) : (
                  <Text fontSize="sm" color="var(--commons-muted)" p={2}>
                    No matching members found.
                  </Text>
                )}
              </Box>
            )}

            {/* Quick-add selected incumbents as candidates if not already added */}
            {selectedIncumbents.length > 0 &&
              selectedIncumbents.some(
                (h) =>
                  !candidates.some(
                    (c) =>
                      c.address.toLowerCase() === h.address.toLowerCase()
                  )
              ) && (
                <Box mt={2}>
                  {selectedIncumbents
                    .filter(
                      (h) =>
                        !candidates.some(
                          (c) =>
                            c.address.toLowerCase() ===
                            h.address.toLowerCase()
                        )
                    )
                    .map((holder) => (
                      <Button
                        key={holder.address}
                        size="xs"
                        variant="outline"
                        colorScheme="purple"
                        leftIcon={<FiUserPlus />}
                        onClick={() => handleAddMember(holder)}
                        mr={2}
                        mb={1}
                      >
                        Add {holder.name} (incumbent)
                      </Button>
                    ))}
                </Box>
              )}

            {/* Manual Entry Toggle */}
            <Button
              size="sm"
              variant="link"
              color="var(--commons-link)"
              minH="36px"
              aria-expanded={showManualEntry}
              leftIcon={<AddIcon />}
              onClick={() => setShowManualEntry(!showManualEntry)}
              mt={2}
              _hover={{ color: 'var(--commons-link)' }}
            >
              {showManualEntry ? 'Hide manual entry' : 'Add by address'}
            </Button>

            {showManualEntry && (
              <HStack spacing={2} mt={2} flexWrap="wrap">
                <Input
                  aria-label="Candidate name" placeholder="Name"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  size="sm"
                  flex="1 1 105px"
                />
                <Input
                  aria-label="Candidate address" placeholder="0x…"
                  value={manualAddress}
                  onChange={(e) => setManualAddress(e.target.value)}
                  size="sm"
                  flex="2 1 140px"
                />
                <IconButton
                  icon={<AddIcon />}
                  colorScheme="purple"
                  size="sm"
                  onClick={handleAddManual}
                  isDisabled={
                    !manualName.trim() ||
                    !manualAddress.trim() ||
                    !utils.isAddress(manualAddress.trim())
                  }
                  aria-label="Add candidate"
                />
              </HStack>
            )}
          </Box>

          {/* Candidate List */}
          {candidates.length > 0 && (
            <Box>
              <Text fontSize="sm" color="var(--commons-ink)" fontWeight="medium" mb={3}>
                Candidates ({candidates.length})
              </Text>
              <VStack spacing={2} align="stretch">
                {candidates.map((candidate, index) => (
                  <HStack
                    key={candidate.address}
                    justify="space-between"
                    p={2}
                    bg="gray.50"
                    borderRadius="md"
                  >
                    <HStack spacing={2}>
                      <Badge colorScheme="purple" variant="subtle">
                        {index + 1}
                      </Badge>
                      <VStack align="start" spacing={0}>
                        <HStack spacing={1}>
                          <Text fontSize="sm" color="var(--commons-ink)" fontWeight="medium">
                            {candidate.name}
                          </Text>
                          {isSelectedIncumbent(candidate.address) && (
                            <Badge
                              colorScheme="green"
                              variant="subtle"
                              fontSize="xs"
                            >
                              Incumbent
                            </Badge>
                          )}
                        </HStack>
                        <Text fontSize="xs" color="var(--commons-muted)">
                          {candidate.address.slice(0, 6)}...
                          {candidate.address.slice(-4)}
                        </Text>
                      </VStack>
                    </HStack>
                    <IconButton
                      icon={<DeleteIcon />}
                      size="sm"
                      colorScheme="red"
                      variant="ghost"
                      onClick={() => handleRemoveCandidate(index)}
                      aria-label={`Remove candidate ${candidate.name}`}
                    />
                  </HStack>
                ))}
              </VStack>
            </Box>
          )}

          {(() => {
            const minCandidates = proposal.electionIncludeNoOneOption ? 1 : 2;
            if (candidates.length >= minCandidates) return null;
            return (
              <Text fontSize="xs" color="orange.800">
                {proposal.electionIncludeNoOneOption
                  ? 'Add at least 1 candidate to create an election.'
                  : 'Add at least 2 candidates to create an election.'}
              </Text>
            );
          })()}

          {/* Election Preview - shown when enough candidates have been added */}
          {candidates.length >= (proposal.electionIncludeNoOneOption ? 1 : 2) && (
            <Box
              p={4}
              bg="blue.50"
              borderRadius="md"
            >
              <Text
                fontSize="sm"
                fontWeight="medium"
                color="var(--commons-ink)"
                mb={3}
              >
                What happens after the vote
              </Text>
              <VStack spacing={2} align="stretch">
                {candidates.map((candidate) => {
                  const candidateIsIncumbent = isSelectedIncumbent(candidate.address);
                  // Only revoke from selected incumbents who aren't this candidate
                  const incumbentsToRevoke = selectedIncumbents.filter(
                    (h) =>
                      h.address.toLowerCase() !==
                      candidate.address.toLowerCase()
                  );
                  // Mint hat if candidate doesn't already hold it
                  const candidateAlreadyHolds = isCurrentHolder(candidate.address);

                  return (
                    <Box
                      key={candidate.address}
                      pt={2}
                      borderTop="1px solid var(--commons-line)"
                    >
                      <Text
                        fontSize="sm"
                        fontWeight="medium"
                        color="var(--commons-ink)"
                        mb={1}
                      >
                        If {candidate.name} wins
                      </Text>
                      {incumbentsToRevoke.map((h) => {
                        const alreadyHoldsFallback = proposal.electionFallbackRoleId &&
                          (proposal.electionFallbackHolders || []).some(
                            addr => addr.toLowerCase() === h.address.toLowerCase()
                          );
                        return (
                          <React.Fragment key={h.address}>
                            <Text
                              fontSize="xs"
                              color="red.700"
                              pl={2}
                            >
                              - Revoke {selectedRoleName} from {h.name}
                            </Text>
                            {proposal.electionFallbackRoleId && (
                              <Text
                                fontSize="xs"
                                color={alreadyHoldsFallback ? 'var(--commons-muted)' : 'var(--commons-link)'}
                                pl={2}
                              >
                                - {alreadyHoldsFallback
                                    ? `${h.name} already holds ${fallbackRoleName}`
                                    : `Grant ${fallbackRoleName} to ${h.name}`}
                              </Text>
                            )}
                          </React.Fragment>
                        );
                      })}
                      {!candidateAlreadyHolds && (
                        <Text fontSize="xs" color="green.700" pl={2}>
                          - {candidate.name} joins the role
                        </Text>
                      )}
                      {candidateIsIncumbent && incumbentsToRevoke.length === 0 && (
                        <Text fontSize="xs" color="var(--commons-muted)" pl={2}>
                          - No change (keeps the role)
                        </Text>
                      )}
                      {candidateAlreadyHolds && !candidateIsIncumbent && incumbentsToRevoke.length === 0 && (
                        <Text fontSize="xs" color="var(--commons-muted)" pl={2}>
                          - No change (already in the role)
                        </Text>
                      )}
                    </Box>
                  );
                })}
              </VStack>
            </Box>
          )}

          <Text fontSize="sm" color="var(--commons-muted)">
            A winning choice takes effect when the votes are counted.
          </Text>
        </>
      )}
    </VStack>
  );
};

export default ElectionConfigurator;

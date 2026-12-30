/**
 * SetterActionSelector
 * Main component for selecting and configuring setter function calls
 * Supports both template mode (user-friendly) and advanced mode (raw functions)
 */

import React, { useMemo } from 'react';
import {
  VStack,
  HStack,
  Box,
  Text,
  Button,
  Select,
  Alert,
  AlertIcon,
  Badge,
  Divider,
  Icon,
} from '@chakra-ui/react';
import {
  FiCheckSquare,
  FiUsers,
  FiAlertTriangle,
  FiClipboard,
  FiTag,
  FiChevronRight,
  FiChevronDown,
  FiTerminal,
} from 'react-icons/fi';
import SetterParamInputs from '@/components/voting/SetterParamInputs';
import { usePOContext } from '@/context/POContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import {
  SETTER_CATEGORIES,
  SETTER_TEMPLATES,
  CONTRACT_MAP,
  RAW_FUNCTIONS,
  isContractAvailable,
  SETTER_TITLE_FALLBACK,
  buildSetterCopy,
  templateParamsReady,
} from '@/config/setterDefinitions';
import {
  availableTemplates as filterAvailableTemplates,
  availableRawFunctions,
  resolveSetterTemplate,
  getAvailableTemplateById,
} from '@/lib/voting/setterAvailability';
import { useOrgAuthority } from '@/hooks/accessV2/useOrgAuthority';
import { useAuthoritySubjects } from '@/hooks/accessV2/useAuthoritySubjects';
import { applyAutoCopy } from '@/components/voting/create/autoCopy';

const categoryIcons = {
  voting: FiCheckSquare,
  permissions: FiUsers,
  emergency: FiAlertTriangle,
  tasks: FiClipboard,
  tokenSettings: FiTag,
};

// Categories and the actions within them both replace the current list.
function RuleChoice({ title, description, icon, critical, onClick }) {
  return (
    <HStack
      as="button" type="button" textAlign="left" onClick={onClick}
      spacing={3} py={3} px={2} borderBottom="1px solid" borderColor="var(--commons-line)"
      _hover={{ bg: 'blue.50' }}
    >
      {icon && <Icon as={icon} color="var(--commons-violet)" boxSize={5} aria-hidden />}
      <Box as="span" minW={0} flex={1}>
        <Text as="span" fontSize="sm" color="var(--commons-ink)" fontWeight="600">
          {title}
          {critical && <Badge ml={2} colorScheme="red">Critical</Badge>}
        </Text>
        <Text as="span" display="block" fontSize="13px" color="var(--commons-muted)">
          {description}
        </Text>
      </Box>
      <Icon as={FiChevronRight} color="var(--commons-link)" aria-hidden />
    </HStack>
  );
}

// Use the same terms members see in the voting guide. Keep the generated
// proposal title and any member edits separate from these navigation labels.
const ruleLabels = {
  'change-threshold-hybrid': ['Support for binding votes', 'How much support a proposal needs to pass'],
  'change-threshold-dd': ['Support for polls', 'How much support a poll option needs to win'],
  'change-quorum-hybrid': ['Turnout for binding votes', 'Minimum voters for a decision to count'],
  'change-quorum-dd': ['Turnout for polls', 'Minimum voters for a poll to count'],
  'change-voting-split': ['Voting power split', 'How much each group counts in binding votes'],
  'change-class-voters': ['Who can vote', 'Add or remove a role from a binding vote group'],
};

/**
 * Build a BEFORE → AFTER diff line for threshold and quorum templates when the current
 * on-chain value is known. Returns null for every other template (or when the
 * current value / new input is missing) so the preview renders unchanged.
 */
function buildRuleDiff(template, values, currentValues) {
  if (!template || !currentValues) return null;
  const { hybridThresholdPct, hybridQuorum, ddThresholdPct, ddQuorum } = currentValues;
  const known = (v) => v !== null && v !== undefined && v !== '';

  switch (template.id) {
    case 'change-threshold-hybrid':
      return known(hybridThresholdPct) && known(values.threshold)
        ? `Support to pass: ${hybridThresholdPct}% → ${values.threshold}%`
        : null;
    case 'change-threshold-dd':
      return known(ddThresholdPct) && known(values.threshold)
        ? `Support to pass: ${ddThresholdPct}% → ${values.threshold}%`
        : null;
    case 'change-quorum-hybrid':
      return known(hybridQuorum) && known(values.quorum)
        ? `Quorum: ${hybridQuorum} → ${values.quorum}`
        : null;
    case 'change-quorum-dd':
      return known(ddQuorum) && known(values.quorum)
        ? `Quorum: ${ddQuorum} → ${values.quorum}`
        : null;
    default:
      return null;
  }
}

/**
 * Preview of what the setter action will do
 */
const SetterPreview = ({ template, values, roleNames, projectNames, currentValues }) => {
  // The split shows current and proposed values by each slider.
  if (template.id === 'change-voting-split' || !templateParamsReady(template, values)) return null;
  if (template.id === 'email-invites' && !values.listReadable) return null;
  const diffLine = buildRuleDiff(template, values, currentValues);
  const effect = diffLine || (template.preview ? template.preview(values, roleNames, projectNames) : template.name);
  return (
    <Box bg="blue.50" p={3} borderRadius="md" role="status">
      <Text fontSize="sm" fontWeight="600">Proposed change</Text>
      <Text fontSize="sm" mt={1} sx={{ fontVariantNumeric: 'tabular-nums' }}>{effect}</Text>
    </Box>
  );
};

/**
 * Does this param actually hold a value? Empty strings and empty arrays are
 * "not filled"; `0` and `false` are real answers.
 */
const hasValue = (value) => {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'string') return value.trim() !== '';
  return true;
};

/**
 * Has anything at all been entered in the setter block? A
 * `?propose=…&prefill_root=…&prefill_cid=…` deep link lands here fully
 * populated, so "empty" has to mean every field, not just the ones the current
 * mode happens to read.
 */
const hasSetterPayload = (proposal) => {
  const p = proposal || {};
  return Boolean(p.setterTemplate)
    || Boolean(p.setterContract)
    || Boolean(p.setterFunction)
    || Object.values(p.setterValues || {}).some(hasValue)
    || (p.setterParams || []).some(hasValue);
};

/**
 * The member-facing description for a template, or null when it isn't worth
 * writing yet. `preview()` is not defensive about partial values — it throws on
 * some templates and renders half-finished copy ("Change blended voting
 * threshold to %") on others — so we only generate once every required param
 * has a value. The edit that completes the set writes the description, and
 * every edit after that keeps it in sync.
 */
function describeTemplate(template, values, roleNames, projectNames) {
  return buildSetterCopy(template, values, roleNames, projectNames).description;
}

/**
 * Drop the copy this flow generated, leaving anything the member typed alone.
 * Mirrors applyAutoCopy's provenance test in the other direction.
 */
function clearAutoCopy(proposal) {
  const p = proposal || {};
  const out = {};
  if (p.autoTitle && p.name === p.autoTitle) {
    out.name = '';
    out.autoTitle = '';
  }
  if (p.autoDescription && p.description === p.autoDescription) {
    out.description = '';
    out.autoDescription = '';
  }
  return out;
}

/**
 * Main SetterActionSelector component
 */
const SetterActionSelector = ({
  proposal,
  onChange,
  allRoles = [],
  allProjects = [],
  roleNames = {},
  projectNames = {},
  votingClasses = [],
  currentValues = null,
  contractAddresses = null,
}) => {
  // Everything this screen shows is derived from the proposal, never from local
  // state: the wizard's Back/Next remounts this component, and a category (or a
  // restored `setterMode: 'advanced'`) held locally would desync from the state
  // the validators read.
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const categoryTitle = key => key === 'tokenSettings' ? tokenLabel : SETTER_CATEGORIES[key]?.name;
  const ruleTitle = template => template.id === 'change-token-metadata'
    ? `Name and symbol for ${tokenLabel}`
    : ruleLabels[template.id]?.[0] || template.name;
  const mode = proposal.setterMode === 'advanced' ? 'advanced' : 'template';
  const selectedCategory = proposal.setterCategory || null;
  // "Developer mode" disclosure — the raw-ABI path is a footgun for co-op
  // members, so it stays collapsed until deliberately opened.
  const devModeOpen = mode === 'advanced';

  // Which access system this org is on. FALSE (every org that hasn't cut over,
  // and every endpoint that can't answer yet) must render exactly what this
  // screen rendered before access v2 existed — which is what the availability
  // lib guarantees: no flag hides anything, and no copy is swapped.
  const { enabled: authorityEnabled, address: authorityAddress } = useOrgAuthority();
  // Silent on a legacy org: the hook skips its query and returns empty arrays.
  const { subjects: authoritySubjects } = useAuthoritySubjects();

  const availabilityCtx = useMemo(
    () => ({ authorityEnabled, contractAddresses }),
    [authorityEnabled, contractAddresses],
  );

  // Get the selected template if in template mode.
  //
  // Resolved through the availability lib, not `getTemplateById`: a deep link
  // (`?propose=allow-voter-dd`, or the /rules "Propose a change" rows) can name
  // an action that still EXISTS but that this org must not propose. Rendering
  // its form anyway would let a member configure and pass a vote that changes
  // nothing on chain.
  const resolvedTemplate = useMemo(() => {
    if (mode !== 'template' || !proposal.setterTemplate) return null;
    return resolveSetterTemplate(proposal.setterTemplate, availabilityCtx);
  }, [mode, proposal.setterTemplate, availabilityCtx]);
  const selectedTemplate = resolvedTemplate?.available ? resolvedTemplate.template : null;
  const unavailableTemplate = resolvedTemplate && !resolvedTemplate.available
    ? resolvedTemplate
    : null;

  // Only offer actions whose target contract this org actually deployed, and
  // that its access system still honours. Optional modules (Email Invites) are
  // absent on most orgs, and a template pointing at a missing contract can only
  // produce a proposal that executes nothing. Callers that don't pass
  // contractAddresses (tests) skip the deployed-contract half.
  const availableTemplates = useMemo(
    () => filterAvailableTemplates({ templates: SETTER_TEMPLATES, ...availabilityCtx }),
    [availabilityCtx],
  );

  // The raw-ABI list, with the entries that went dead at the access-v2 cutover
  // removed and the partly-dead ones annotated.
  const rawFunctions = useMemo(
    () => availableRawFunctions({ rawFunctions: RAW_FUNCTIONS, authorityEnabled }),
    [authorityEnabled],
  );

  // Hide a category entirely once none of its actions are available, rather
  // than letting members click into an empty list.
  const availableCategories = useMemo(() => (
    Object.entries(SETTER_CATEGORIES)
      .filter(([key]) => availableTemplates.some(t => t.category === key))
  ), [availableTemplates]);

  // Get templates for the selected category
  const categoryTemplates = useMemo(() => {
    if (!selectedCategory) return [];
    return availableTemplates.filter(t => t.category === selectedCategory);
  }, [selectedCategory, availableTemplates]);

  // Same rule for the raw-ABI escape hatch: don't list contracts the org
  // doesn't have, and don't list ones we have no function definitions for.
  const availableContracts = useMemo(() => (
    Object.entries(CONTRACT_MAP).filter(([key]) => (
      // templateOnly functions are not raw-callable, so a contract whose entries are
      // all template-only has nothing to offer here. Same for a contract whose
      // whole raw surface went dead at the access-v2 cutover.
      (rawFunctions[key] || []).some((fn) => !fn.templateOnly)
      && (!contractAddresses || isContractAvailable(key, contractAddresses))
    ))
  ), [contractAddresses, rawFunctions]);

  // Get raw function for advanced mode
  const selectedRawFunction = useMemo(() => {
    if (mode === 'advanced' && proposal.setterContract && proposal.setterFunction) {
      return rawFunctions[proposal.setterContract]?.find(
        f => f.name === proposal.setterFunction
      );
    }
    return null;
  }, [mode, proposal.setterContract, proposal.setterFunction, rawFunctions]);

  // The title/description this action suggests, as a proposal patch. The title
  // is the curated per-template string — never `preview({})`, which is empty or
  // wrong for most templates before their params are filled.
  const autoCopyFor = (template, values, { withDescription = true } = {}) => applyAutoCopy(proposal, {
    title: template ? SETTER_TITLE_FALLBACK(template) : null,
    description: withDescription
      ? describeTemplate(template, values, roleNames, projectNames)
      : null,
  });

  // Handle template selection
  const handleTemplateSelect = (templateId) => {
    // The copy-applied template, so the suggested title/description match what
    // this org's members are actually reading on the card they clicked.
    const template = resolveSetterTemplate(templateId, availabilityCtx).template;
    const initialValues = template?.inputs?.reduce((acc, input) => {
      if (input.type === 'votingClassWeights') {
        // Initialize with current on-chain voting classes
        acc[input.name] = votingClasses.length > 0 ? votingClasses.map(c => ({ ...c })) : [];
      } else if (input.seedFrom === 'votingClasses') {
        // A hidden snapshot of the classes, for a template that decides AGAINST them rather than
        // rewriting them (change-class-voters). `template.validate` is handed setterValues and
        // nothing else, so a class list that isn't in here can't be checked. The field re-writes
        // it when a class is chosen, which is what covers the deep-link path.
        acc[input.name] = votingClasses.map(c => ({ ...c }));
      } else {
        acc[input.name] = input.default || '';
      }
      return acc;
    }, {}) || {};
    onChange({
      setterMode: 'template',
      // Remember the category so a deep-linked action (which arrives with no
      // category) can still walk back to its sibling list.
      setterCategory: template?.category || selectedCategory || '',
      setterTemplate: templateId,
      setterContract: template?.contract || '',
      setterFunction: template?.functionName || '',
      setterValues: initialValues,
      setterParams: [],
      // A `requiresContext` template (change-voting-split) is seeded with the
      // CURRENT on-chain values, so describing it before any edit would announce
      // a change that isn't one. Its description arrives on the first edit.
      ...autoCopyFor(template, initialValues, { withDescription: !template?.requiresContext }),
    });
  };

  // Step back out of the chosen action to its sibling list. Not a wizard Back —
  // the footer owns that — but without it a mis-picked action is unreachable,
  // since the footer's Back leaves the config step entirely.
  const handleChangeTemplate = () => {
    onChange({
      setterTemplate: '',
      setterValues: {},
      // handleTemplateSelect also wrote the template's contract + function.
      // Leaving those behind made an abandoned action look like a started raw
      // payload: hasSetterPayload() saw them, so opening Developer mode kept
      // them, and configError's advanced branch only needs a contract and a
      // function — so a zero-arg template like "Pause Blended Voting" became a
      // ready-to-submit hybridVoting.pause() the member never chose.
      setterContract: '',
      setterFunction: '',
      setterParams: [],
      // The suggested copy described the action being abandoned.
      ...clearAutoCopy(proposal),
    });
  };

  // Handle mode switch.
  //
  // This used to blank all six setter fields on every toggle. The disclosure now
  // sits on a screen of its own where it gets toggled far more often, and a
  // `?propose=…&prefill_root=…&prefill_cid=…` deep link would be silently
  // destroyed by a stray click — so the block is only reset while it is still
  // empty. Submit branches on `setterMode`, so a surviving payload from the
  // other mode can't leak into the transaction.
  const handleModeSwitch = (newMode) => {
    const started = hasSetterPayload(proposal);
    const update = { setterMode: newMode };
    if (!started) {
      // Nothing entered yet, so the browse position is the only thing lost.
      update.setterCategory = '';
      update.setterTemplate = '';
      update.setterContract = '';
      update.setterFunction = '';
      update.setterValues = {};
      update.setterParams = [];
    }

    // The generated copy describes the template path. Drop it on the way into
    // Developer mode (which has no auto-copy of its own), and re-derive it on
    // the way back out if the action survived the trip.
    // `getAvailableTemplateById`, not the raw lookup: an action this org can no
    // longer propose must not have its copy re-offered on the way back out of
    // Developer mode — clearAutoCopy runs instead.
    const survivingTemplate = newMode === 'template' && started
      ? getAvailableTemplateById(proposal.setterTemplate, availabilityCtx)
      : null;
    Object.assign(
      update,
      survivingTemplate
        ? autoCopyFor(survivingTemplate, proposal.setterValues || {})
        : clearAutoCopy(proposal),
    );

    onChange(update);
  };

  // Toggle the Developer-mode disclosure. Opening switches the form into
  // advanced (raw-ABI) mode; collapsing returns it to the safe template mode so
  // a stale raw call can't leak into submit.
  const toggleDevMode = () => {
    handleModeSwitch(devModeOpen ? 'template' : 'advanced');
  };

  return (
    <VStack spacing={4} align="stretch">
      {!devModeOpen ? (
        <>
          {/* Template Mode */}
          {!selectedCategory && !proposal.setterTemplate && (
            <VStack spacing={0} align="stretch">
              {availableCategories.map(([key, category]) => (
                <RuleChoice
                  key={key}
                  title={categoryTitle(key)}
                  description={key === 'tokenSettings' ? 'Change the name or symbol' : category.description}
                  icon={categoryIcons[key] || FiCheckSquare}
                  onClick={() => onChange({ setterCategory: key })}
                />
              ))}
            </VStack>
          )}

          {selectedCategory && !proposal.setterTemplate && (
            <>
              <HStack justify="space-between">
                <Text fontSize="sm" color="var(--commons-ink)" fontWeight="medium">
                  {categoryTitle(selectedCategory)}
                </Text>
                <Button
                  size="sm"
                  variant="link" flexShrink={0} minH="36px"
                  onClick={() => onChange({ setterCategory: '' })}
                  color="var(--commons-link)"
                  fontWeight="medium"
                  _hover={{ color: 'var(--commons-link)' }}
                >
                  Change category
                </Button>
              </HStack>
              <VStack spacing={0} align="stretch">
                {categoryTemplates.map((template) => (
                  <RuleChoice
                    key={template.id}
                    title={ruleTitle(template)}
                    description={ruleLabels[template.id]?.[1] || template.description}
                    critical={template.dangerLevel === 'critical'}
                    onClick={() => handleTemplateSelect(template.id)}
                  />
                ))}
                {categoryTemplates.length === 0 && (
                  <Text fontSize="sm" color="var(--commons-muted)">
                    No actions available in this category.
                  </Text>
                )}
              </VStack>
            </>
          )}

          {/* A deep link named an action this org can't propose. Say which one
              and why — silently dropping back to the category list looks like a
              broken link, and rendering its form would stage a vote that
              passes and changes nothing. */}
          {unavailableTemplate && (
            <>
              <Alert status="info" borderRadius="md" bg="blue.50">
                <AlertIcon color="var(--commons-link)" />
                <Text fontSize="sm" color="var(--commons-ink)">
                  {unavailableTemplate.reason}
                </Text>
              </Alert>
              <Button
                size="sm"
                variant="link" flexShrink={0} minH="36px"
                alignSelf="flex-start"
                onClick={handleChangeTemplate}
                color="var(--commons-muted)"
                fontWeight="medium"
                _hover={{ color: 'var(--commons-link)' }}
              >
                Choose another action
              </Button>
            </>
          )}

          {selectedTemplate && (
            <>
              <HStack justify="space-between">
                <HStack flexWrap="wrap" minW={0}>
                  <Text fontSize="sm" color="var(--commons-ink)" fontWeight="600">
                    {ruleTitle(selectedTemplate)}
                  </Text>
                  {selectedTemplate.dangerLevel === 'critical' && (
                    <Badge colorScheme="red">Critical Action</Badge>
                  )}
                </HStack>
                <Button
                  size="sm"
                  variant="link" flexShrink={0} minH="36px"
                  onClick={handleChangeTemplate}
                  color="var(--commons-link)"
                  fontWeight="medium"
                  _hover={{ color: 'var(--commons-link)' }}
                >
                  Change action
                </Button>
              </HStack>

              {selectedTemplate.warning && (
                <Alert status="warning" borderRadius="md" bg="orange.50">
                  <AlertIcon color="orange.700" />
                  <Text fontSize="sm" color="orange.900">
                    {selectedTemplate.warning}
                  </Text>
                </Alert>
              )}

              {/* The four Emergency Controls templates take no params —
                  SetterParamInputs would render a "requires no additional
                  configuration" box, so go straight to the preview instead. */}
              {selectedTemplate.inputs?.length > 0 && (
                <SetterParamInputs
                  inputs={selectedTemplate.inputs.map(input =>
                    (input.type === 'votingClassWeights' || input.type === 'votingClassSelect')
                      ? { ...input, currentClasses: votingClasses }
                      : input
                  )}
                  values={proposal.setterValues || {}}
                  onChange={(values) => onChange({
                    setterValues: values,
                    // Keep the suggested copy tracking the params. Titles are
                    // curated and static for most templates, so re-offering one
                    // is a no-op (applyAutoCopy only writes on a real change);
                    // a template that sharpens its title from its params gets to
                    // update it here. Either way an edited field is left alone.
                    ...applyAutoCopy(proposal, buildSetterCopy(
                      selectedTemplate, values, roleNames, projectNames,
                    )),
                  })}
                  allRoles={allRoles}
                  allProjects={allProjects}
                  authoritySubjects={authoritySubjects}
                />
              )}

              {/* An access-v2 action builds a BATCH against live authority
                  state, so it can only be staged once that state is on hand.
                  Keyed on the TARGET contract, not on `buildBatch` alone: a
                  template can build its own calls without touching the
                  authority (change-class-voters targets HybridVoting and works
                  on a legacy org), and on such an org there is no authority
                  address to wait for — the warning would never clear. */}
              {selectedTemplate.buildBatch
                && selectedTemplate.contract === 'membershipAuthority'
                && !authorityAddress && (
                <Alert status="warning" borderRadius="md" bg="orange.50">
                  <AlertIcon color="orange.700" />
                  <Text fontSize="sm" color="orange.900">
                    Wait for roles and permissions to load before creating the vote.
                  </Text>
                </Alert>
              )}

              <SetterPreview
                template={selectedTemplate}
                values={proposal.setterValues || {}}
                roleNames={roleNames}
                projectNames={projectNames}
                currentValues={currentValues}
              />
            </>
          )}
        </>
      ) : null}

      {/* Developer mode — raw contract call, collapsed by default */}
      <Box borderTop={selectedTemplate || devModeOpen ? '1px solid var(--commons-line)' : undefined} pt={1}>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={<Icon as={FiTerminal} />}
          rightIcon={
            <Icon
              as={FiChevronDown}
              transform={devModeOpen ? 'rotate(180deg)' : 'none'}
              aria-hidden
            />
          }
          color="var(--commons-muted)"
          _hover={{ color: 'var(--commons-link)', bg: 'blue.50' }}
          aria-expanded={devModeOpen}
          onClick={toggleDevMode}
          w="100%"
          justifyContent="flex-start"
          sx={{ "& .chakra-button__icon:last-child": { marginLeft: "auto" } }}
        >
          Developer mode
        </Button>
      </Box>

      {devModeOpen && (
        <VStack spacing={4} align="stretch">
          {/* Advanced Mode — raw contract call */}
          <Alert status="warning" borderRadius="md" bg="orange.50">
            <AlertIcon color="orange.700" />
            <Text fontSize="sm" color="orange.900">
              Calls a contract function directly. Only use this if you know exactly what it does.
            </Text>
          </Alert>

          <Select
            aria-label="Contract" placeholder="Select contract"
            value={proposal.setterContract || ''}
            onChange={(e) => onChange({
              setterContract: e.target.value,
              setterFunction: '',
              setterParams: [],
            })}
          >
            {availableContracts.map(([key, contract]) => (
              <option key={key} value={key}>
                {contract.displayName}
              </option>
            ))}
          </Select>

          {proposal.setterContract && (
            <Select
              aria-label="Function" placeholder="Select function"
              value={proposal.setterFunction || ''}
              onChange={(e) => onChange({
                setterFunction: e.target.value,
                setterParams: [],
              })}
            >
              {rawFunctions[proposal.setterContract]?.filter((fn) => !fn.templateOnly).map((fn) => (
                <option key={fn.name} value={fn.name}>
                  {fn.name} - {fn.description}
                </option>
              ))}
            </Select>
          )}

          {selectedRawFunction && (
            <>
              <Divider borderColor="var(--commons-line)" />
              <Text fontSize="xs" color="var(--commons-muted)" fontFamily="mono">
                {typeof selectedRawFunction.signature === 'string'
                  ? selectedRawFunction.signature
                  : `function ${selectedRawFunction.name}(...)`}
              </Text>
              <SetterParamInputs
                inputs={selectedRawFunction.params}
                values={proposal.setterParams?.reduce((acc, val, idx) => {
                  const param = selectedRawFunction.params[idx];
                  if (param) acc[param.name] = val;
                  return acc;
                }, {}) || {}}
                onChange={(values) => {
                  const params = selectedRawFunction.params.map(p => values[p.name] || '');
                  onChange({ setterParams: params });
                }}
                allRoles={allRoles}
                allProjects={allProjects}
              />
            </>
          )}
        </VStack>
      )}

      {(selectedTemplate || selectedRawFunction) && (
        <Text fontSize="sm" color="var(--commons-muted)">
          Members vote Yes or No. If Yes wins, the change takes effect when the votes are counted.
        </Text>
      )}
    </VStack>
  );
};

export default SetterActionSelector;

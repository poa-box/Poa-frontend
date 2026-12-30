import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { taskDialogProps, taskSecondaryProps } from '@/components/TaskManager/taskDialogStyles';
/**
 * EditBudgetModal
 * Resize a project's PT cap and per-token bounty caps via TaskPerm.BUDGET.
 * Calls TaskManager.setConfig directly — no governance vote required when
 * the caller holds a hat with the BUDGET bit.
 */

import React, { useMemo, useState, useRef } from 'react';
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  VStack,
  HStack,
  Box,
  Text,
  Button,
  FormControl,
  FormLabel,
  NumberInput,
  NumberInputField,
  Switch,
  Alert,
  AlertIcon,
  Divider,
  Image,
  useToast,
} from '@chakra-ui/react';
import { BigNumber } from '@ethersproject/bignumber';
import { parseUnits, formatUnits } from '@ethersproject/units';
import { useWeb3 } from '@/hooks/useWeb3Services';
import { usePOContext } from '@/context/POContext';
import { useProjectContext } from '@/context/ProjectContext';
import { useAuth } from '@/context/authState';
import { assertTaskHostScope, memberTaskError } from '@/lib/tasks/hostScope';
import { RefreshEvent } from '@/context/RefreshContext';
import { getTokenByAddress } from '@/util/tokens';
import { formatExactAmount } from '@/util/formatToken';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';

// type(uint128).max — contract sentinel for "unlimited" bounty cap.
const UNLIMITED = BigNumber.from('340282366920938463463374607431768211455');
// Contract enforces MAX_PAYOUT = 1e24 wei
const MAX_PAYOUT = BigNumber.from('1000000000000000000000000');

function toBN(value) {
  try {
    return BigNumber.from(value || '0');
  } catch {
    return BigNumber.from(0);
  }
}

function isUnlimited(capWei) {
  return toBN(capWei).eq(UNLIMITED);
}

const EditBudgetModal = ({ isOpen, onClose, project }) => {
  const toast = useToast();
  const { task: taskService, executeWithNotification, isReady, getNotReadyMessage } = useWeb3();
  const { taskManagerContractAddress, orgId, orgChainId, subgraphUrl, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();

  const { getTaskActions } = useProjectContext();
  const { accountAddress, isAuthHydrated } = useAuth();
  const currentRef = useRef(null);
  currentRef.current = { project, getTaskActions, scope: { contract: taskManagerContractAddress, orgId,
    chainId: orgChainId, endpoint: subgraphUrl, account: accountAddress, hydrated: isAuthHydrated, projectId: project?.id } };

  const currentCapWei = toBN(project?.cap);

  // Spent values aren't indexed by the subgraph (PR #177 deliberately
  // skips them — they're derived from event accounting). Lens-read on
  // open so the "newCap < spent" warning is accurate; without it the
  // user would just bounce off `CapBelowCommitted` at signing time.
  const [liveSpent, setLiveSpent] = useState({ project: null, bounty: {} });
  const currentSpentWei = liveSpent.project;

  const [hasCap, setHasCap] = useState(currentCapWei.gt(0));
  const [capInput, setCapInput] = useState(
    currentCapWei.gt(0) ? formatUnits(currentCapWei, 18) : ''
  );
  const [saving, setSaving] = useState(false);

  // Project refreshes can replace the caps array without changing the set of reads.
  const budgetTokenKey = isOpen ? (project?.bountyCaps || []).map(bc => bc.token).sort().join(',') : '';
  React.useEffect(() => {
    if (!isOpen) return;
    setLiveSpent({ project: null, bounty: {} });
    if (!taskService || !taskManagerContractAddress || !project?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const projBudget = await taskService.readProjectBudget(taskManagerContractAddress, project.id);
        if (cancelled) return;
        const bountyByToken = {};
        await Promise.all(
          (budgetTokenKey ? budgetTokenKey.split(',') : []).map(async (token) => {
            try {
              const b = await taskService.readBountyBudget(taskManagerContractAddress, project.id, token);
              bountyByToken[token] = b.spent;
            } catch {
              // A failed read does not prove an unused budget.
              bountyByToken[token] = null;
            }
          })
        );
        if (cancelled) return;
        setLiveSpent({ project: projBudget.spent, bounty: bountyByToken });
      } catch {
        // If the lens read fails (e.g. pre-v4 contract), leave warnings dark
        // and rely on the on-chain revert message via ErrorParser.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, taskService, taskManagerContractAddress, project?.id, budgetTokenKey]);

  // Per-token bounty cap edits keyed by token address
  const initialBountyEdits = useMemo(() => {
    const m = {};
    for (const bc of project?.bountyCaps || []) {
      const tokenInfo = getTokenByAddress(bc.token);
      const decimals = tokenInfo.decimals || 18;
      const unlimited = isUnlimited(bc.cap);
      m[bc.token] = {
        cap: unlimited ? '' : formatUnits(toBN(bc.cap), decimals),
        unlimited,
      };
    }
    return m;
  }, [project?.bountyCaps]);
  const [bountyEdits, setBountyEdits] = useState(initialBountyEdits);

  React.useEffect(() => {
    if (isOpen) {
      setHasCap(currentCapWei.gt(0));
      setCapInput(currentCapWei.gt(0) ? formatUnits(currentCapWei, 18) : '');
      setBountyEdits(initialBountyEdits);
      setSaving(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, project?.id]);

  // Validation: warn (not block) when newCap < spent — contract reverts CapBelowCommitted.
  const newCapWei = useMemo(() => {
    if (!hasCap) return BigNumber.from(0);
    if (!capInput) return null;
    try {
      return parseUnits(capInput, 18);
    } catch {
      return null;
    }
  }, [hasCap, capInput]);

  const capWarning =
    currentSpentWei != null && newCapWei && newCapWei.gt(0) && newCapWei.lt(currentSpentWei)
      ? `New cap (${formatUnits(newCapWei, 18)}) is below the amount already allocated (${formatUnits(currentSpentWei, 18)} ${tokenLabel}). Choose a larger cap.`
      : null;

  const bountyValidation = useMemo(() => {
    const issues = [];
    for (const bc of project?.bountyCaps || []) {
      const edit = bountyEdits[bc.token];
      if (!edit) continue;
      const tokenInfo = getTokenByAddress(bc.token);
      const decimals = tokenInfo.decimals || 18;
      if (edit.unlimited) continue;
      if (!edit.cap) {
        issues.push(`${tokenInfo.symbol}: enter an amount or check Unlimited`);
        continue;
      }
      let proposed;
      try {
        proposed = parseUnits(edit.cap, decimals);
      } catch {
        issues.push(`${tokenInfo.symbol}: invalid amount`);
        continue;
      }
      // cap = 0 has the contract semantic "DISABLED" for bounty budgets
      // (different from PT cap, where 0 means unlimited). Block it explicitly
      // so users don't accidentally turn a token off when they meant unlimited.
      if (proposed.isZero()) {
        issues.push(`${tokenInfo.symbol}: 0 disables the bounty — use Unlimited or a positive amount.`);
        continue;
      }
      if (proposed.gt(MAX_PAYOUT)) {
        issues.push(`${tokenInfo.symbol}: exceeds the maximum allowed amount. Choose Unlimited instead.`);
      }
      const spent = liveSpent.bounty[bc.token];
      if (spent != null && proposed.lt(spent)) {
        issues.push(
          `${tokenInfo.symbol}: new cap (${edit.cap}) is below the amount already allocated (${formatExactAmount(spent.toString(), decimals)}). Choose a larger cap.`
        );
      }
    }
    return issues;
  }, [bountyEdits, project?.bountyCaps, liveSpent]);

  // Compute the set of changes once so both the Save button label and the
  // submit path agree. Each entry corresponds to a separate on-chain tx
  // (setConfig has no batch endpoint for cap keys).
  const pendingChanges = useMemo(() => {
    const out = [];
    const targetCap = hasCap ? newCapWei : BigNumber.from(0);
    if (newCapWei !== null && !targetCap.eq(currentCapWei)) {
      out.push({ kind: 'projectCap', targetCap });
    }
    for (const bc of project?.bountyCaps || []) {
      const edit = bountyEdits[bc.token];
      if (!edit) continue;
      const tokenInfo = getTokenByAddress(bc.token);
      const decimals = tokenInfo.decimals || 18;
      let proposed;
      if (edit.unlimited) {
        proposed = UNLIMITED;
      } else if (!edit.cap) {
        continue;
      } else {
        try {
          proposed = parseUnits(edit.cap, decimals);
        } catch {
          continue;
        }
        if (proposed.isZero()) continue;
      }
      if (!proposed.eq(toBN(bc.cap))) {
        out.push({ kind: 'bountyCap', token: bc.token, proposed, symbol: tokenInfo.symbol });
      }
    }
    return out;
  }, [hasCap, newCapWei, currentCapWei, bountyEdits, project?.bountyCaps]);

  const handleSave = async () => {
    if (saving) return; // double-click guard
    if (getTaskActions(null, project).budget.state !== 'allowed') {
      toast({ description: 'Your current permissions do not allow changing this budget.', status: 'warning' });
      return;
    }
    if (!taskService || !isReady) {
      toast({ description: getNotReadyMessage(), status: 'info', duration: 4000, isClosable: true });
      return;
    }
    if (!taskManagerContractAddress || !project?.id) return;
    if (newCapWei === null && hasCap) {
      toast({ title: 'Enter a valid cap amount', status: 'error', duration: 3000 });
      return;
    }
    if (bountyValidation.length > 0) {
      toast({ title: 'Fix the issues above before saving', status: 'error', duration: 3000 });
      return;
    }
    if (pendingChanges.length === 0) {
      toast({ title: 'No changes', status: 'info', duration: 2500 });
      return;
    }

    setSaving(true);
    const captured = { ...currentRef.current.scope };
    const assertCurrent = () => {
      assertTaskHostScope(currentRef.current.scope, captured);
      if (currentRef.current.getTaskActions(null, currentRef.current.project).budget.state !== 'allowed') {
        throw memberTaskError('Your current permissions do not allow changing this budget.');
      }
    };
    let allOk = true;
    try {
      for (const change of pendingChanges) {
        const run =
          change.kind === 'projectCap'
            ? () => { assertCurrent(); return taskService.setProjectCap(taskManagerContractAddress, project.id, change.targetCap, { assertCurrent }); }
            : () => { assertCurrent(); return taskService.setBountyCap(taskManagerContractAddress, project.id, change.token, change.proposed, { assertCurrent }); };
        const pending =
          change.kind === 'projectCap'
            ? 'Updating project cap...'
            : `Updating ${change.symbol} cap...`;
        const success =
          change.kind === 'projectCap'
            ? 'Project cap updated.'
            : `${change.symbol} cap updated.`;

        const result = await executeWithNotification(run, {
          pendingMessage: pending,
          successMessage: success,
          refreshEvent: RefreshEvent.PROJECT_BUDGET_UPDATED,
        });
        if (!result?.success) {
          allOk = false;
          break;
        }
      }
    } finally {
      setSaving(false);
    }
    if (allOk) onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg" isCentered scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.600" />
      <ModalContent {...taskDialogProps}>
        <ModalHeader>Edit Project Budget</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <VStack spacing={4} align="stretch">
            <Alert status="info" borderRadius="md" fontSize="sm">
              <AlertIcon />
              Your role needs budget permission to change these limits, even if you manage this project.
            </Alert>

            <Box>
              <Text fontSize="sm" color="var(--commons-muted)">Currently spent</Text>
              <Text fontWeight="600">
                {currentSpentWei == null ? '—' : formatExactAmount(currentSpentWei.toString())} {tokenLabel}
              </Text>
            </Box>

            <FormControl>
              <HStack justify="space-between">
                <FormLabel mb={0}>{tokenLabel} budget cap</FormLabel>
                <Switch
                  isChecked={hasCap}
                  onChange={(e) => setHasCap(e.target.checked)}
                  colorScheme="purple"
                />
              </HStack>
            </FormControl>

            {hasCap && (
              <Box p={3} bg="gray.50" borderRadius="md">
                <FormControl>
                  <FormLabel fontSize="sm">New Cap ({tokenLabel})</FormLabel>
                  <NumberInput value={capInput} onChange={setCapInput} min={0}>
                    <NumberInputField placeholder="e.g., 10000" />
                  </NumberInput>
                </FormControl>
              </Box>
            )}

            {capWarning && (
              <Alert status="warning" borderRadius="md" fontSize="sm">
                <AlertIcon />
                {capWarning}
              </Alert>
            )}

            {(project?.bountyCaps || []).length > 0 && (
              <>
                <Divider />
                <Text fontWeight="600">Extra reward limits</Text>
                {project.bountyCaps.map((bc) => {
                  const tokenInfo = getTokenByAddress(bc.token);
                  const edit = bountyEdits[bc.token] || { cap: '', unlimited: false };
                  return (
                    <Box key={bc.token} p={3} bg="gray.50" borderRadius="md">
                      <HStack mb={2} spacing={2}>
                        {tokenInfo.logo && (
                          <Image
                            src={tokenInfo.logo}
                            alt={tokenInfo.symbol}
                            boxSize="20px"
                            borderRadius="full"
                            fallback={<></>}
                          />
                        )}
                        <Text fontWeight="600">{tokenInfo.symbol}</Text>
                        <Text fontSize="xs" color="var(--commons-muted)">
                          Spent: {liveSpent.bounty[bc.token] == null ? '—' : formatExactAmount(
                            liveSpent.bounty[bc.token].toString(),
                            tokenInfo.decimals,
                          )}
                        </Text>
                      </HStack>
                      <HStack>
                        <Switch
                          size="sm"
                          aria-label={`Unlimited ${tokenInfo.symbol} budget`}
                          isChecked={edit.unlimited}
                          onChange={(e) =>
                            setBountyEdits((prev) => ({
                              ...prev,
                              [bc.token]: { ...edit, unlimited: e.target.checked },
                            }))
                          }
                        />
                        <Text fontSize="xs">Unlimited</Text>
                        {!edit.unlimited && (
                          <NumberInput
                            size="sm"
                            value={edit.cap}
                            onChange={(value) =>
                              setBountyEdits((prev) => ({
                                ...prev,
                                [bc.token]: { ...edit, cap: value },
                              }))
                            }
                            min={0}
                            flex={1}
                          >
                            <NumberInputField aria-label={`${tokenInfo.symbol} spending limit`} placeholder={`Max ${tokenInfo.symbol}`} />
                          </NumberInput>
                        )}
                      </HStack>
                    </Box>
                  );
                })}
                {bountyValidation.length > 0 && (
                  <Alert status="warning" borderRadius="md" fontSize="sm">
                    <AlertIcon />
                    <VStack align="start" spacing={0}>
                      {bountyValidation.map((msg, i) => (
                        <Text key={i}>{msg}</Text>
                      ))}
                    </VStack>
                  </Alert>
                )}
              </>
            )}
          </VStack>
        </ModalBody>
        <ModalFooter flexDirection="column" alignItems="stretch" gap={2}>
          {pendingChanges.length > 1 && (
            <Alert status="info" borderRadius="md" fontSize="xs">
              <AlertIcon />
              You’ll confirm each of the {pendingChanges.length} changes separately.
            </Alert>
          )}
          <HStack justify="flex-end">
            <Button {...taskSecondaryProps} onClick={onClose} isDisabled={saving}>
              Cancel
            </Button>
            <Button
              {...commonsPrimaryProps}
              onClick={handleSave}
              isLoading={saving}
              loadingText={pendingChanges.length > 1 ? `Saving ${pendingChanges.length} changes…` : 'Saving...'}
              isDisabled={pendingChanges.length === 0 || bountyValidation.length > 0}
            >
              Save Changes
            </Button>
          </HStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default EditBudgetModal;

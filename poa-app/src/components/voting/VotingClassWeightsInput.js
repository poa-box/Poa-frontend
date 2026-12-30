/**
 * VotingClassWeightsInput
 * Custom input component for editing voting class weight splits.
 * Used in governance proposals to adjust hybrid voting class slicePct values.
 */

import React, { useEffect } from 'react';
import {
  VStack,
  HStack,
  Box,
  Text,
  Slider,
  SliderTrack,
  SliderFilledTrack,
  SliderThumb,
  Alert,
  AlertIcon,
} from '@chakra-ui/react';

import { usePOContext } from '@/context/POContext';
import { classByIndex, isDirectClass } from '@/lib/voting/votingClasses';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';

function groupInfo(cls, index, asset, tokenLabel) {
  if (isDirectClass(cls)) return { name: 'Membership', detail: 'One vote each', color: 'var(--commons-violet)' };
  if (cls.strategy === 'ERC20_BAL' || cls.strategy === 'PARTICIPATION' || Number(cls.strategy) === 1) {
    const own = !cls.asset || !asset || String(cls.asset).toLowerCase() === String(asset).toLowerCase();
    const balance = own ? tokenLabel : 'balance';
    return {
      name: own ? 'Contributions' : 'Balance',
      detail: cls.quadratic ? 'Weighted by the square root of ' + balance : 'Weighted by ' + balance,
      color: 'var(--commons-link)',
    };
  }
  return { name: 'Voting group ' + (index + 1), detail: cls.quadratic ? 'Quadratic' : '', color: 'var(--commons-muted)' };
}

// Keep at least one point in every group, then round toward the proportional
// targets. Taking all rounding error from a single group can make it negative.
export function redistributeWeights(classes, changed, requested) {
  const weight = Math.min(101 - classes.length, Math.max(1, Math.round(requested)));
  const others = classes.map((cls, i) => i === changed ? 0 : Math.max(0, Number(cls.slicePct) || 0));
  const total = others.reduce((sum, pct) => sum + pct, 0);
  const targets = others.map((pct, i) => i === changed ? weight
    : (100 - weight) * (total ? pct / total : 1 / (classes.length - 1)));
  const result = targets.map(pct => Math.max(1, Math.floor(pct)));
  let delta = 100 - result.reduce((sum, pct) => sum + pct, 0);
  while (delta) {
    const direction = Math.sign(delta);
    let best = -1, priority = -Infinity;
    result.forEach((pct, i) => {
      if (i === changed || pct + direction < 1) return;
      const score = direction * (targets[i] - pct);
      if (score > priority) { best = i; priority = score; }
    });
    if (best < 0) break;
    result[best] += direction;
    delta -= direction;
  }
  return classes.map((cls, i) => ({ ...cls, slicePct: result[i] }));
}

const VotingClassWeightsInput = ({ currentClasses = [], value, onChange }) => {
  const { tokenLabel = DEFAULT_TOKEN_LABEL, participationTokenAddress } = usePOContext();
  const classes = Array.isArray(value) && value.length ? value : currentClasses;
  const groups = classes.map((cls, i) => groupInfo(cls, i, participationTokenAddress, tokenLabel));

  // Sync when currentClasses changes and value is empty
  useEffect(() => {
    if ((!value || value.length === 0) && currentClasses.length > 0) {
      const initial = currentClasses.map(cls => ({ ...cls }));
      onChange(initial);
    }
  }, [currentClasses]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalSlice = classes.reduce((sum, c) => sum + Number(c.slicePct), 0);
  const isValid = totalSlice === 100;

  if (classes.length === 0) {
    return (
      <Alert status="warning" borderRadius="md" bg="orange.50">
        <AlertIcon color="orange.800" />
        <Text fontSize="sm" color="orange.900">
          The voting groups are unavailable. Choose another rule or try again later.
        </Text>
      </Alert>
    );
  }

  return (
    <VStack spacing={3} align="stretch">
      {isValid && (
        <HStack spacing="2px" h={2} borderRadius="md" overflow="hidden" aria-hidden>
          {classes.map((cls, i) => (
            <Box key={cls.classIndex ?? i} h="100%" flex={Number(cls.slicePct)} bg={groups[i].color} />
          ))}
        </HStack>
      )}
      {classes.map((cls, i) => {
        const { detail, name, color } = groups[i];
        const before = classByIndex(currentClasses, cls.classIndex ?? i)?.slicePct;
        const changed = before != null && Number(before) !== Number(cls.slicePct);
        const repeated = groups.filter(group => group.name === name).length > 1;
        const label = repeated ? name + ' ' + (i + 1) : name;
        return (
          <Box key={cls.classIndex ?? i}>
            <HStack justify="space-between">
              <Box>
                <Text fontSize="sm" fontWeight="600" color={color}>{label}</Text>
                {detail && <Text fontSize="13px" color="var(--commons-muted)">{detail}</Text>}
              </Box>
              <Text fontSize="lg" fontWeight="600" color={color} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                {changed && (
                  <Text as="span" fontSize="sm" fontWeight="400" color="var(--commons-muted)" mr={2}>
                    {before}% →
                  </Text>
                )}
                {cls.slicePct}%
              </Text>
            </HStack>
            {classes.length > 1 && (
              <Slider
                aria-label={label} aria-valuetext={cls.slicePct + '%'}
                focusThumbOnChange={false}
                value={Number(cls.slicePct)} min={1} max={101 - classes.length} step={1} minH="36px"
                onChange={val => onChange(redistributeWeights(classes, i, val))}
              >
                <SliderTrack bg="var(--commons-line)"><SliderFilledTrack bg={color} /></SliderTrack>
                <SliderThumb boxSize={5} bg="white" border="2px solid" borderColor={color}
                  _focusVisible={{ outline: '2px solid', outlineColor: color, outlineOffset: '3px' }} />
              </Slider>
            )}
          </Box>
        );
      })}
      {!isValid && <Text role="alert" fontSize="sm" color="red.700">The split totals {totalSlice}%. It must add up to 100%.</Text>}
      {classes.length === 1 && <Text fontSize="sm">A single voting group has all the voting power.</Text>}
    </VStack>
  );
};

export default VotingClassWeightsInput;

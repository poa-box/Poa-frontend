import React from 'react';
import { Box, HStack, Text } from '@chakra-ui/react';

export const ACCENT = {
  in: '#168362',
  out: '#8154c7',
  gas: '#337ab5',
  attention: '#a86107',
};
export const INK = {
  primary: 'var(--commons-ink, #141928)',
  secondary: '#424b60',
  muted: 'var(--commons-muted, #565e6f)',
};
export const HAIRLINE = '1px solid var(--commons-line, #e1e4ea)';
export const TABULAR = { fontVariantNumeric: 'tabular-nums' };
export const eyebrowStyle = { fontSize: '13px', fontWeight: '600', color: INK.muted };

export const SeriesDot = ({ color, size = '8px' }) => (
  <Box aria-hidden w={size} h={size} borderRadius="full" bg={color} flexShrink={0} />
);

export function SectionHeader({ children, meta, after, mb = 4 }) {
  return (
    <HStack spacing={2} mb={mb} justify="space-between" flexWrap="wrap" pb={3} borderBottom={HAIRLINE}>
      <Text as="h2" fontFamily="var(--commons-heading)" fontWeight="690" fontSize="clamp(21px, 1.8vw, 26px)"
        lineHeight="1.25" letterSpacing="-0.037em" color={INK.primary}>
        {children}
      </Text>
      {after}
      {meta && <Text fontSize="sm" color={INK.muted} sx={TABULAR}>{meta}</Text>}
    </HStack>
  );
}

export const UnitSpan = ({ children }) => (
  <Text as="span" fontSize="0.6em" fontWeight="semibold" color={INK.muted} ml="0.35em">
    {children}
  </Text>
);

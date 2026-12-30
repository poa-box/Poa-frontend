import { Box, Button, Text } from '@chakra-ui/react';
import { useRouter } from 'next/router';
import { FiArrowRight, FiChevronDown, FiMail } from 'react-icons/fi';
import useOnboardingColors from '@/components/shared/useOnboardingColors';
import { useOrgName } from '@/hooks/useOrgName';
import { orgUrl } from '@/util/orgUrl';

// The join page already reads the verified invitation list to choose its
// available routes. A second read here can race it (and repeat every fallback).
export default function EmailInviteCard({ summary, variant }) {
  const router = useRouter();
  const org = useOrgName();
  const colors = useOnboardingColors();
  const { status, domains = [], emailCount, roleNames = [] } = summary || {};
  if (status !== 'active' && status !== 'degraded') return null;
  const soleDomain = status === 'active' && domains.length === 1 && !emailCount && domains[0].domain;

  return (
    <Box w="full" overflowWrap="anywhere" fontSize="sm" color={colors.ink}>
      {variant !== 'join-details' && (
        <>
          <Text mb={2} fontWeight="600">
            {soleDomain ? `Do you use @${soleDomain}?` : 'Have an email invitation?'}
          </Text>
          <Button
            onClick={() => router.push(orgUrl(org, 'claim'))}
            isDisabled={!org}
            width="100%"
            variant="outline"
            minH="46px"
            color={colors.link}
            borderColor={colors.line}
            _hover={{ bg: colors.soft }}
            _focusVisible={{ boxShadow: colors.focusRing }}
            leftIcon={<FiMail />}
            rightIcon={<FiArrowRight />}
            justifyContent="space-between"
            fontWeight="600"
            whiteSpace="normal"
          >
            Continue with email
          </Button>
        </>
      )}
      <Box as="details" color={colors.muted} sx={{ '&[open] summary svg': { transform: 'rotate(180deg)' } }}>
        <Box as="summary" display="flex" alignItems="center" justifyContent="space-between" gap={3}
          minH="44px" cursor="pointer" borderRadius="md" color={colors.link}
          _focusVisible={{ boxShadow: colors.focusRing }}
          sx={{ listStyle: 'none', '&::-webkit-details-marker': { display: 'none' } }}>
          Who can join by email?
          <FiChevronDown aria-hidden />
        </Box>
        {status === 'active' ? (
          <>
            {domains.length > 0 && (
              <Box as="ul" listStyleType="none" m={0} mb={2} p={0}>
                {domains.map(({ domain, roleNames: roles }) => (
                  <Box as="li" key={domain} py={1}>
                    <strong>@{domain}</strong>{roles?.length > 0 && ` → ${roles.join(', ')}`}
                  </Box>
                ))}
              </Box>
            )}
            {emailCount > 0 && (
              <Text mb={2}>If you received a personal invitation, use the address it was sent to.</Text>
            )}
            {roleNames.length > 0 && (!domains.length || emailCount > 0) && (
              <Text mb={2}>Available roles include {roleNames.join(', ')}.</Text>
            )}
            <Text>You can join without a vote or a member’s vouch.</Text>
          </>
        ) : (
          <Text>We couldn’t load the list. If you have an invitation, try the address it was sent to.</Text>
        )}
      </Box>
    </Box>
  );
}

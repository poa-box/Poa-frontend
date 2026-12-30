import React from 'react';
import {
  Box, Button, Container, Flex, Grid, Heading, Text,
  VStack,
} from '@chakra-ui/react';
import OrgLogo from '@/components/common/OrgLogo';
import styles from '@/components/join/Join.module.css';
import useOnboardingColors from '@/components/shared/useOnboardingColors';
import { useWalletUI } from '@/context/WalletContext';
import WalletActionButton from '@/components/common/WalletActionButton';
import { FiArrowRight, FiMail } from 'react-icons/fi';
import { FaFingerprint, FaWallet } from 'react-icons/fa';

export function JoinLayout({ orgName, logoUrl, isAuthenticated, isVouching, children, invite, holdsAutoJoinRoles, roles }) {
  const colors = useOnboardingColors();
  const { ink, muted, line, surface } = colors;
  const publicJoin = !isAuthenticated && !isVouching;
  return (
    <Box as="main" className="poa-commons" minH="calc(100vh - var(--commons-nav-height))"
      background={isAuthenticated ? surface : 'var(--commons-paper)'} color="var(--commons-ink)" _dark={{ color: ink }}
      textAlign="left" pb={{ base: 10, lg: 16 }}>
      <Container maxW={isAuthenticated ? '1180px' : '1040px'} px={{ base: 5, md: 8 }} pt={{ base: 6, md: 8, lg: 10 }}>
        <Grid data-tour="join-content" templateColumns={{ base: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) minmax(0, 46%)' }}
          templateRows={{ lg: 'min-content 1fr' }} columnGap={{ lg: 14 }} rowGap={5} alignItems="start">
          <Box minW={0}>
            <Flex gap={4} align="center">
              <OrgLogo name={orgName} logoUrl={logoUrl} className={styles.logo} />
              <Heading as="h1" fontFamily="var(--commons-heading)" letterSpacing="-.04em" lineHeight={1.12}
                fontSize={{ base: '26px', md: '34px' }} overflowWrap="anywhere">
                {isVouching ? `Vouch at ${orgName}` : publicJoin ? `Join ${orgName}` : orgName}
              </Heading>
            </Flex>
            {isVouching && (
              <Text mt={4} color={muted} fontSize="sm" lineHeight="1.6">
                Check the person and role before you vouch. Only vouch for someone you trust.
              </Text>
            )}
          </Box>
          <Box
            gridColumn={{ lg: 2 }} gridRow={{ lg: '1 / 3' }}
            bg={surface} border="1px solid" borderColor={line} borderRadius="16px"
            minW={0} p={{ base: 5, md: 7 }}
            sx={{
              '.chakra-button': { whiteSpace: 'normal' },
              '.chakra-heading': { overflowWrap: 'anywhere' },
              '.chakra-form__label': { color: ink },
              '.chakra-input': { color: ink, _placeholder: { color: muted } },
              '.chakra-select, .chakra-textarea': {
                bg: surface, color: ink, borderColor: line,
                _placeholder: { color: muted },
                _focus: { borderColor: colors.accent, boxShadow: colors.inputFocusRing },
              },
            }}
          >
            {children}
            {invite && (
              <Box mt={4} pt={4} borderTop="1px solid" borderColor={line}>
                {isVouching || holdsAutoJoinRoles ? (
                  <Box as="details">
                    <Box as="summary" fontSize="sm" fontWeight="600" color={colors.link} cursor="pointer" py={2}>
                      Email invitations
                    </Box>
                    <Box pt={2}>{invite}</Box>
                  </Box>
                ) : invite}
              </Box>
            )}
          </Box>
          {roles && <Box gridColumn="1" minW={0} pb={5}>{roles}</Box>}
        </Grid>
      </Container>
    </Box>
  );
}

export function JoinWalletOption() {
  const colors = useOnboardingColors();
  const { muted } = colors;
  const { account, chain, openConnectModal, openChainModal } = useWalletUI();
  return (
    <WalletActionButton
      variant="ghost" color={muted} size="sm" minH="44px" width="100%"
      leftIcon={<FaWallet size={13} />} fontWeight="500"
      _hover={{ bg: colors.soft, color: colors.ink }}
      _focusVisible={{ boxShadow: colors.focusRing }}
      action={account && chain?.unsupported ? openChainModal : openConnectModal}
    >
      {account && chain?.unsupported ? 'Switch network' : 'Use a wallet instead'}
    </WalletActionButton>
  );
}

export function JoinSignIn({ onSignIn }) {
  const colors = useOnboardingColors();
  const { muted, link } = colors;
  return (
    <Flex justify="center" align="center" flexWrap="wrap" gap={1} fontSize="sm" color={muted}>
      <Text>Already have an account?</Text>
      <Button variant="link" color={link} size="sm" minH="44px" onClick={onSignIn}>Sign in</Button>
    </Flex>
  );
}

export function JoinAccountStart({ roleName, accountBeforeVouch, onCreate, onSignIn, isVouching, isDisabled = false }) {
  const colors = useOnboardingColors();
  const { ink, muted, primary: buttonBg, primaryText: buttonInk, hover: buttonHover } = colors;
  if (isVouching) {
    return (
      <VStack align="stretch" spacing={3}>
        <Heading as="h2" fontSize="xl" fontFamily="var(--commons-heading)">Sign in to vouch</Heading>
        <Text color={muted} fontSize="sm">Use your existing account so we can check whether you can vouch for this role.</Text>
        <Button onClick={onSignIn} bg={buttonBg} color={buttonInk} _hover={{ bg: buttonHover }} minH="48px">Sign in</Button>
        <JoinWalletOption />
        <Button onClick={onCreate} isDisabled={isDisabled} variant="link" color={colors.link} minH="44px">Create account</Button>
      </VStack>
    );
  }
  return (
    <VStack spacing={2} align="stretch">
      <Box>
        <Heading as="h2" fontSize={{ base: '21px', md: '24px' }} fontWeight="600" letterSpacing="-0.035em" lineHeight="1.2" color={ink} overflowWrap="anywhere" fontFamily="var(--commons-heading)">Get started</Heading>
        {accountBeforeVouch && (
          <Text mt={2} fontSize="sm" color={muted}>
            Create your account first. Then ask a member to vouch for you using your personal link.
          </Text>
        )}
        {roleName && <Text mt={2} color={muted} fontSize="sm" overflowWrap="anywhere">Create an account to join as {roleName}.</Text>}
      </Box>
      <Box mt={2}>
        <Button onClick={onCreate} isDisabled={isDisabled} width="100%" height="48px" colorScheme="amethyst" bg={buttonBg} color={buttonInk} _hover={{ bg: buttonHover }} _focusVisible={{ boxShadow: colors.focusRing }} borderRadius="lg" fontSize="md" fontWeight="600" leftIcon={<FaFingerprint />} rightIcon={<FiArrowRight />} justifyContent="space-between" px={5}>Create account</Button>
        <Text fontSize="sm" color={muted} textAlign="center" mt={2}>Use your face, fingerprint or device PIN.</Text>
      </Box>
      <JoinSignIn onSignIn={onSignIn} />
      <JoinWalletOption />
    </VStack>
  );
}

export function JoinInvitationStart({ orgName, status, hasError, onClaim, onRetry, isAuthenticated, onSignIn, children }) {
  const colors = useOnboardingColors();
  const canClaim = status === 'active' || status === 'degraded';
  const unavailable = hasError || status === 'unknown';
  const checking = status === 'loading';

  return (
    <VStack spacing={5} align="stretch">
      <Box>
        <Heading as="h2" fontSize={{ base: '21px', md: '24px' }} fontWeight="600" letterSpacing="-0.035em" lineHeight="1.2">
          {unavailable ? 'Membership options unavailable' : canClaim ? `Join ${orgName} by email` : checking ? 'Checking invitations' : 'Membership by invitation'}
        </Heading>
        <Text color={colors.muted} fontSize="sm" lineHeight="1.8" mt={3}>
          {unavailable
            ? 'We couldn’t check how to join this community. Please try again.'
            : canClaim
              ? 'Use the email address on your invitation. You won’t need a member to vouch for you.'
              : checking
                ? 'We’re checking this community’s email invitations.'
                : status === 'dormant'
                  ? 'Email invitations aren’t open right now. Ask a member how to join.'
                  : 'This community isn’t accepting direct signups. Ask a member about joining.'}
        </Text>
      </Box>
      {!unavailable && canClaim && (
        <Button onClick={onClaim} width="100%" minH="48px" colorScheme="amethyst" bg={colors.primary} color={colors.primaryText} _hover={{ bg: colors.hover }} _focusVisible={{ boxShadow: colors.focusRing }} borderRadius="lg" fontSize="md" fontWeight="600" leftIcon={<FiMail />}>
          Continue with email
        </Button>
      )}
      {!unavailable && canClaim && children}
      {unavailable && <Button onClick={onRetry} variant="outline" colorScheme="amethyst">Try again</Button>}
      {checking && !unavailable && <Button isLoading loadingText="Checking invitations…" variant="ghost" color={colors.muted} />}
      {!isAuthenticated && <JoinSignIn onSignIn={onSignIn} />}
    </VStack>
  );
}

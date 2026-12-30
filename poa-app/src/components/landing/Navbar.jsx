import React, { useId, useRef, startTransition } from "react";
import Link from "next/link";
import {
  Flex,
  HStack,
  Text,
  Button,
  Image,
  Box,
  VStack,
  IconButton,
  useDisclosure,
} from "@chakra-ui/react";
import { HiMenu, HiX } from "react-icons/hi";

const NAV_LINKS = [
  { label: "About", href: "/about" },
  { label: "Docs", href: "/docs" },
  { label: "Browse", href: "/explore" },
  { label: "Protocol", href: "/protocol" },
  { label: "Create", href: "/create" },
];

const focusStyle = { outline: "2px solid", outlineColor: "warmGray.800", outlineOffset: "2px" };

const Navbar = ({
  mounted,
  isAuthHydrated = true,
  isPasskeyUser,
  isConnected,
  isAuthenticated,
  accountMenuItem,
  onSignInOpen,
}) => {
  const { isOpen, onToggle, onClose } = useDisclosure();
  const toggleRef = useRef(null);
  const panelId = useId();
  const showSignIn = mounted && isAuthHydrated && !isPasskeyUser && !isConnected && !isAuthenticated;
  const action = showSignIn
    ? { text: "Sign In", onClick: onSignInOpen }
    : mounted && isAuthenticated
      ? accountMenuItem
      : !isAuthHydrated ? { text: "Account", onClick: onSignInOpen } : null;

  function dismissMenu() {
    onClose();
    toggleRef.current?.focus();
  }

  function accountButton(mobile) {
    if (!action) return null;
    return (
      <Button
        size="sm" minH="44px" minW="88px" mt={mobile ? 2 : 0}
        variant={showSignIn ? "solid" : "outline"}
        bg={showSignIn ? "warmGray.900" : "white"}
        color={showSignIn ? "white" : "warmGray.800"}
        borderColor="warmGray.200" borderRadius="full"
        _hover={{ bg: showSignIn ? "warmGray.800" : "warmGray.50" }}
        _focusVisible={focusStyle}
        isDisabled={!action.onClick}
        onClick={() => {
          // Give account dialogs a visible return target when the menu closes.
          if (mobile) dismissMenu();
          if (action.onClick) startTransition(action.onClick);
        }}
      >
        {action.text}
      </Button>
    );
  }

  function links(mobile) {
    return NAV_LINKS.map(({ href, label }) => (
      <Flex
        key={href} as={Link} href={href} align="center" minH="44px"
        px={mobile ? 3 : 2} fontSize="sm" fontWeight="500" color="warmGray.700"
        borderRadius="md" _hover={{ bg: "warmGray.100", color: "warmGray.900" }}
        _focusVisible={focusStyle} onClick={mobile ? onClose : undefined}
      >
        {label}
      </Flex>
    ));
  }

  return (
    <Box
      as="nav" aria-label="Main" position="fixed" top={0} left={0} zIndex={20}
      w="100%" py={2} pointerEvents="none"
      onKeyDown={(event) => {
        if (isOpen && event.key === "Escape") {
          event.preventDefault();
          dismissMenu();
        }
      }}
      onBlur={(event) => {
        if (isOpen && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onClose();
      }}
    >
      <Flex
        maxW="container.lg" mx="auto" px={[3, 4, 6]} py={1}
        justify="space-between" align="center" borderRadius="full"
        bg="white" border="1px solid" borderColor="warmGray.200" pointerEvents="auto"
      >
        <HStack as={Link} href="/" aria-label="Poa home" spacing={1.5} minH="44px" _focusVisible={focusStyle}>
          <Image src="/images/poa_logo.webp" alt="" h={["24px", "28px", "32px"]} />
          <Text as="span" fontWeight="700" fontSize={["sm", "md"]} color="warmGray.900">Poa</Text>
        </HStack>
        <HStack spacing={1} display={["none", "none", "flex"]}>
          {links(false)}
        </HStack>
        <Box display={["none", "none", "block"]} minW={onSignInOpen ? "136px" : 0} textAlign="right">
          {accountButton(false)}
        </Box>
        <IconButton
          ref={toggleRef} display={["flex", "flex", "none"]}
          icon={isOpen ? <HiX size={20} /> : <HiMenu size={20} />}
          variant="ghost" boxSize="44px" color="warmGray.800"
          aria-label="Toggle navigation" aria-expanded={isOpen} aria-controls={panelId}
          onClick={onToggle} _hover={{ bg: "warmGray.100" }} _focusVisible={focusStyle} borderRadius="full"
        />
      </Flex>
      <Box
        id={panelId} hidden={!isOpen} display={{ base: isOpen ? "block" : "none", md: "none" }}
        mx={[3, 4]} mt={2} p={3} maxH="calc(100dvh - 80px)" overflowY="auto"
        borderRadius="xl" bg="white" border="1px solid" borderColor="warmGray.200"
        boxShadow="md" pointerEvents="auto"
      >
        <VStack spacing={0} align="stretch">
          {links(true)}
          {accountButton(true)}
        </VStack>
      </Box>
    </Box>
  );
};

export default Navbar;

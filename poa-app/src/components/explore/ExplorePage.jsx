import { useTransactionWithNotification } from '@/hooks/useTransactionWithNotification';
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import { useAccount } from "@/context/WalletContext";
import { useConnectModal } from "@/context/WalletContext";
import {
  Button, Flex, Image, Modal, ModalBody, ModalCloseButton, ModalContent,
  ModalFooter, ModalHeader, ModalOverlay, Skeleton, Text, useDisclosure,
} from "@chakra-ui/react";
import { FiArrowRight, FiMap, FiSearch, FiX } from "react-icons/fi";
import { MarketingRoot } from "@/components/marketing/primitives";
import MarketingNav from "@/components/marketing/chrome/MarketingNav";
import MarketingFooter from "@/components/marketing/chrome/MarketingFooter";
import useLandingInflows from "@/hooks/useLandingInflows";
import styles from "@/components/explore/ExplorePage.module.css";
import SignInModal from "@/components/passkey/SignInModal";
import { getVisitUrlForOrg } from "@/config/hostDefaultOrg";
import { useAuth } from '@/context/authState';
import { useIPFScontext } from "@/context/ipfsContext";
import { classifyIpfsImageSource } from "@/hooks/useIpfsImage";
import { useProfileHubContext } from "@/context/profileHubContext";
import { useTour } from "@/features/tour";
import { useGlobalAccount } from "@/hooks/useGlobalAccount";
import { getNetworkByChainId } from '@/config/networks';
import { isHiddenOrg } from "@/util/hiddenOrgs";

const SignupModal = dynamic(() => import("@/components/account/SignupModal"), { ssr: false });

const AVATAR_COLORS = [
  ["#F5E6DB", "#8C492E"],
  ["#E6EBDF", "#516141"],
  ["#E8E3EF", "#66527E"],
  ["#E0E9ED", "#436675"],
  ["#F2E3E6", "#8D5361"],
];

function OrgAvatar({ org }) {
  const { safeFetchFromIpfs, safeFetchImageFromIpfs } = useIPFScontext();
  const [imageUrl, setImageUrl] = useState(null);
  const [imageError, setImageError] = useState(false);
  const { id: name, logoCid } = org;
  // Only fall back to the metadata file if the directory has no metadata.
  const logoHash = org.aboutInfo == null ? org.logoHash : null;
  const colorIndex = Array.from(name).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0);
  const [background, color] = AVATAR_COLORS[colorIndex % AVATAR_COLORS.length];

  useEffect(() => {
    let cancelled = false;
    setImageUrl(null);
    setImageError(false);

    async function loadLogo() {
      try {
        const cid = logoCid || (logoHash && (await safeFetchFromIpfs(logoHash))?.logo);
        const source = classifyIpfsImageSource(cid);
        if (cancelled || source.kind !== 'ipfs') return;
        const url = await safeFetchImageFromIpfs(source.value);
        if (!cancelled && url) setImageUrl(url);
      } catch {
        // The initial remains visible when an organization's logo is unavailable.
      }
    }

    loadLogo();
    return () => { cancelled = true; };
  }, [logoHash, logoCid, safeFetchFromIpfs, safeFetchImageFromIpfs]);

  return (
    <Flex
      className={styles.avatar} flexShrink={0} borderRadius={imageUrl && !imageError ? "9px" : "full"} overflow="hidden"
      align="center" justify="center" bg={imageUrl && !imageError ? "white" : background}
      color={color} aria-hidden="true"
    >
      {imageUrl && !imageError ? (
        <Image src={imageUrl} alt="" w="100%" h="100%" objectFit="contain" onError={() => setImageError(true)} />
      ) : (
        <Text fontSize="22px" fontWeight="600" textTransform="uppercase">{Array.from(name.trim())[0]}</Text>
      )}
    </Flex>
  );
}

function countLabel(value, label) {
  if (!(Number.isSafeInteger(value) && value >= 0) && !(typeof value === 'string' && /^\d+$/.test(value))) return null;
  const count = BigInt(value);
  return `${count.toLocaleString('en-US')} ${label}${count === 1n ? '' : 's'}`;
}

function Figures({ org }) {
  const { taskCounts, totalMembers } = org;
  return (
    <div className={styles.figures}>
      <div>{countLabel(totalMembers, 'member') || 'Members —'}</div>
      <div aria-busy={taskCounts === undefined}>
        {taskCounts === undefined ? 'Loading tasks…' : countLabel(taskCounts?.open, 'open task') || 'Open tasks unavailable'}
        {taskCounts != null && <small>{countLabel(taskCounts.total, 'total task') || 'Total tasks unavailable'}</small>}
      </div>
    </div>
  );
}

function OrgRow({ org, onAbout }) {
  return (
    <article className={styles.row}>
      <OrgAvatar org={org} />
      <div className={styles.copy}>
        <h2>
          <button type="button" aria-label={`About ${org.id}`} aria-haspopup="dialog" onClick={() => onAbout(org)}>
            {org.id}
          </button>
        </h2>
        {typeof org.aboutInfo?.description === 'string' && org.aboutInfo.description && <p>{org.aboutInfo.description}</p>}
      </div>
      <Figures org={org} />
      <Link prefetch={false} className={styles.visit} href={getVisitUrlForOrg(org.id)} aria-label={`Visit ${org.id}`}>
        <FiArrowRight size={23} aria-hidden="true" />
      </Link>
    </article>
  );
}

function PublicFigures() {
  const [requested, setRequested] = useState(false);
  const inflows = useLandingInflows(requested);
  return (
    <details className={styles.notes} onToggle={event => {
      if (event.currentTarget.open) setRequested(true);
    }}>
      <summary>About the public figures</summary>
      <p>Member counts reflect current membership. Total tasks include open, assigned, submitted and completed work.</p>
      <p role="status">
        Total inflows across Poa · {inflows.isLoading ? 'Loading…' : inflows.formattedUsd || 'Unavailable'}
        {inflows.status === 'unavailable' && <span> · We couldn’t verify every deposit. Try again later.</span>}
      </p>
      {inflows.status === 'unavailable' && <button type="button" onClick={inflows.retry}>Retry inflows</button>}
      <p>Inflows include recorded deposits for organization funds, task payments and fee sponsorship. We estimate their value in US dollars at current exchange rates.</p>
      <Link prefetch={false} href="/protocol/">About protocol activity</Link>
    </details>
  );
}

export default function ExplorePage() {
  const router = useRouter();
  const { perpetualOrganizations, isLoading: isOrgsLoading, isComplete, unavailableChains = [], refetch } = useProfileHubContext();
  const { isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { hasAccount, isLoading: isAccountLoading, isUnavailable: isAccountUnavailable, refetchAccount } = useGlobalAccount();
  const { isPasskeyUser, isAuthenticated, isAuthHydrated } = useAuth();
  const { startTour } = useTour();
  const [searchTerm, setSearchTerm] = useState("");
  const searchRef = useRef(null);
  const [selection, setSelection] = useState(null);
  const [mounted, setMounted] = useState(false);
  const { isOpen, onOpen, onClose } = useDisclosure();
  // Indexed refresh runs after the dialog closes, so its owner stays mounted.
  const { executeWithNotification } = useTransactionWithNotification();
  const signup = useDisclosure();
  const { isOpen: isSignInOpen, onOpen: onSignInOpen, onClose: onSignInClose } = useDisclosure();

  useEffect(() => { setMounted(true); }, []);

  const getAccountMenuItem = () => {
    if (!isAuthHydrated) return { text: "Account", onClick: onSignInOpen };
    if (mounted && isPasskeyUser) return { text: "My Account", onClick: () => router.push("/account") };
    if (!isConnected) return { text: "Connect Wallet", onClick: openConnectModal };
    if (isAccountLoading) return { text: "Loading…" };
    if ((isAccountUnavailable || hasAccount == null) && !hasAccount) return { text: "Retry Account", onClick: refetchAccount };
    if (hasAccount) return { text: "My Account", onClick: () => router.push("/account") };
    return { text: "Sign Up", onClick: signup.onOpen };
  };

  const query = searchTerm.trim().toLowerCase();
  const organizations = perpetualOrganizations.filter((org) => !isHiddenOrg(org.id));
  const selectedOrg = selection && organizations.find(org =>
    org.chainId === selection.chainId && (org.orgId || org.id) === (selection.orgId || selection.id)
  );
  const filteredOrganizations = organizations.filter((org) =>
    org.id.toLowerCase().includes(query) || (typeof org.aboutInfo?.description === 'string' && org.aboutInfo.description.toLowerCase().includes(query))
  );

  const totalLabel = `${organizations.length} ${organizations.length === 1 ? "organization" : "organizations"}`;
  const resultCount = isComplete
    ? (query ? `${filteredOrganizations.length} of ${totalLabel}` : totalLabel)
    : `${filteredOrganizations.length} available`;

  const openAbout = (org) => {
    setSelection(org);
    onOpen();
  };

  const clearSearch = () => {
    setSearchTerm("");
    searchRef.current?.focus();
  };

  return (
    <>

      <MarketingRoot className="pa-explore">
        <MarketingNav
          mounted={mounted} isAuthHydrated={isAuthHydrated} isPasskeyUser={isPasskeyUser} isConnected={isConnected}
          isAuthenticated={isAuthenticated} accountMenuItem={getAccountMenuItem()} onSignInOpen={onSignInOpen}
        />
        {signup.isOpen && <SignupModal executeWithNotification={executeWithNotification} isOpen onClose={signup.onClose} />}
        <SignInModal variant="marketing" isOpen={isSignInOpen} onClose={onSignInClose} />

        <main id="main" className={`pa-shell ${styles.directory}`}>
          <div className={styles.intro}>
            <h1>Find a group.</h1>
            <div className={styles.search}>
              <FiSearch size={22} aria-hidden="true" />
              <input
                ref={searchRef} type="search" aria-label="Search organizations" placeholder="Search organizations"
                value={searchTerm} onChange={event => setSearchTerm(event.target.value)}
              />
              {searchTerm && (
                <button type="button" aria-label="Clear search" onClick={clearSearch}><FiX size={20} /></button>
              )}
            </div>
          </div>
          <p className={styles.way}>Explore the work and rules of an organization before you join.</p>
          <div className={styles.summary}>
            <span role="status">{isOrgsLoading ? "Loading…" : resultCount}</span>
            <span>Current members and tasks</span>
          </div>
          {!isComplete && (!isOrgsLoading || organizations.length > 0) && (
            <div className={styles.notice} role="status">
              <p>Some organizations are unavailable{unavailableChains.length > 0 ? ` on ${unavailableChains.map(id => getNetworkByChainId(id)?.name || 'another network').join(', ')}` : ''}.</p>
              <Button size="sm" variant="outline" onClick={refetch} isLoading={isOrgsLoading}>Try again</Button>
            </div>
          )}
          <section aria-label="Organizations" aria-busy={isOrgsLoading}>
            {isOrgsLoading && !filteredOrganizations.length ? (
              [0, 1, 2].map(index => (
                <Flex key={index} gap={6} py={8} align="center" aria-hidden="true">
                  <Skeleton boxSize="44px" borderRadius="9px" />
                  <Skeleton h="40px" w="55%" />
                </Flex>
              ))
            ) : filteredOrganizations.length ? (
              filteredOrganizations.map(org => (
                <OrgRow key={`${org.chainId}:${org.orgId || org.id}`} org={org} onAbout={openAbout} />
              ))
            ) : (
              <div className={styles.empty}>
                <h2>{!isComplete ? "Organizations unavailable" : query ? "No matches yet" : "No organizations yet"}</h2>
                <p>{!isComplete ? "Try again to load the remaining organizations." : query ? "Try another name or keyword." : "Check back soon."}</p>
                {query && <button type="button" onClick={clearSearch}>Clear search</button>}
              </div>
            )}
          </section>
          <PublicFigures />
        </main>
        <MarketingFooter />
      </MarketingRoot>

      <Modal isOpen={isOpen && !!selectedOrg} onClose={onClose} size={{ base: "full", md: "xl" }} isCentered scrollBehavior="inside">
        <ModalOverlay bg="blackAlpha.400" />
        <ModalContent bg="#fffdf4" color="#171721" fontFamily="'Public Sans', sans-serif" borderRadius={{ base: 0, md: "12px" }}>
          <ModalHeader pt={7} pr={12}>
            {selectedOrg && <OrgAvatar org={selectedOrg} />}
            <Text mt={4} fontFamily="'Bricolage Grotesque', sans-serif" fontSize="36px" lineHeight="1.1" letterSpacing="-0.045em" overflowWrap="anywhere">
              {selectedOrg?.id}
            </Text>
          </ModalHeader>
          <ModalCloseButton top={4} right={4} />
          <ModalBody className={styles.detail}>
            {typeof selectedOrg?.aboutInfo?.description === 'string' && selectedOrg.aboutInfo.description && (
              <Text whiteSpace="pre-wrap" overflowWrap="anywhere">{selectedOrg.aboutInfo.description}</Text>
            )}
            {selectedOrg && <Figures org={selectedOrg} />}
            <p>Each group sets its own requirements. Visit the organization to check its current roles and joining instructions.</p>
            <Link prefetch={false} href="/docs/join/">Read the joining guide</Link>
          </ModalBody>
          <ModalFooter py={6} gap={3} flexWrap="wrap">
            <Button
              variant="outline" borderColor="#171721" leftIcon={<FiMap />} flex={1}
              onClick={() => {
                if (!selectedOrg?.id) return;
                onClose();
                startTour(selectedOrg.id);
              }}
            >
              Take a tour
            </Button>
            {selectedOrg && (
              <Button
                as={Link} href={getVisitUrlForOrg(selectedOrg.id)} flex={1} bg="#171721" color="white"
                rightIcon={<FiArrowRight />} _hover={{ bg: "warmGray.800" }}
              >
                Visit
              </Button>
            )}
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  );
}

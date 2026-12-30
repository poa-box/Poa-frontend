/**
 * /votes — the Vote archive.
 *
 * Wave 2: swaps the old Hybrid/Democracy tabs for the same [All | Binding |
 * Polls] filter chips as the board, renders the canonical ProposalCard, and
 * opens the same PollDetail via ?poll= (keeping userDAO). Search / sort /
 * load-more are preserved. Completed cards show results (policy: closed =
 * visible).
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  Box,
  Container,
  VStack,
  HStack,
  Flex,
  SimpleGrid,
  Input,
  InputGroup,
  InputLeftElement,
  Select,
  Button,
  Text,
  IconButton,
  Center,
  Skeleton,
} from "@chakra-ui/react";
import CommunityLoadingState from "@/components/shared/CommunityLoadingState";
import { SearchIcon, ArrowBackIcon } from "@chakra-ui/icons";
import { useRouter } from "next/router";

import Navbar from "@/templateComponents/studentOrgDAO/NavBar";
import { usePOContext } from "@/context/POContext";
import { useVotingContext } from "@/context/VotingContext";
import { useOrgTheme } from '@/hooks/useOrgTheme';
import { useVoteLanes } from '@/hooks/useVoteLanes';
import { usePollNavigation } from "@/hooks/usePollNavigation";
import { useVoteActions } from "@/hooks/useVoteActions";
import { useOrgName } from "@/hooks/useOrgName";
import styles from "@/components/voting/Voting.module.css";
import { ProposalCard } from "@/components/voting/ProposalCard";
import { DeferredPollDetail } from "@/components/voting/DeferredPollDetail";
import { orgUrl } from "@/util/orgUrl";
import { useOrgGate } from "@/components/shared/OrgDeadEnd";
import { BINDING_BADGE, POLL_BADGE, confirmedWinningOption, outcomeProblem } from "@/config/votingVocabularyCore";

const ITEMS_PER_PAGE = 12;
const FILTERS = [
  { key: "all", label: "All" },
  { key: "binding", label: "Binding" },
  { key: "polls", label: "Polls" },
];

const VotingHistoryPage = () => {
  const router = useRouter();
  const userDAO = useOrgName();
  const orgGate = useOrgGate();

  const {
    poContextLoading,
    poMembers,
    votingContractAddress,
    directDemocracyVotingContractAddress,
  } = usePOContext();
  const { pageBackground } = useOrgTheme();
  const {
    democracyVotingOngoing,
    democracyVotingCompleted,
    hybridVotingOngoing,
    hybridVotingCompleted,
    votingType: PTVoteType,
    refetch,
    resolveMissingPoll,
    loadMoreProposals,
    loadingMoreProposals,
    hasMoreProposals,
  } = useVotingContext();

  // The archive shows completed proposals from the shared feed.
  const { all, loading, error } = useVoteLanes();
  const completed = useMemo(() => all.filter((p) => !p.isOngoing), [all]);

  const { kind, result, sort, q } = router.query;
  const filter = FILTERS.some(({ key }) => key === kind) ? kind : "all";
  const statusFilter = ["valid", "invalid"].includes(result) ? result : "all";
  const sortOrder = ["votes", "oldest"].includes(sort) ? sort : "newest";
  const [draft, setDraft] = useState(null);
  const searchQuery = draft ?? (typeof q === "string" ? q : "");
  // Restore the visible window without requesting older records on page load.
  const page = typeof router.query.page === "string" && /^[1-9]\d{0,4}$/.test(router.query.page)
    ? Number(router.query.page)
    : 1;
  const displayCount = draft === null ? page * ITEMS_PER_PAGE : ITEMS_PER_PAGE;
  const [moreFailed, setMoreFailed] = useState(false);
  const currentArchive = useRef(router.asPath);
  useEffect(() => {
    currentArchive.current = router.asPath;
    return () => { currentArchive.current = null; };
  }, [router.asPath]);

  // Keep poll links and organization aliases intact when changing the archive.
  const changeView = useCallback((changes) => {
    const query = { ...router.query, q: searchQuery, ...changes };
    for (const key of ["kind", "result", "sort", "q"]) {
      if (!query[key] || (key !== "q" && query[key] === "all") ||
          (key === "sort" && query[key] === "newest")) delete query[key];
    }
    delete query.page;
    setMoreFailed(false);
    router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  }, [router, searchQuery]);

  useEffect(() => {
    if (draft === null || router.query.poll) return;
    if (draft === (q ?? "")) {
      setDraft(null);
      return;
    }
    const timer = setTimeout(() => changeView({}), 300);
    return () => clearTimeout(timer);
  }, [draft, q, router.query.poll, changeView]);

  // The same PollDetail surface as the board, driven by ?poll= + userDAO.
  const {
    selectedPoll,
    votingTypeSelected,
    handlePollClick,
    getContractAddressForVotingType,
    isDetailOpen,
    onDetailClose,
  } = usePollNavigation({
    democracyVotingOngoing,
    democracyVotingCompleted,
    hybridVotingOngoing,
    hybridVotingCompleted,
    PTVoteType,
    resolveMissingPoll,
  });

  // The archive lists completed votes, but its PollDetail is not read-only: a
  // `?poll=` deep link resolves against the ongoing arrays too, and a
  // still-Active expired proposal can surface here. Both handlers are wired for
  // the same reason — a ballot or a "Count the votes" button with no handler
  // behind it would report success without sending a transaction.
  const { handleVote, handleFinalize } = useVoteActions(votingTypeSelected);

  // PollDetail must render LIVE data — selectedPoll is a click-time snapshot;
  // optimistic votes / 30s polling refreshes only reach the context arrays.
  const livePoll = useMemo(() => {
    if (!selectedPoll) return null;
    const all = [
      ...hybridVotingOngoing,
      ...hybridVotingCompleted,
      ...democracyVotingOngoing,
      ...democracyVotingCompleted,
    ];
    return all.find((p) => p.id === selectedPoll.id) || selectedPoll;
  }, [selectedPoll, hybridVotingOngoing, hybridVotingCompleted, democracyVotingOngoing, democracyVotingCompleted]);

  const processedProposals = useMemo(() => {
    let result = [...completed];

    if (filter === "binding") result = result.filter((p) => p.typeBadge === BINDING_BADGE);
    else if (filter === "polls") result = result.filter((p) => p.typeBadge === POLL_BADGE);

    if (searchQuery.trim()) {
      const query = searchQuery.trim().toLowerCase();
      result = result.filter(
        (p) =>
          p.title?.toLowerCase().includes(query) ||
          p.description?.toLowerCase().includes(query)
      );
    }

    if (statusFilter === "valid") {
      result = result.filter((p) => confirmedWinningOption(p) != null);
    } else if (statusFilter === "invalid") {
      result = result.filter((p) => outcomeProblem(p) != null);
    }

    if (sortOrder === "newest") {
      result.sort((a, b) => parseInt(b.endTimestamp || 0) - parseInt(a.endTimestamp || 0));
    } else if (sortOrder === "oldest") {
      result.sort((a, b) => parseInt(a.endTimestamp || 0) - parseInt(b.endTimestamp || 0));
    } else if (sortOrder === "votes") {
      result.sort((a, b) => (b.totalVotes || 0) - (a.totalVotes || 0));
    }

    return result;
  }, [completed, filter, searchQuery, statusFilter, sortOrder]);

  const displayedProposals = useMemo(
    () => processedProposals.slice(0, displayCount),
    [processedProposals, displayCount]
  );

  // Two kinds of "more": rows we already hold but haven't rendered, and older
  // proposals still sitting on the server outside the query's page window.
  const hasLocalMore = displayCount < processedProposals.length;
  const hasMore = hasLocalMore || hasMoreProposals;
  const totalCount = processedProposals.length;

  const handleBackClick = useCallback(() => {
    router.push(orgUrl(userDAO, 'voting', filter === 'all' ? {} : { kind: filter }));
  }, [router, userDAO, filter]);

  // Render what we already have first; only go back to the subgraph once the
  // local list is exhausted. `loadMoreProposals` widens the shared pool, so the
  // newly fetched votes flow through the same transform and land in this list.
  const handleLoadMore = useCallback(async () => {
    const currentPath = router.asPath;
    const showNextPage = () => {
      const query = { ...router.query, page: String(page + 1) };
      router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
    };
    if (hasLocalMore) {
      showNextPage();
      return;
    }
    // `addedCompleted`, not `added`: a page of still-open votes grows the pool
    // but not the archive, and bumping the window then would show nothing.
    setMoreFailed(false);
    const { addedCompleted, error: failed } = await loadMoreProposals();
    if (currentArchive.current !== currentPath) return;
    setMoreFailed(!!failed);
    if (addedCompleted > 0) showNextPage();
  }, [hasLocalMore, loadMoreProposals, page, router]);

  const handleClearFilters = () => {
    setDraft(null);
    changeView({ q: "", result: "all", sort: "newest", kind: "all" });
  };

  const filtering = searchQuery.trim() || statusFilter !== "all" || filter !== "all";
  const pending = loading && !completed.length && !error;

  // No org to render: a dead end, not a pending state. After every hook.
  if (orgGate) return orgGate;

  if (poContextLoading) {
    return (
      <>
        <Navbar />
        <Center minH="90vh" background={pageBackground()}>
          <CommunityLoadingState label="Loading community decisions…" />
        </Center>
      </>
    );
  }

  return (
    <>
      <Navbar />
      <main className={`poa-commons ${styles.page}`}>
        <Container maxW="1400px" mx="auto" px={0}>
          <VStack spacing={4} align="stretch">
            {/* Header with back button */}
            <Flex align="center" gap={4}>
              <IconButton
                aria-label="Back to Voting"
                icon={<ArrowBackIcon boxSize={5} />}
                variant="ghost"
                color="var(--commons-ink)"
                _hover={{ bg: "#edf3ff" }}
                onClick={handleBackClick}
              />
              <h1>Vote archive</h1>
            </Flex>

            <Box>
              <Flex gap={3} wrap="wrap" align="center">
                <HStack spacing={1} role="group" aria-label="Vote type">
                  {FILTERS.map(({ key, label }) => (
                    <Button
                      key={key}
                      variant="ghost"
                      aria-pressed={filter === key}
                      bg={filter === key ? "#edf3ff" : "transparent"}
                      color={filter === key ? "var(--commons-link)" : "var(--commons-muted)"}
                      _hover={{ bg: "#edf3ff" }}
                      onClick={() => { if (filter !== key) changeView({ kind: key }); }}
                    >
                      {label}
                    </Button>
                  ))}
                </HStack>
                <InputGroup flex="1 1 16rem" minW={0}>
                  <InputLeftElement pointerEvents="none">
                    <SearchIcon color="var(--commons-muted)" />
                  </InputLeftElement>
                  <Input
                    aria-label="Search votes"
                    placeholder="Search votes"
                    value={searchQuery}
                    onChange={(event) => {
                      setDraft(event.target.value);
                    }}
                    bg="white"
                    borderColor="#abb3c4"
                    color="var(--commons-ink)"
                    _placeholder={{ color: "var(--commons-muted)" }}
                  />
                </InputGroup>
                <Box flex={{ base: "1 1 100%", md: "0 0 10rem" }}>
                  <Select
                    aria-label="Vote result"
                    value={statusFilter}
                    onChange={(event) => changeView({ result: event.target.value })}
                    bg="white"
                    borderColor="#abb3c4"
                    color="var(--commons-ink)"
                  >
                    <option value="all">All results</option>
                    <option value="valid">With a winner</option>
                    <option value="invalid">No result</option>
                  </Select>
                </Box>
                <Box flex={{ base: "1 1 100%", md: "0 0 10rem" }}>
                  <Select
                    aria-label="Sort votes"
                    value={sortOrder}
                    onChange={(event) => changeView({ sort: event.target.value })}
                    bg="white"
                    borderColor="#abb3c4"
                    color="var(--commons-ink)"
                  >
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                    <option value="votes">Most votes</option>
                  </Select>
                </Box>
              </Flex>
              {(totalCount > 0 || filtering || sortOrder !== "newest") && (
                <Flex mt={2} align="center" justify="space-between" wrap="wrap">
                  <Text color="var(--commons-muted)" fontSize="sm" role="status">
                    {totalCount > 0 && `Showing ${displayedProposals.length} of ${totalCount} loaded ${totalCount === 1 ? "vote" : "votes"}`}
                  </Text>
                  {(filtering || sortOrder !== "newest") && (
                    <Button variant="ghost" color="var(--commons-link)" size="sm" _hover={{ bg: "#edf3ff" }} onClick={handleClearFilters}>
                      Reset filters
                    </Button>
                  )}
                </Flex>
              )}
            </Box>

            <Box>
              <VStack spacing={4}>
                {error && (
                  <Flex align="center" gap={3} wrap="wrap" role="alert">
                    <Text color="var(--commons-ink)">{completed.length ? "Couldn’t refresh votes." : "Couldn’t load votes."}</Text>
                    <Button size="sm" color="white" bg="var(--commons-violet)" _hover={{ bg: 'purple.800' }} isLoading={loading} onClick={() => refetch()?.catch(() => {})}>
                      Retry
                    </Button>
                  </Flex>
                )}
                {pending ? (
                  <SimpleGrid role="status" aria-label="Loading votes" columns={{ base: 1, md: 2, xl: 3 }} spacing={4} w="100%">
                    {[0, 1, 2, 3].map((key) => <Skeleton key={key} height="18rem" borderRadius="xl" />)}
                  </SimpleGrid>
                ) : displayedProposals.length > 0 ? (
                  <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} spacing={4} w="100%">
                    {displayedProposals.map((proposal) => (
                      <ProposalCard
                        key={proposal.id}
                        size="archive"
                        proposal={proposal}
                        typeBadge={proposal.typeBadge}
                        poMembers={poMembers}
                        onOpen={(p) => handlePollClick(p, !p.isOngoing)}
                        onFinalize={(p) => handlePollClick(p, false)}
                      />
                    ))}
                  </SimpleGrid>
                ) : !error && (
                  <Text role="status" color="var(--commons-muted)" py={4}>
                    {filtering ? "No matching votes in the loaded results." :
                      hasMoreProposals ? "No completed votes in the latest results." : "No completed votes yet."}
                  </Text>
                )}
                {moreFailed && <Text role="alert" color="var(--commons-ink)">Couldn’t load older votes. Try again.</Text>}
                {hasMore && !pending && (
                  <Button
                    color="var(--commons-link)"
                    variant="outline"
                    onClick={handleLoadMore}
                    isLoading={loadingMoreProposals}
                    loadingText="Loading votes…"
                    _hover={{ bg: "#edf3ff" }}
                  >
                    {hasLocalMore ? `Show more (${totalCount - displayCount} remaining)`
                      : filtering && !totalCount ? "Search older votes" : "Load older votes"}
                  </Button>
                )}
              </VStack>
            </Box>
          </VStack>
        </Container>
      </main>

      {/* The same PollDetail surface as the board. */}
      <DeferredPollDetail
        poll={livePoll}
        isOpen={isDetailOpen}
        onClose={onDetailClose}
        onVote={handleVote}
        onFinalize={handleFinalize}
        contractAddress={getContractAddressForVotingType(
          directDemocracyVotingContractAddress,
          votingContractAddress
        )}
      />
    </>
  );
};

export default VotingHistoryPage;

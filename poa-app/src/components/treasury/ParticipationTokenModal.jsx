import React, { useMemo, useState, useEffect } from 'react';
import {
  ModalBody,
  Box,
  VStack,
  HStack,
  Text,
  SimpleGrid,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  Badge,
  Center,
} from '@chakra-ui/react';
import TreasuryDialog from '@/components/treasury/TreasuryDialog';
import PulseLoader from "@/components/shared/PulseLoader";
import { readTreasuryShareRequests } from '@/components/treasury/shareHistory';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { usePOContext } from '@/context/POContext';
import { formatTokenAmount } from '@/util/formatToken';
import { useSubgraphClient } from '@/util/apolloClient';

const StatCard = ({ label, value, subtext }) => (
  <Box
    minW={0}
    py={1}
    fontVariantNumeric="tabular-nums"
  >
    <Text fontSize={value === 'Unavailable' ? 'sm' : { base: 'xl', md: '2xl' }} fontWeight="semibold" color="white">
      {value}
    </Text>
    <Text fontSize="sm" color="gray.400">
      {label}
    </Text>
    {subtext && (
      <Text fontSize="xs" color="gray.400" mt={1}>
        {subtext}
      </Text>
    )}
  </Box>
);

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload || !payload.length) return null;

  const data = payload[0]?.payload;

  return (
    <Box
      bg="rgba(33, 33, 33, 0.95)"
      border="1px solid rgba(148, 115, 220, 0.5)"
      borderRadius="lg"
      p={3}
    >
      <Text fontWeight="bold" color="white" mb={1}>{data?.fullDate || label}</Text>
      {data?.dailyMinted !== undefined && (
        <Text color="green.300" fontSize="sm">
          Daily rewards: {data.dailyMinted.toLocaleString()}
        </Text>
      )}
      {data?.cumulative !== undefined && (
        <Text color="purple.300" fontSize="sm">
          Cumulative rewards: {data.cumulative.toLocaleString()}
        </Text>
      )}
      {(data?.taskCount > 0 || data?.requestCount > 0) && (
        <VStack align="start" spacing={0} mt={1}>
          {data?.taskCount > 0 && (
            <Text color="gray.400" fontSize="xs">
              {data.taskCount} task{data.taskCount > 1 ? 's' : ''}
            </Text>
          )}
          {data?.requestCount > 0 && (
            <Text color="gray.400" fontSize="xs">
              {data.requestCount} request{data.requestCount > 1 ? 's' : ''}
            </Text>
          )}
        </VStack>
      )}
    </Box>
  );
};

const ParticipationTokenModal = ({ isOpen, onClose, totalSupply, completedTasks = [], tokenAddress, historyFacts }) => {
  const { currentHolderCount, currentHolderBalanceRaw, subgraphUrl, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();

  const client = useSubgraphClient(subgraphUrl);
  const holdersKnown = currentHolderCount != null;

  const [requests, setRequests] = useState({ scope: null, snapshot: null, loading: false });
  const historySource = historyFacts?.source;
  const requestScope = [tokenAddress, subgraphUrl, historySource?.orgId, historySource?.chainId, historySource?.block?.number, historySource?.block?.hash, isOpen].join(':');
  useEffect(() => {
    let active = true;
    if (!isOpen || !tokenAddress || !historySource || historyFacts.coverage.status !== 'complete') return;
    setRequests({ scope: requestScope, snapshot: null, loading: true });
    readTreasuryShareRequests({ client, source: historySource, tokenAddress }).then(snapshot => {
      if (active) setRequests({ scope: requestScope, snapshot, loading: false });
    }).catch(() => { if (active) setRequests({ scope: requestScope, snapshot: null, loading: false }); });
    return () => { active = false; };
  }, [isOpen, tokenAddress, client, historySource, historyFacts, requestScope]);
  const requestsLoading = requests.scope === requestScope && requests.loading;
  const requestsData = useMemo(() => ({ tokenRequests: requests.scope === requestScope ? requests.snapshot?.data || [] : [] }), [requests, requestScope]);
  const historyReady = historyFacts?.coverage.status === 'complete' && requests.scope === requestScope && requests.snapshot?.coverage.status === 'complete'
    && completedTasks.every(task => task.payout != null && task.completedAt != null);

  // Get approved token requests
  const approvedRequests = useMemo(() => {
    const requests = requestsData?.tokenRequests || [];
    return requests.filter(r => r.status === 'Approved' && r.approvedAt);
  }, [requestsData]);

  // Combine task completions and token requests into unified mint events
  const allMintEvents = useMemo(() => {
    const taskEvents = completedTasks
      .filter(t => t.payout && t.completedAt)
      .map(t => ({
        id: t.id,
        type: 'task',
        amount: t.payout,
        timestamp: parseInt(t.completedAt),
        title: t.title || `Task #${t.taskId}`,
        recipient: t.completerUsername || t.assigneeUsername ||
          (t.completer ? `${t.completer.slice(0, 6)}...${t.completer.slice(-4)}` :
           t.assignee ? `${t.assignee.slice(0, 6)}...${t.assignee.slice(-4)}` : 'Unknown'),
      }));

    const requestEvents = approvedRequests.map(r => ({
      id: r.id,
      type: 'request',
      amount: r.amount,
      timestamp: parseInt(r.approvedAt),
      title: `${tokenLabel} request`,
      recipient: r.requester
        ? `${r.requester.slice(0, 6)}...${r.requester.slice(-4)}`
        : 'Unknown',
    }));

    return [...taskEvents, ...requestEvents].sort((a, b) => b.timestamp - a.timestamp);
  }, [completedTasks, approvedRequests, tokenLabel]);

  // Compute stats from all mint events
  const stats = useMemo(() => {
    const holders = currentHolderCount ?? 0;
    // Average uses the reconciled raw balance sum from that same indexed block.
    const supply = totalSupply ? BigInt(totalSupply) : 0n;
    const avgBalance = holdersKnown && BigInt(holders) > 0n && currentHolderBalanceRaw != null
      ? BigInt(currentHolderBalanceRaw) / BigInt(holders) : 0n;

    // Calculate 30-day metrics from all events
    const thirtyDaysAgo = Math.floor(Date.now() / 1000) - (30 * 24 * 60 * 60);
    const recentEvents = allMintEvents.filter(e => e.timestamp > thirtyDaysAgo);
    const monthlyMinted = recentEvents.reduce((sum, e) => {
      try {
        return sum + BigInt(e.amount || 0);
      } catch {
        return sum;
      }
    }, 0n);

    // Calculate inflation rate
    const inflationRate = supply > 0n
      ? Number((monthlyMinted * 10000n) / supply) / 100
      : 0;

    // Total minted from all events
    const totalMinted = allMintEvents.reduce((sum, e) => {
      try {
        return sum + BigInt(e.amount || 0);
      } catch {
        return sum;
      }
    }, 0n);

    // Average payout
    const avgPayout = allMintEvents.length > 0
      ? totalMinted / BigInt(allMintEvents.length)
      : 0n;

    // Separate counts
    const taskCount = allMintEvents.filter(e => e.type === 'task').length;
    const requestCount = allMintEvents.filter(e => e.type === 'request').length;

    return {
      holders,
      supply,
      avgBalance,
      monthlyMinted,
      inflationRate,
      avgPayout,
      totalEvents: allMintEvents.length,
      taskCount,
      requestCount,
      recentCount: recentEvents.length,
    };
  }, [allMintEvents, currentHolderCount, currentHolderBalanceRaw, holdersKnown, totalSupply]);

  // Build chart data - daily data points from all mint events
  const chartData = useMemo(() => {
    if (!allMintEvents.length) return [];

    // Sort by date ascending for cumulative calculation
    const sorted = [...allMintEvents].sort((a, b) => a.timestamp - b.timestamp);

    // Group by day and calculate cumulative
    const dailyData = {};
    let cumulative = 0n;

    sorted.forEach(event => {
      const date = new Date(event.timestamp * 1000);
      const dayKey = date.toISOString().split('T')[0];

      const amount = BigInt(event.amount || 0);
      cumulative += amount;

      if (!dailyData[dayKey]) {
        dailyData[dayKey] = {
          dayKey,
          timestamp: event.timestamp,
          dailyMinted: 0n,
          cumulative: 0n,
          taskCount: 0,
          requestCount: 0,
        };
      }

      dailyData[dayKey].dailyMinted += amount;
      dailyData[dayKey].cumulative = cumulative;
      if (event.type === 'task') {
        dailyData[dayKey].taskCount += 1;
      } else {
        dailyData[dayKey].requestCount += 1;
      }
    });

    // Convert to array and format for chart
    const dataArray = Object.values(dailyData).sort((a, b) => a.timestamp - b.timestamp);

    // Match the UTC buckets and keep days distinct even for long histories.
    const spansYears = dataArray[0]?.dayKey.slice(0, 4) !== dataArray.at(-1)?.dayKey.slice(0, 4);
    const tick = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC', month: 'short', day: 'numeric', year: spansYears ? '2-digit' : undefined,
    });
    const tooltip = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'long' });
    return dataArray.map(d => {
      const date = new Date(d.timestamp * 1000);
      return {
        dayKey: d.dayKey,
        dateLabel: tick.format(date),
        fullDate: tooltip.format(date) + ' (UTC)',
        dailyMinted: Number(formatTokenAmount(d.dailyMinted.toString(), 18, 18)),
        cumulative: Number(formatTokenAmount(d.cumulative.toString(), 18, 18)),
        taskCount: d.taskCount,
        requestCount: d.requestCount,
      };
    });
  }, [allMintEvents]);

  // Format recent mint events for table
  const recentEvents = useMemo(() => {
    return allMintEvents.slice(0, 10).map(e => ({
      id: e.id,
      date: new Date(e.timestamp * 1000).toLocaleDateString('en-US', {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
      source: e.title,
      type: e.type,
      recipient: e.recipient,
      amount: formatTokenAmount(e.amount || '0', 18, 0),
    }));
  }, [allMintEvents]);

  return (
    <TreasuryDialog isOpen={isOpen} onClose={onClose} size="4xl" title={`${tokenLabel} activity`}>
      <ModalBody py={5} px={{ base: 4, md: 6 }}>
        {requestsLoading ? (
          <Center py={8}>
            <PulseLoader size="lg" color="purple.400" />
          </Center>
        ) : (
          <VStack spacing={6} align="stretch">
            {!historyReady && <Text fontSize="sm" color="gray.400">Complete rewards history is unavailable. Recent records may still appear below.</Text>}
            {/* Summary Stats */}
            <SimpleGrid columns={{ base: 2, md: 4 }} spacing={3}>
              <StatCard
                label="Total supply"
                value={totalSupply == null ? 'Unavailable' : formatTokenAmount(stats.supply.toString(), 18, 0)}
                subtext={`${tokenLabel} earned`}
              />
              <StatCard
                label="Holders"
                value={holdersKnown ? stats.holders.toLocaleString() : 'Unavailable'}
                subtext="with a positive balance"
              />
              <StatCard
                label="From tasks"
                value={historyReady ? stats.taskCount.toLocaleString() : 'Unavailable'}
                subtext="completed tasks"
              />
              <StatCard
                label="From requests"
                value={historyReady ? stats.requestCount.toLocaleString() : 'Unavailable'}
                subtext="approved requests"
              />
            </SimpleGrid>

            {/* Daily Activity Chart */}
            {chartData.length > 0 && (
              <Box>
                <Text fontSize="md" fontWeight="bold" color="white" mb={3}>
                  Daily rewards
                </Text>
                <Box h="180px" bg="whiteAlpha.50" borderRadius="lg" p={2}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                      <XAxis
                        dataKey="dateLabel"
                        tick={{ fill: '#c3cbda', fontSize: 11 }}
                        axisLine={{ stroke: 'rgba(255,255,255,0.2)' }}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        tick={{ fill: '#c3cbda', fontSize: 11 }}
                        axisLine={{ stroke: 'rgba(255,255,255,0.2)' }}
                        width={50}
                      />
                      <Tooltip content={<CustomTooltip />} />
                      <Bar
                        dataKey="dailyMinted"
                        name="Daily rewards"
                      maxBarSize={36}
                      isAnimationActive={false}
                        fill="rgba(72, 187, 120, 0.8)"
                        radius={[2, 2, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </Box>
              </Box>
            )}

            {/* Cumulative rewards Chart */}
            {chartData.length > 0 && (
              <Box>
                <Text fontSize="md" fontWeight="bold" color="white" mb={3}>
                  Cumulative rewards
                </Text>
                <Box h="180px" bg="whiteAlpha.50" borderRadius="lg" p={2}>
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <defs>
                        <linearGradient id="supplyGradient" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="rgba(148, 115, 220, 0.8)" stopOpacity={0.8} />
                          <stop offset="95%" stopColor="rgba(148, 115, 220, 0.1)" stopOpacity={0.1} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                      <XAxis
                        dataKey="dateLabel"
                        tick={{ fill: '#c3cbda', fontSize: 11 }}
                        axisLine={{ stroke: 'rgba(255,255,255,0.2)' }}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        tick={{ fill: '#c3cbda', fontSize: 11 }}
                        axisLine={{ stroke: 'rgba(255,255,255,0.2)' }}
                        width={50}
                      />
                      <Tooltip content={<CustomTooltip />} />
                      <Area
                        type="monotone"
                        dataKey="cumulative"
                        name="Cumulative rewards"
                        stroke="rgba(148, 115, 220, 1)"
                        fill="#af8ef5"
                      fillOpacity={0.18}
                      dot={chartData.length === 1}
                      isAnimationActive={false}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </Box>
              </Box>
            )}

            {/* Reward details */}
            <Box>
              <Text fontSize="md" fontWeight="bold" color="white" mb={3}>
                Reward details
              </Text>
              <SimpleGrid columns={{ base: 1, sm: 2 }} spacingX={6} spacingY={1}>
                <HStack
                  minW={0}
                  flexWrap="wrap"
                  justify="space-between"
                  py={2}
                  borderBottomWidth="1px"
                  borderColor="whiteAlpha.200"
                >
                  <Text fontSize="sm" color="gray.400">Monthly rate</Text>
                  <Text fontWeight="bold" color={stats.inflationRate > 5 ? 'orange.300' : 'green.300'}>
                    {historyReady ? `${stats.inflationRate.toFixed(2)}%` : 'Unavailable'}
                  </Text>
                </HStack>
                <HStack
                  minW={0}
                  flexWrap="wrap"
                  justify="space-between"
                  py={2}
                  borderBottomWidth="1px"
                  borderColor="whiteAlpha.200"
                >
                  <Text fontSize="sm" color="gray.400">30-day rewards</Text>
                  <Text fontWeight="bold" color="purple.300">
                    {historyReady ? formatTokenAmount(stats.monthlyMinted.toString(), 18, 0) : 'Unavailable'}
                  </Text>
                </HStack>
                <HStack
                  minW={0}
                  flexWrap="wrap"
                  justify="space-between"
                  py={2}
                  borderBottomWidth="1px"
                  borderColor="whiteAlpha.200"
                >
                  <Text fontSize="sm" color="gray.400">Avg payout</Text>
                  <Text fontWeight="bold" color="white">
                    {historyReady ? formatTokenAmount(stats.avgPayout.toString(), 18, 0) : 'Unavailable'}
                  </Text>
                </HStack>
                <HStack
                  minW={0}
                  flexWrap="wrap"
                  justify="space-between"
                  py={2}
                  borderBottomWidth="1px"
                  borderColor="whiteAlpha.200"
                >
                  <Text fontSize="sm" color="gray.400">Avg Balance</Text>
                  <Text fontWeight="bold" color="white">
                    {holdersKnown && currentHolderBalanceRaw != null ? formatTokenAmount(stats.avgBalance.toString(), 18, 0) : 'Unavailable'}
                  </Text>
                </HStack>
              </SimpleGrid>
            </Box>

            {/* Recent rewards Table */}
            {recentEvents.length > 0 && (
              <Box>
                <Text fontSize="md" fontWeight="bold" color="white" mb={3}>
                  Recent rewards
                </Text>
                <Box overflowX="auto" tabIndex={0} role="region" aria-label="Recent rewards">
                  <Table variant="simple" size="sm" minW="570px" overflowWrap="normal">
                    <Thead>
                      <Tr>
                        <Th color="gray.400" borderColor="gray.600">Date (UTC)</Th>
                        <Th color="gray.400" borderColor="gray.600">Source</Th>
                        <Th color="gray.400" borderColor="gray.600">Type</Th>
                        <Th color="gray.400" borderColor="gray.600">Recipient</Th>
                        <Th color="gray.400" borderColor="gray.600" isNumeric>Amount</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {recentEvents.map((event) => (
                        <Tr key={event.id}>
                          <Td color="gray.300" fontSize="sm" borderColor="gray.700">
                            {event.date}
                          </Td>
                          <Td color="gray.300" fontSize="sm" borderColor="gray.700" maxW="200px" overflowWrap="anywhere">
                            {event.source}
                          </Td>
                          <Td borderColor="gray.700">
                            <Badge
                              colorScheme={event.type === 'task' ? 'green' : 'blue'}
                              fontSize="xs"
                            >
                              {event.type === 'task' ? 'Task' : 'Request'}
                            </Badge>
                          </Td>
                          <Td color="gray.300" fontSize="sm" borderColor="gray.700" fontFamily="mono">
                            {event.recipient}
                          </Td>
                          <Td color="white" fontWeight="bold" borderColor="gray.700" isNumeric>
                            {event.amount}
                          </Td>
                        </Tr>
                      ))}
                    </Tbody>
                  </Table>
                </Box>
              </Box>
            )}

            {/* Empty state */}
            {recentEvents.length === 0 && (
              <Box textAlign="center" py={6}>
                <Text color="gray.400">{historyReady ? 'No rewards yet' : 'No recent rewards to display'}</Text>
                <Text fontSize="sm" color="gray.400">
                  Members earn {tokenLabel} through completed tasks and approved requests.
                </Text>
              </Box>
            )}
          </VStack>
        )}
      </ModalBody>
    </TreasuryDialog>
  );
};

export default ParticipationTokenModal;

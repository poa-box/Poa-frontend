# Base cashout discovery: endpoint change checklist

Account recovery discovery on **Base mainnet** uses
[`PEER_CASHOUTRELAY_BASE_URL`](../poa-app/src/util/cashoutQueries.js), not the
organization subgraph or the Base Sepolia setting. The endpoint lists potential
outstanding cashouts. [CashOutService](../poa-app/src/services/web3/domain/CashOutService.js)
checks onchain evidence before treating a candidate as recoverable.

1. Identify the intended Base deployment in Studio and Graph Explorer. If it
   is Studio-only, have the subgraph owner publish the intended deployment to
   [The Graph Network](https://thegraph.com/docs/en/subgraphs/developing/deploying-publishing/publishing-a-subgraph/).
   Publication is an onchain operation, separate from a frontend change.
2. Check that the candidate endpoint serves the exact discovery documents from
   [the app](../poa-app/src/util/cashoutQueries.js). Confirm the expected deployment
   using `_meta.deployment` and compare the indexed block to a current Base RPC
   block. Check the GraphQL response for errors, not just HTTP status. Test with
   a known cashout fixture; an empty account alone cannot distinguish healthy
   discovery from an endpoint problem.
3. For an endpoint intended to be public, set the GitHub Actions **repository
   variable** `NEXT_PUBLIC_PEER_CASHOUTRELAY_BASE_SUBGRAPH_URL`. The
   [production workflow](../.github/workflows/deploy-ipfs.yml) passes it to
   `yarn build`. Changing the variable does not change a deployed IPFS build.
   With no value, the existing Studio fallback still applies.
4. After an approved rebuild and release, verify the actual browser request on
   each affected production host. Confirm it calls the intended endpoint and
   can discover the known fixture. Check without signing a recovery or other
   transaction.

A `NEXT_PUBLIC_*` URL is embedded in browser assets even if GitHub sources it
from a secret. Use only a URL intended for public use, such as a public relay
that holds any private Graph credential server-side. Do not put private
Gateway keys, publish credentials, or unrestricted billing credentials in the
URL or copy them into logs or PRs. GitHub variable setup and deployment are
separate from reviewing this change.

Background: [The Graph’s Base Studio phaseout announcement](https://forum.thegraph.com/t/base-subgraphs-moving-from-subgraph-studio-to-the-graph-network/7145).

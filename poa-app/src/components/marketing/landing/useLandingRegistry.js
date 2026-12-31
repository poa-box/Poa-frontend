import { useMemo } from "react";
import { useProfileHubContext } from "@/context/profileHubContext";
import { resolveOrgAlias } from "@/config/hostDefaultOrg";
import { isHiddenOrg } from "@/util/hiddenOrgs";

// Order the examples from the stories first, if present in the supported
// directory. Other public organizations fill any gaps in directory order.
const PREFERRED_FEATURED = ["kansas blockchain", "poa", "decentral park"];

// Skip blank or raw registry identifiers in this short list.
const isPresentableName = (name) =>
  typeof name === "string" && name.trim().length > 0 && name.length <= 40;

// Keep the landing examples on the public Poa overview, including groups that
// also maintain their own sites.
export const internalOrgUrl = (orgId) => `/home/?org=${encodeURIComponent(orgId)}`;

// Live data for the landing page, from the same public registry /explore
// reads. Calling useProfileHubContext() is the lazy opt-in that triggers
// the (deduped) cross-chain fetch; during static export and first paint it
// returns defaults, so the page renders its fallbacks with no hydration
// mismatch and upgrades in place once the registry answers.
export default function useLandingRegistry(enabled = true) {
  const { perpetualOrganizations = [], isLoading = true, isComplete = false, refetch } = useProfileHubContext({ enabled }) || {};

  const orgs = useMemo(
    () => perpetualOrganizations.filter((po) => !isHiddenOrg(po.id)),
    [perpetualOrganizations]
  );

  const featured = useMemo(() => {
    // The public route uses names, so never show the same destination twice.
    const byName = new Map(PREFERRED_FEATURED.map(name => [name, null]));
    for (const org of orgs) {
      if (!isPresentableName(org.id)) continue;
      const name = resolveOrgAlias(org.id).toLowerCase();
      const previous = byName.get(name);
      if (!previous || previous.id.toLowerCase() !== name) byName.set(name, org);
    }
    return Array.from(byName.values()).filter(Boolean).slice(0, 3);
  }, [orgs]);

  const counts = useMemo(() => {
    const memberSum = isComplete && orgs.every(po => po.totalMembers != null)
      ? orgs.reduce((sum, po) => sum + BigInt(po.totalMembers), 0n) : null;
    return { orgs: orgs.length, members: memberSum === null ? null
      : memberSum <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(memberSum) : memberSum.toString() };
  }, [orgs, isComplete]);

  return { isLoading, isComplete, refetch, orgs, featured, counts };
}

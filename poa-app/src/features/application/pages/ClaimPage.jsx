import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { Center } from '@chakra-ui/react';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import { usePOContext } from '@/context/POContext';
import { useOrgName } from '@/hooks/useOrgName';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';
import ZkEmailClaimFlow from '@/components/zkEmail/ZkEmailClaimFlow';

/**
 * /claim — claim a role by proving control of an allowlisted email.
 * ZkEmailInvites is an OPTIONAL per-org module, so (mirroring /learn for EducationHub) this page
 * redirects to the dashboard for orgs that don't have it enabled.
 */
const ClaimByEmail = () => {
  const router = useRouter();
  const { poContextLoading, orgStatus, zkEmailInvitesEnabled } = usePOContext();
  const userDAO = useOrgName();
  const orgGate = useOrgGate();

  // Gated on orgStatus === 'ready', NOT on `userDAO` being truthy: a name that
  // resolves to nothing is still truthy, so an unknown org would be bounced off
  // its dead end onto /dashboard — which shows its own. "This org has no
  // zk-email module" is only a fact once there is an org.
  useEffect(() => {
    if (orgStatus !== 'ready') return;
    if (!poContextLoading && !zkEmailInvitesEnabled && userDAO) {
      router.replace(`/dashboard/?org=${encodeURIComponent(userDAO)}`);
    }
  }, [orgStatus, poContextLoading, zkEmailInvitesEnabled, userDAO, router]);

  // No org to render: a dead end, not a pending state. After every hook.
  if (orgGate) return orgGate;

  return (
    <>
      <Navbar />
      <main className="poa-commons">
        {poContextLoading || !zkEmailInvitesEnabled ? (
          <Center py={16} role="status">
            {poContextLoading ? 'Checking email invitations…' : 'Opening the dashboard…'}
          </Center>
        ) : <ZkEmailClaimFlow />}
      </main>
    </>
  );
};

export default ClaimByEmail;

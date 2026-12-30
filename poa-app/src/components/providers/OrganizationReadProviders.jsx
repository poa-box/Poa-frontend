import { DataBaseProvider } from '@/context/dataBaseContext';
import { IdentityProvider } from '@/context/IdentityContext';
import { useRouter } from 'next/router';
import { useTreasuryWarmup } from '@/hooks/useTreasuryReadQueries';
import { POProvider, usePOContext } from '@/context/POContext';
import { ProjectProvider } from '@/context/ProjectContext';
import { OrgAuthorityProvider } from '@/hooks/accessV2/useOrgAuthority';
import { TaskFolderProvider } from '@/hooks/useTaskManagerV4State';
import AccountReadWarmup from '@/components/providers/AccountReadWarmup';

function RouteReadWarmup({ enabled }) {
  const router = useRouter();
  const { orgId, subgraphUrl } = usePOContext();
  useTreasuryWarmup({ orgId, subgraphUrl, enabled: enabled && router.pathname === '/treasury' });
  return null;
}

/**
 * Stable public data ownership across account startup and application navigation.
 * The shared registry lives above this tree. Disabling PO resolution also skips
 * dependent project queries on landing and protocol pages.
 */
export default function OrganizationReadProviders({ children, enabled }) {
  return (
    <IdentityProvider>
      <POProvider enabled={enabled}>
        <OrgAuthorityProvider>
          <ProjectProvider>
            <RouteReadWarmup enabled={enabled} />
            <AccountReadWarmup enabled={enabled} />
            <TaskFolderProvider>
              <DataBaseProvider>{children}</DataBaseProvider>
            </TaskFolderProvider>
          </ProjectProvider>
        </OrgAuthorityProvider>
      </POProvider>
    </IdentityProvider>
  );
}

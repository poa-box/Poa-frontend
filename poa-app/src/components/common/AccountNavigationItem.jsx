import NextLink from 'next/link';
import { useRouter } from 'next/router';
import { MenuItem } from '@chakra-ui/react';
import { useOrgName } from '@/hooks/useOrgName';
import { accountEntryUrl } from '@/lib/navigation/accountReturn';

/** Carry the actual entry route through account navigation and refresh. */
export default function AccountNavigationItem() {
  const router = useRouter();
  const org = useOrgName();
  // Re-entering Account from its own menu would replace the original return target.
  if (router.pathname === '/account') return null;
  return <MenuItem as={NextLink} href={accountEntryUrl(org, router.asPath)}
    bg="transparent" color="gray.200" borderRadius="md" _hover={{ bg: 'whiteAlpha.200' }}>
    Account settings
  </MenuItem>;
}

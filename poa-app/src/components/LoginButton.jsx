import React from 'react';
import NextLink from 'next/link';
import { useUserContext } from '@/context/UserContext';
import { useOrgName } from '@/hooks/useOrgName';
import { orgUrl } from '@/util/orgUrl';

export default function LoginButton({ className, onClick }) {
  const { hasMemberRole } = useUserContext();
  const org = useOrgName();
  return (
    <NextLink className={className} onClick={onClick} href={orgUrl(org, hasMemberRole ? 'profile' : 'join')}>
      {hasMemberRole ? 'Profile Hub' : 'Join or Connect'}
    </NextLink>
  );
}

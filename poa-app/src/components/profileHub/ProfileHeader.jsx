import React, { useEffect, useState } from 'react';
import { Avatar } from '@chakra-ui/react';
import { FiArrowUpRight, FiCheckSquare, FiEdit2, FiX } from 'react-icons/fi';
import NextLink from 'next/link';
import { useIdentity } from '@/context/IdentityContext';
import AccountControl from '@/components/common/AccountControl';
import useIpfsImage from '@/hooks/useIpfsImage';
import { orgUrl } from '@/util/orgUrl';
import ProfileMark from '@/components/profileHub/ProfileMark';
import styles from '@/components/profileHub/ProfileHub.module.css';

function ProfileReminder({ address, hasPhoto, hasBio, onEdit }) {
  const [dismissed, setDismissed] = useState(true);
  const key = `poa:profileNudgeDismissed:${address.toLowerCase()}`;
  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(key) === '1');
    } catch {
      setDismissed(false);
    }
  }, [key]);

  if (dismissed || (hasPhoto && hasBio)) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(key, '1');
    } catch {
      // Still dismiss for this visit if storage is unavailable.
    }
  };
  return (
    <div className={styles.reminder}>
      <button type="button" onClick={onEdit}>
        {hasPhoto ? 'Add a short bio' : hasBio ? 'Add a profile photo' : 'Add a photo and bio'}
        <FiArrowUpRight aria-hidden />
      </button>
      <button type="button" onClick={dismiss} aria-label="Dismiss profile reminder"><FiX aria-hidden /></button>
    </div>
  );
}

export function ProfileHeader({
  username, address, avatarCid, orgName, dateJoined, canApproveRequests,
  profileMetadata, profileReady, allowIdentityFallback, onEditProfileClick, onExecutiveMenuClick,
}) {
  // A just-saved profile wins over older cross-organization identity records.
  const identity = useIdentity(allowIdentityFallback && !avatarCid ? address : null);
  const selectedAvatarCid = avatarCid || identity?.avatarCid || null;
  const resolvedAvatarUrl = useIpfsImage(selectedAvatarCid);
  const bio = typeof profileMetadata?.bio === 'string' ? profileMetadata.bio.trim() : '';
  const name = username || 'Your profile';

  return (
    <header className={styles.header}>
      <h1>Profile Hub</h1>
      <div className={styles.account}><AccountControl label="Account" /></div>
      <div className={styles.actions}>
        {canApproveRequests && (
          <button className={styles.secondary} type="button" onClick={onExecutiveMenuClick} aria-haspopup="dialog">
            <FiCheckSquare aria-hidden />Approvals &amp; Roles
          </button>
        )}
        <button className={styles.primary} type="button" onClick={onEditProfileClick} aria-haspopup="dialog">
          <FiEdit2 aria-hidden />Edit profile
        </button>
      </div>
      <div className={styles.banner}>
        <div className={styles.avatar} aria-hidden>
          <Avatar name={name} src={resolvedAvatarUrl} bg="#6742b2" color="white" size="xl" />
        </div>
        <div className={styles.intro}>
          <div className={styles.identity}>
            <h2>{name}</h2>
            <div className={styles.membership}>
              {orgName && <NextLink href={orgUrl(orgName)}>{orgName}</NextLink>}
              {dateJoined && <span>Active since {dateJoined}</span>}
            </div>
          </div>
          {bio && <p className={styles.bio}>{bio}</p>}
          {profileReady && (
            <ProfileReminder address={address} hasPhoto={!!selectedAvatarCid} hasBio={!!bio} onEdit={onEditProfileClick} />
          )}
        </div>
        <ProfileMark className={styles.mark} />
      </div>
    </header>
  );
}

export default ProfileHeader;

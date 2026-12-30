import React, { useEffect, useRef, useState } from 'react';
import {
  VStack, HStack, SimpleGrid, FormControl, FormLabel, FormErrorMessage,
  Input, Textarea, Button, Text, Alert, AlertIcon, useToast,
} from '@chakra-ui/react';
import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { requireValidUsername } from '@poa-box/core/validation';
import { useProfileUpdate } from '@/hooks/useProfileUpdate';
import { useWeb3 } from '@/hooks/useWeb3Services';
import { notificationIdentity, transactionMemberMessage } from '@/hooks/transactionNotificationLifecycle';
import { useAuth } from '@/context/authState';
import { usePOContext } from '@/context/POContext';
import { RefreshEvent } from '@/context/RefreshContext';
import AvatarUpload from '@/components/account/AvatarUpload';
import EditProfileModal from '@/components/profile/EditProfileModal';

const PROFILE_FIELDS = ['bio', 'avatar', 'github', 'twitter', 'website'];
const STEP_LABELS = {
  uploading: 'Saving your profile…',
  signing: 'Confirm to save…',
  submitting: 'Submitting…',
  confirming: 'Confirming…',
};

function usernameError(name) {
  try {
    requireValidUsername(name);
    return '';
  } catch {
    return 'Use 3–32 letters, numbers or underscores.';
  }
}

// Keep the write hooks mounted after the dialog closes so both indexed refreshes
// reach account readers. A session or organization switch discards the whole draft.
export default function ProfileEditor(props) {
  const auth = useAuth();
  const po = usePOContext();
  return <ProfileForm key={notificationIdentity({ auth, po })} auth={auth} {...props} />;
}

function ProfileForm({ auth, account, onUsernameChange, isOpen, onClose }) {
  const { globalUsername, profileMetadata, hasAccount, isLoading, isUnavailable, refetchAccount, applyConfirmedProfile } = account;
  const { user, executeWithNotification, isReady, getNotReadyMessage } = useWeb3();
  const { updateProfile, step } = useProfileUpdate();
  const toast = useToast();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const isCurrent = () => mounted.current && auth.isSessionCurrent?.() !== false;

  // Overlay just the edited fields. A username refresh can arrive while another
  // field is still being saved, or after the member has started a new draft.
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState('');

  const originalName = globalUsername ?? '';
  const savedValue = key => typeof profileMetadata?.[key] === 'string' ? profileMetadata[key] : '';
  const value = key => draft[key] ?? savedValue(key);
  const username = draft.username ?? originalName;
  const newName = username.trim();
  const rename = newName !== originalName;
  const invalidName = rename && usernameError(newName);
  const editProfile = PROFILE_FIELDS.some(key => draft[key] !== undefined && draft[key].trim() !== savedValue(key));
  const unavailable = isUnavailable || hasAccount !== true || !auth.accountAddress || auth.isAuthHydrated === false;
  const disabled = saving || unavailable || isLoading;
  const canSave = !disabled && !invalidName && (rename || editProfile);

  const edit = changes => {
    setError('');
    setDraft(previous => ({ ...previous, ...changes }));
  };
  const field = key => ({
    value: value(key),
    onChange: event => edit({ [key]: event.target.value }),
    isDisabled: disabled,
  });
  const close = () => {
    if (submitting.current) return;
    setDraft({});
    setError('');
    onClose();
  };

  const handleSubmit = async () => {
    if (!canSave || submitting.current || !isCurrent()) return;
    if (rename && (!user || !isReady)) {
      setError(getNotReadyMessage());
      return;
    }
    submitting.current = true;
    setSaving(true);
    setError('');
    let renamed = false;
    try {
      // The username and profile can live on different registrations. Commit
      // the name first and remember it even if the second confirmation fails.
      if (rename) {
        let writeSource;
        const result = await executeWithNotification(
          () => user.changeUsername(newName, { onWriteSource: source => { writeSource = source; } }),
          {
            pendingMessage: 'Updating username…',
            successMessage: 'Username updated',
            errorMessage: 'Your username could not be saved. Please try again.',
            refreshEvent: RefreshEvent.USERNAME_CHANGED,
            refreshData: { address: auth.accountAddress },
            writeSource: () => writeSource,
          }
        );
        if (!isCurrent()) return;
        if (!result?.success) {
          setError(transactionMemberMessage(result?.error, 'Your username could not be saved. Please try again.'));
          return;
        }
        renamed = true;
        applyConfirmedProfile({ username: newName });
        // A delayed read may still return the old name. Only unsaved fields
        // belong in the draft if the second confirmation needs a retry.
        setDraft(previous => ({ ...previous, username: undefined }));
        onUsernameChange?.(newName);
      }

      if (editProfile) {
        const profile = Object.fromEntries(PROFILE_FIELDS.map(key => [key, value(key).trim()]).filter(([, text]) => text));
        await updateProfile(profile);
        if (!isCurrent()) return;
        applyConfirmedProfile({ profileMetadata: profile });
        toast({ title: 'Profile updated', status: 'success', duration: 4000, isClosable: true });
      }
      setDraft({});
      onClose?.();
    } catch (cause) {
      if (!isCurrent()) return;
      const message = cause?.message || 'Your profile could not be saved. Please try again.';
      setError(renamed ? `Your username was saved. ${message}` : message);
    } finally {
      submitting.current = false;
      if (isCurrent()) setSaving(false);
    }
  };

  const fields = (
    <VStack spacing={4} align="stretch">
      <HStack spacing={{ base: 3, md: 6 }} align="center">
        <AvatarUpload
          avatarCid={value('avatar')}
          localPreview={draft.preview}
          onUpload={(avatar, preview) => edit({ avatar, preview })}
          onRemove={() => edit({ avatar: '', preview: null })}
          isDisabled={disabled}
        />
        <FormControl isInvalid={!!invalidName} minW={0}>
          <FormLabel fontSize="sm">Username</FormLabel>
          <Input
            value={username}
            onChange={event => edit({ username: event.target.value })}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            isDisabled={disabled}
          />
          <FormErrorMessage>{invalidName}</FormErrorMessage>
        </FormControl>
      </HStack>
      <FormControl>
        <HStack justify="space-between" mb={2}>
          <FormLabel fontSize="sm" mb={0}>Bio</FormLabel>
          <Text fontSize="xs" color="var(--commons-muted, #565e6f)">{value('bio').length}/280</Text>
        </HStack>
        <Textarea {...field('bio')} placeholder="Tell us about yourself…" maxLength={280} rows={3} />
      </FormControl>
      <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={4}>
        <FormControl>
          <FormLabel fontSize="sm">GitHub</FormLabel>
          <Input {...field('github')} placeholder="username" />
        </FormControl>
        <FormControl>
          <FormLabel fontSize="sm">Twitter / X</FormLabel>
          <Input {...field('twitter')} placeholder="@username" />
        </FormControl>
      </SimpleGrid>
      <FormControl>
        <FormLabel fontSize="sm">Website</FormLabel>
        <Input {...field('website')} placeholder="https://…" />
      </FormControl>
    </VStack>
  );

  const actions = (
    <VStack align="stretch" w="full" spacing={3}>
      {unavailable && !isLoading && onClose ? (
        <Alert status="warning" borderRadius="md" fontSize="sm">
          <AlertIcon />Profile details are unavailable.
          <Button ml="auto" size="sm" onClick={refetchAccount}>Try again</Button>
        </Alert>
      ) : error ? (
        <Alert status="error" borderRadius="md" fontSize="sm"><AlertIcon />{error}</Alert>
      ) : rename && editProfile && !invalidName && (
        <Text fontSize="sm">You may need to confirm your username and profile separately.</Text>
      )}
      <HStack justify="flex-end">
        {onClose && <Button variant="ghost" isDisabled={saving} onClick={close}>Cancel</Button>}
        <Button
          {...commonsPrimaryProps}
          onClick={handleSubmit}
          isLoading={saving}
          loadingText={STEP_LABELS[step] || 'Saving…'}
          isDisabled={!canSave}
        >
          Save changes
        </Button>
      </HStack>
    </VStack>
  );

  return onClose ? (
    <EditProfileModal isOpen={isOpen} onClose={close} isSaving={saving} actions={actions}>
      {fields}
    </EditProfileModal>
  ) : (
    <VStack spacing={5} align="stretch">{fields}{actions}</VStack>
  );
}

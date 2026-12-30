import { useAccount, useSwitchChain } from '@/context/WalletContext';
/**
 * OrgMetadataEditor - Component for editing organization metadata
 * Allows admins to update name, description, logo, and links
 */

import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
  VStack,
  HStack,
  FormControl,
  FormLabel,
  FormHelperText,
  Input,
  Textarea,
  Button,
  Text,
  IconButton,
  useToast,
  Card,
  CardBody,
  Alert,
  AlertIcon,
  Switch,
} from '@chakra-ui/react';
import { CloseIcon, AddIcon } from '@chakra-ui/icons';
import { FiUpload } from 'react-icons/fi';
import OrgLogo from '@/components/common/OrgLogo';
import { validOrganizationLink, validHourlyRate } from '@/components/settings/settingsValidation';
import { IdentityPreview, RewardsPreview } from '@/components/settings/SettingsGuide';
import styles from '@/components/settings/Settings.module.css';
import { useDropzone } from 'react-dropzone';
import PulseLoader from "@/components/shared/PulseLoader";
import { useQuery } from '@apollo/client';
import { getClient } from '@/util/apolloClient';

import { useIPFScontext } from '@/context/ipfsContext';
import { useAuth } from '@/context/authState';
import { useWeb3Services } from '@/hooks/useWeb3Services';
import { useTransactionWithNotification } from '@/hooks/useTransactionWithNotification';
import { executeCoreIntent } from '@/services/web3/core/coreIntent';
import { ORG_INFRASTRUCTURE_QUERY, prepareOrganizationMetadataUpdate } from '@/lib/organization/metadataUpdate';
import { useOrganizationWriteScope } from '@/lib/organization/useOrganizationWriteScope';
import {
  validateImageFile,
  MAX_LOGO_SIZE_BYTES,
  ACCEPTED_IMAGE_MIME,
} from '@/util/imageUpload';
import { DEFAULT_TOKEN_LABEL, resolveTokenLabel } from '@/util/tokenLabel';
import { normalizeHourlyRate, DEFAULT_HOURLY_RATE } from '@/util/taskUtils';
import { RefreshEvent } from '@/context/RefreshContext';
import { getSubgraphUrl, getNetworkByChainId } from '@/config/networks';

/**
 * Logo Upload Component
 */
function LogoUpload({ name, disabled, logoURL, localPreview, onUpload, onRemove, onUploadingChange, captureScope }) {
  const [isUploading, setIsUploading] = useState(false);
  const { addToIpfs } = useIPFScontext();
  const toast = useToast();

  const previewSrc = localPreview || logoURL;

  const onDrop = useCallback(async (acceptedFiles) => {
    const scope = captureScope();
    const file = acceptedFiles[0];
    if (!file) return;

    const check = validateImageFile(file, MAX_LOGO_SIZE_BYTES);
    if (!check.valid) {
      toast({
        title: 'Upload rejected',
        description: check.error,
        status: 'warning',
        duration: 3000,
      });
      return;
    }

    setIsUploading(true);
    onUploadingChange?.(true);
    try {
      const result = await addToIpfs(file);
      if (!scope.isCurrent()) return;
      if (!result?.path) throw new Error('Missing uploaded logo');
      const blobUrl = URL.createObjectURL(file);
      onUpload(result.path, blobUrl);
      toast({
        title: 'Logo ready. Save changes to apply it.',
        status: 'success',
        duration: 2000,
      });
    } catch (error) {
      if (!scope.isCurrent()) return;
      console.error('Logo upload error:', error);
      toast({
        title: 'Upload failed',
        description: 'We couldn’t upload this logo. Please try again.',
        status: 'error',
        duration: 3000,
      });
    } finally {
      if (scope.isCurrent()) {
        setIsUploading(false);
        onUploadingChange?.(false);
      }
    }
  }, [addToIpfs, onUpload, onUploadingChange, toast, captureScope]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED_IMAGE_MIME,
    maxFiles: 1,
    disabled: disabled || isUploading,
  });

  return (
    <div className={styles.upload}>
      <input {...getInputProps({ 'aria-label': 'Organization logo file', disabled: disabled || isUploading })} />
      <div {...getRootProps({ className: styles.drop, role: 'button', 'aria-label': previewSrc ? 'Change logo' : 'Upload logo' })}
        data-dragging={isDragActive} aria-busy={isUploading} aria-disabled={disabled || isUploading}>
        <OrgLogo name={name} logoUrl={previewSrc} className={styles.logo} />
        <div>
          <span><FiUpload aria-hidden />{isUploading ? 'Uploading…' : isDragActive ? 'Drop logo here' : previewSrc ? 'Change logo' : 'Upload logo'}</span>
          <p>Choose or drop a PNG, JPG, GIF or WebP up to 2 MB.</p>
        </div>
      </div>
      {previewSrc && (
        <Button isDisabled={isUploading} variant="ghost" color="red.700" onClick={onRemove} size="sm">Remove logo</Button>
      )}
    </div>
  );
}

function LinksEditor({ links, onChange }) {
  const id = React.useId();
  const update = (index, key, value) => onChange(links.map((item, i) => i === index ? { ...item, [key]: value } : item));
  return (
    <fieldset className={styles.links}>
      <legend>Links</legend>
      {links.map((link, index) => (
        <div key={index} className={styles.linkRow}>
          <Input id={`${id}-name-${index}`} aria-label={`Link ${index + 1} name`} placeholder="Link name"
            value={link.name} onChange={e => update(index, 'name', e.target.value)} />
          <Input id={`${id}-url-${index}`} aria-label={`Link ${index + 1} URL`} placeholder="https://"
            inputMode="url" value={link.url} onChange={e => update(index, 'url', e.target.value)} />
          <IconButton icon={<CloseIcon boxSize={2.5} />} variant="ghost" color="gray.600"
            _hover={{ color: 'red.700', bg: 'red.50' }}
            onClick={() => onChange(links.filter((_, i) => i !== index))}
            aria-label={`Remove link ${index + 1}`} />
        </div>
      ))}
      <Button leftIcon={<AddIcon boxSize={3} />} variant="outline" color="var(--commons-link)"
        size="sm" minH="38px" onClick={() => onChange([...links, { name: '', url: '' }])}>
        Add link
      </Button>
    </fieldset>
  );
}

const asLinks = value => Array.isArray(value) ? value : Object.entries(value || {}).map(([name, url]) => ({ name, url }));

function fieldChanges(fields, original) {
  return Object.fromEntries(Object.entries(fields).filter(([key, value]) => key === 'links'
    ? JSON.stringify(value) !== JSON.stringify(original.links)
    : value !== original[key]));
}

function OrgMetadataForm({
  section = 'profile',
  orgId,
  orgChainId,
  currentName,
  currentDescription,
  currentLinks,
  currentLogoHash,
  currentHideTreasury,
  currentBackgroundColor,
  currentUseTokenSymbol,
  currentTokenSymbol,
  currentTaskPayoutHoursOnly,
  currentTaskPayoutHourlyRate,
}) {
  const toast = useToast();
  const pickerId = React.useId();
  const { addToIpfs, safeFetchFromIpfs } = useIPFScontext();
  const { factory, txManager, isReady } = useWeb3Services();
  const { executeWithNotification } = useTransactionWithNotification();
  const { isPasskeyUser, accountAddress } = useAuth();
  const captureScope = useOrganizationWriteScope({ orgId, chainId: orgChainId, account: accountAddress, factory, txManager });
  const { chain: connectedChain } = useAccount();
  const { switchChainAsync } = useSwitchChain();

  // Fetch infrastructure addresses from the ORG'S chain subgraph (not default/home chain).
  // Per-chain client prevents cache poisoning: each endpoint has its own InMemoryCache.
  const orgSubgraphUrl = orgChainId ? getSubgraphUrl(orgChainId) : null;
  const orgClient = useMemo(() => getClient(orgSubgraphUrl), [orgSubgraphUrl]);
  const { data: infraData, loading: infraLoading, error: infraError } = useQuery(
    ORG_INFRASTRUCTURE_QUERY,
    {
      client: orgClient,
      skip: !orgSubgraphUrl,
    }
  );

  // Extract OrgRegistry address from infrastructure data
  const orgRegistryAddress = infraData?.poaManagerContracts?.[0]?.orgRegistryProxy || null;

  // Payout and appearance settings can arrive after the profile. Keep only
  // actual edits in local state, so late reads still fill untouched fields.
  const indexed = useMemo(() => ({
    name: currentName || '',
    description: currentDescription || '',
    links: asLinks(currentLinks),
    logoCid: currentLogoHash || '',
    backgroundColor: currentBackgroundColor || '',
    hideTreasury: currentHideTreasury === true,
    useTokenSymbol: currentUseTokenSymbol === true,
    taskPayoutHoursOnly: currentTaskPayoutHoursOnly === true,
    taskPayoutHourlyRate: String(currentTaskPayoutHourlyRate ?? DEFAULT_HOURLY_RATE),
  }), [currentName, currentDescription, currentLinks, currentLogoHash, currentBackgroundColor,
    currentHideTreasury, currentUseTokenSymbol, currentTaskPayoutHoursOnly, currentTaskPayoutHourlyRate]);
  const [draft, setDraft] = useState({});
  const [confirmed, setConfirmed] = useState({});
  const [logoPreview, setLogoPreview] = useState(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const original = { ...indexed, ...confirmed };
  const {
    name, description, links, logoCid: logoURL, backgroundColor: bgColor, hideTreasury,
    useTokenSymbol, taskPayoutHoursOnly, taskPayoutHourlyRate,
  } = { ...original, ...draft };
  const tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol: currentTokenSymbol });

  // A successful write can be ahead of its indexed read. Release each
  // optimistic value as soon as that field catches up.
  useEffect(() => {
    setConfirmed(previous => {
      const pending = fieldChanges(previous, indexed);
      return Object.keys(pending).length === Object.keys(previous).length ? previous : pending;
    });
  }, [indexed]);

  useEffect(() => () => {
    if (logoPreview) URL.revokeObjectURL(logoPreview);
  }, [logoPreview]);

  useEffect(() => {
    setIsSubmitting(false);
    setLogoUploading(false);
  }, [orgId, orgChainId, accountAddress, factory, txManager]);

  const edit = (key, value) => setDraft(previous => fieldChanges({ ...previous, [key]: value }, original));
  const changes = fieldChanges(draft, original);
  const invalidRate = !validHourlyRate(taskPayoutHourlyRate);
  if (!taskPayoutHoursOnly && invalidRate) delete changes.taskPayoutHourlyRate;
  const changed = Object.keys(changes).length > 0;
  const invalidLink = changes.links?.some(item => !validOrganizationLink(item));
  const issue = !name.trim() ? 'Enter an organization name in Profile.'
    : invalidLink ? 'Give each link a name and a URL starting with https:// or http://, or remove it in Profile.'
    : taskPayoutHoursOnly && invalidRate ? 'Enter an hourly rate greater than zero in Work & rewards.' : '';

  const handleSubmit = async () => {
    const scope = captureScope();
    if (issue) {
      toast({
        title: issue,
        status: 'error',
        duration: 3000,
      });
      return;
    }

    if (!isReady || !factory) {
      toast({
        title: 'Not ready yet',
        description: 'Still getting things ready — give it a moment, then try again. If this keeps happening, sign in again.',
        status: 'error',
        duration: 3000,
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // The adapter re-reads the original document at save time. Omitting
      // untouched values (including the name) preserves newer remote changes.
      const { name: editedName, ...updates } = changes;
      if (updates.description !== undefined) updates.description = updates.description.trim();
      if (updates.logoCid === '') updates.logoCid = null;
      if (updates.backgroundColor !== undefined) updates.backgroundColor = updates.backgroundColor.trim() || null;
      if (updates.taskPayoutHourlyRate !== undefined) updates.taskPayoutHourlyRate = normalizeHourlyRate(updates.taskPayoutHourlyRate);

      const { intent } = await prepareOrganizationMetadataUpdate({
        client: orgClient,
        orgId,
        orgRegistryAddress,
        name: editedName,
        updates,
        fetchMetadata: safeFetchFromIpfs,
        uploadMetadata: addToIpfs,
        assertCurrent: scope.assertCurrent,
      });

      // Switch EOA wallet to org's chain if needed
      if (!isPasskeyUser && orgChainId && connectedChain?.id !== orgChainId) {
        const networkName = getNetworkByChainId(orgChainId)?.name || 'the correct network';
        toast({
          title: 'Switching network',
          description: `Switching to ${networkName}...`,
          status: 'info',
          duration: 3000,
        });
        await switchChainAsync({ chainId: orgChainId });
      }

      scope.assertCurrent();
      const result = await executeWithNotification(
        () => {
          scope.assertCurrent();
          return executeCoreIntent(factory, txManager, intent);
        },
        {
          pendingMessage: 'Saving organization settings…',
          successMessage: 'Organization settings saved',
          errorMessage: 'Could not save organization settings',
          refreshEvent: RefreshEvent.METADATA_UPDATED,
        }
      );
      if (result?.success && scope.isCurrent()) {
        setConfirmed(previous => ({ ...previous, ...changes }));
        setDraft({});
        setLogoPreview(null);
      }
    } catch (error) {
      if (!scope.isCurrent()) return;
      console.error('Error updating metadata:', error);
      toast({
        title: 'Error',
        description: error.message || 'Could not save organization settings',
        status: 'error',
        duration: 5000,
      });
    } finally {
      if (scope.isCurrent()) setIsSubmitting(false);
    }
  };

  // Show loading state while fetching infrastructure
  if (infraLoading) {
    return (
      <Card variant="elevated" borderRadius="2xl">
        <CardBody>
          <VStack spacing={4} py={8}>
            <PulseLoader size="lg" color="coral.500" />
            <Text color="warmGray.600">Loading organization settings…</Text>
          </VStack>
        </CardBody>
      </Card>
    );
  }

  // Show error if infrastructure fetch failed
  if (infraError) {
    return (
      <Card variant="elevated" borderRadius="2xl">
        <CardBody>
          <Alert status="error" borderRadius="xl" bg="red.50">
            <AlertIcon />
            <Text>Could not load organization settings. Refresh the page to try again.</Text>
          </Alert>
        </CardBody>
      </Card>
    );
  }

  // Show warning if OrgRegistry not found
  if (!orgRegistryAddress) {
    return (
      <Card variant="elevated" borderRadius="2xl">
        <CardBody>
          <Alert status="warning" borderRadius="xl" bg="orange.50">
            <AlertIcon />
            <Text>Organization settings are unavailable. Setup may still be in progress.</Text>
          </Alert>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className={styles.columns}>
      <div>
        <fieldset className={styles.form} disabled={isSubmitting}>
          <section hidden={section !== 'profile'}>
            <h2>Organization profile</h2>
            <div className={styles.fields}>
              <FormControl isRequired>
                <div className={styles.labelRow}>
                  <FormLabel>Organization name</FormLabel>
                  <FormHelperText>{name.length}/64</FormHelperText>
                </div>
                <Input value={name} onChange={e => edit('name', e.target.value)} placeholder="Organization name" maxLength={64} />
              </FormControl>
              <FormControl>
                <div className={styles.labelRow}>
                  <FormLabel>Description</FormLabel>
                  <FormHelperText>{description.length}/500</FormHelperText>
                </div>
                <Textarea value={description} onChange={e => edit('description', e.target.value)}
                  placeholder="What does your organization do, and who is it for?" rows={4} maxLength={500} />
              </FormControl>
              <LinksEditor links={links} onChange={value => edit('links', value)} />
            </div>
          </section>

          <section hidden={section !== 'appearance'}>
            <h2>Appearance</h2>
            <div className={styles.fields}>
              <div>
                <h3>Organization logo</h3>
                <LogoUpload
                  key={`${orgId}:${orgChainId}:${accountAddress}`}
                  name={name}
                  disabled={isSubmitting}
                  captureScope={captureScope}
                  logoURL={logoURL}
                  localPreview={logoPreview}
                  onUpload={(cid, blobUrl) => {
                    edit('logoCid', cid);
                    setLogoPreview(blobUrl);
                  }}
                  onRemove={() => {
                    edit('logoCid', '');
                    setLogoPreview(null);
                  }}
                  onUploadingChange={setLogoUploading}
                />
              </div>
              <FormControl>
                <FormLabel>Background Color</FormLabel>
                <HStack spacing={2}>
                  <Input id={pickerId} aria-label="Choose background color" type="color"
                    value={/^#[0-9a-f]{6}$/i.test(bgColor) ? bgColor : '#233756'}
                    onChange={e => edit('backgroundColor', e.target.value)} w="56px" p={1} cursor="pointer" />
                  <Input value={bgColor} onChange={e => edit('backgroundColor', e.target.value)}
                    placeholder="#233756 or linear-gradient(...)" flex={1} />
                  {!!bgColor && (
                    <IconButton icon={<CloseIcon boxSize={2.5} />} variant="ghost" color="gray.600"
                      onClick={() => edit('backgroundColor', '')} aria-label="Clear background color" />
                  )}
                </HStack>
                <FormHelperText>Choose a color, enter a CSS color or gradient, or clear it to use the default.</FormHelperText>
              </FormControl>
              <FormControl className={styles.setting}>
                <div>
                  <FormLabel htmlFor="hide-treasury">Hide Treasury</FormLabel>
                  <FormHelperText>Remove Treasury from the organization navigation.</FormHelperText>
                </div>
                <Switch id="hide-treasury" isChecked={hideTreasury} onChange={e => edit('hideTreasury', e.target.checked)} colorScheme="purple" />
              </FormControl>
            </div>
          </section>

          <section hidden={section !== 'rewards'}>
            <h2>Work &amp; rewards</h2>
            <div className={styles.fields}>
              <FormControl className={styles.setting}>
                <div>
                  <FormLabel htmlFor="use-token-symbol">Use the short name for {DEFAULT_TOKEN_LABEL}</FormLabel>
                  <FormHelperText>
                    {currentTokenSymbol?.trim()
                      ? `Show ${currentTokenSymbol.trim()} instead of ${DEFAULT_TOKEN_LABEL} in balances and rewards.`
                      : `Until a short name is available, members will see ${DEFAULT_TOKEN_LABEL}.`}
                  </FormHelperText>
                </div>
                <Switch id="use-token-symbol" isChecked={useTokenSymbol} onChange={e => edit('useTokenSymbol', e.target.checked)} colorScheme="purple" />
              </FormControl>
              <FormControl className={styles.setting}>
                <div>
                  <FormLabel htmlFor="task-payout-hours-only">Pay by hours only</FormLabel>
                  <FormHelperText>
                    {taskPayoutHoursOnly
                      ? 'Rewards use the hourly rate and estimated hours, regardless of difficulty.'
                      : 'Rewards currently depend on estimated hours and task difficulty.'}
                  </FormHelperText>
                </div>
                <Switch id="task-payout-hours-only" isChecked={taskPayoutHoursOnly}
                  onChange={e => edit('taskPayoutHoursOnly', e.target.checked)} colorScheme="purple" />
              </FormControl>
              {taskPayoutHoursOnly && (
                <FormControl>
                  <FormLabel htmlFor="task-payout-hourly-rate">{tokenLabel} per hour</FormLabel>
                  <Input id="task-payout-hourly-rate" type="text" inputMode="decimal" maxW="160px" aria-invalid={invalidRate}
                    value={taskPayoutHourlyRate}
                    onChange={e => edit('taskPayoutHourlyRate', e.target.value)} />
                </FormControl>
              )}
            </div>
          </section>
        </fieldset>
        <div className={styles.save}>
          <p role="status" data-error={!!issue}>
            {issue || (logoUploading ? 'Uploading your logo…' : !changed && Object.keys(confirmed).length ? 'Saved. Updates may take a moment to appear.'
              : 'Profile, appearance and rewards save together without a vote.')}
          </p>
          <Button bg="var(--commons-violet)" color="white" _hover={{ bg: '#4c2687' }}
            onClick={handleSubmit} isLoading={isSubmitting} loadingText="Saving…"
            isDisabled={!changed || !!issue || logoUploading || isSubmitting}>
            Save Changes
          </Button>
        </div>
      </div>
      {section === 'rewards'
        ? <RewardsPreview tokenLabel={tokenLabel} hoursOnly={taskPayoutHoursOnly} hourlyRate={taskPayoutHourlyRate} />
        : <IdentityPreview name={name} description={description} links={links} logo={logoPreview || logoURL} color={bgColor} />}
    </div>
  );
}

export default function OrgMetadataEditor(props) {
  return <OrgMetadataForm key={`${props.orgId}:${props.orgChainId}`} {...props} />;
}

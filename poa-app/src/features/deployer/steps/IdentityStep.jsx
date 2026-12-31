import React, { useEffect, useRef, useState } from 'react'
import { Image } from '@chakra-ui/react'
import { PiCaretDown, PiCoins, PiImage, PiLink, PiTrash, PiUploadSimple, PiUsersThree } from 'react-icons/pi'
import { useDropzone } from 'react-dropzone'
import { useIPFScontext } from '@/context/ipfsContext'
import { useIpfsImage } from '@/hooks/useIpfsImage'
import { ACCEPTED_IMAGE_MIME, MAX_LOGO_SIZE_BYTES, validateImageFile } from '@/util/imageUpload'
import { DEFAULT_TOKEN_LABEL, resolveTokenLabel } from '@/util/tokenLabel'
import { useDeployer } from '@/features/deployer/context/DeployerContext'
import { NavigationButtons } from '@/features/deployer/components/common'
import { validateOrganizationStep } from '@/features/deployer/validation/schemas'
import styles from '@/features/deployer/steps/IdentityStep.module.css'

const examples = {
  'worker-coop': ['Sunrise Bakery Collective', 'We bake for the neighborhood and run the shop together.'],
  'student-org': ['Prairie Radio', 'We run a campus radio station and train new hosts.'],
  'creative-collective': ['The Print Room', 'We share a print studio and put on local exhibitions.'],
  'open-source': ['Open Trails', 'We build free maps that work offline.'],
  'community-dao': ['Maple Street Garden', 'Neighbors grow fresh food on a shared plot.'],
  custom: ['Saturday Repair Club', 'We teach each other to fix everyday things.'],
}

function ProfilePreview({ organization }) {
  const { name, description, links, logoPreviewUrl, logoURL } = organization
  const src = useIpfsImage(logoPreviewUrl || logoURL)
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
  const linkNames = links.map(link => link.name.trim()).filter(Boolean)

  return (
    <aside className={styles.preview} data-setup-card="" aria-label="Public profile preview">
      <div className={styles.cover}>
        <span className={styles.kicker}>Public profile preview</span>
        <svg className={styles.sunrise} viewBox="0 0 152 68" aria-hidden="true" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="83" cy="54" r="30" fill="var(--sun)" />
          <path d="M83 14V4m-20 16-6-9m-9 23-9-5m63-9 6-9m8 23 10-6" />
          <path d="M2 68Q38 20 104 68" fill="#ceefc6" />
          <path d="M64 68Q116 30 170 56V72H64Z" fill="var(--paper)" />
        </svg>
      </div>
      <div className={styles.mark} aria-hidden>
        {src ? <Image src={src} alt="" /> : initials || <PiUsersThree size="65%" />}
      </div>
      <div className={styles.copy}>
        <h2>{name.trim() || 'Your organization'}</h2>
        <p>{description.trim() || 'What brings you together?'}</p>
        {!!linkNames.length && <div className={styles.linkNames}>{linkNames.join(' · ')}</div>}
      </div>
    </aside>
  )
}

function LogoUpload({ organization, onChange, uploading, setUploading }) {
  const { addToIpfs } = useIPFScontext()
  const [error, setError] = useState('')
  const current = useRef(false)
  useEffect(() => {
    current.current = true
    return () => { current.current = false }
  }, [])

  async function onDrop(files, rejections) {
    const file = files[0]
    if (rejections.length || !file || !Object.hasOwn(ACCEPTED_IMAGE_MIME, file.type)) {
      setError('Choose one PNG, JPG, GIF or WebP file.')
      return
    }
    const check = validateImageFile(file, MAX_LOGO_SIZE_BYTES)
    if (!check.valid) {
      setError(check.error)
      return
    }
    setError('')
    setUploading(true)
    try {
      const { path } = await addToIpfs(file)
      // An upload from a discarded draft cannot set the next group's logo.
      if (current.current) onChange({ url: path, previewUrl: URL.createObjectURL(file) })
    } catch {
      if (current.current) setError('We couldn’t upload this image. Try again or add a logo later.')
    } finally {
      if (current.current) setUploading(false)
    }
  }

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: ACCEPTED_IMAGE_MIME, multiple: false, disabled: uploading, onDrop,
  })

  return (
    <div>
      <h2>Logo</h2>
      <p id="logo-note" className={styles.hint}>Public as soon as you upload, even if you leave. PNG, JPG, GIF or WebP up to 2 MB.</p>
      <div className={styles.actions}>
        <div {...getRootProps({ role: 'button', className: styles.upload, 'aria-describedby': 'logo-note', 'aria-disabled': uploading })}>
          <input {...getInputProps({ 'aria-label': 'Logo file' })} />
          <PiUploadSimple size={19} aria-hidden />
          {uploading ? 'Uploading logo…' : isDragActive ? 'Drop logo here' : organization.logoURL ? 'Replace logo' : 'Upload or drop logo'}
        </div>
        {organization.logoURL && (
          <button type="button" onClick={() => { setError(''); onChange('') }} disabled={uploading}>Remove logo</button>
        )}
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
  )
}

function webAddress(input) {
  const url = input.trim()
  if (!url.includes('.') || /^[a-z][\w+.-]*:/i.test(url)) return url
  return 'https://' + url
}

function prepareProfile(organization) {
  const cleaned = {
    name: organization.name.trim(),
    description: organization.description.trim(),
    links: organization.links.map(link => ({ ...link, name: link.name.trim(), url: webAddress(link.url) })),
    tokenName: organization.tokenName?.trim() || '',
    tokenSymbol: organization.tokenSymbol?.trim() || '',
  }
  // A blank short name gets a technical default at launch. Keep the member label as Shares.
  cleaned.useTokenSymbol = organization.useTokenSymbol === true && !!cleaned.tokenSymbol
  const { errors } = validateOrganizationStep({ ...organization, ...cleaned })
  // Without an explicit asset name the deployer appends " Token" to the org name.
  // The host enforces a 64-byte maximum including that suffix.
  const needsRewardName = !errors.name && !cleaned.tokenName && new TextEncoder().encode(cleaned.name).length > 58
  if (needsRewardName) {
    errors.name = ['Use 58 characters or fewer, or choose a shorter full name under Reward name.']
  }
  if (errors.tokenName) errors.tokenName = ['Keep the full name within 64 bytes. Some characters use more than one.']
  if (errors.tokenSymbol) errors.tokenSymbol = ['Keep the short name within 16 bytes. Some characters use more than one.']
  // Untouched optional rows can be skipped. Keep errors on their original row until submission succeeds.
  cleaned.links = cleaned.links.filter((link, index) => {
    const url = `links.${index}.url`
    if (!link.url && !link.name) {
      delete errors[`links.${index}.name`]
      delete errors[url]
      return false
    }
    if (errors[url]) errors[url] = ['Enter a web address like https://example.org.']
    return true
  })
  return { cleaned, errors, needsRewardName }
}

export function IdentityStep() {
  const { state, actions } = useDeployer()
  const { organization, ui } = state
  const { links, description, tokenSymbol, useTokenSymbol } = organization
  const [exampleName, exampleAbout] = examples[ui.selectedTemplate] || examples.custom
  const linkCount = links.filter(link => link.name.trim() && link.url.trim()).length
  const extras = [organization.logoURL && 'Logo', linkCount > 0 && `${linkCount} link${linkCount === 1 ? '' : 's'}`].filter(Boolean)
  const label = resolveTokenLabel({ useTokenSymbol, symbol: tokenSymbol })
  const [uploading, setUploading] = useState(false)
  const [errors, setErrors] = useState({})
  const details = useRef(null)
  const rewardNames = useRef(null)
  const form = useRef(null)

  function change(field, value) {
    actions.updateOrganization({ [field]: value })
    if (errors[field] || (field === 'links' && Object.keys(errors).some(key => key.startsWith('links.'))) || (field === 'tokenName' && errors.name)) {
      setErrors(previous => Object.fromEntries(Object.entries(previous).filter(([name]) =>
        name !== field && !name.startsWith(field + '.') && !(field === 'tokenName' && name === 'name')
      )))
    }
  }

  function submit(destination) {
    if (uploading) return
    const { cleaned, errors: issues, needsRewardName } = prepareProfile(organization)
    setErrors(issues)
    const first = Object.keys(issues)[0]
    if (first) {
      if (first.startsWith('links')) details.current.open = true
      if (first === 'tokenName' || first === 'tokenSymbol' || needsRewardName) {
        rewardNames.current.open = true
      }
      requestAnimationFrame(() => form.current?.elements.namedItem(first)?.focus())
      return
    }
    // Final metadata includes later choices. Only CreatePage publishes it, at launch.
    actions.updateOrganization(cleaned)
    if (destination) actions.goToStep(Number(destination))
    else actions.nextStep()
  }

  function control(name) {
    return {
      id: name, name,
      'aria-invalid': !!errors[name],
      'aria-describedby': errors[name] ? name + '-error' : name === 'description' ? 'about-limit' : undefined,
    }
  }

  function error(name) {
    return errors[name] && <span className={styles.error} id={name + '-error'}>{errors[name][0]}</span>
  }

  function editLink(index, patch) {
    change('links', links.map((link, i) => i === index ? { ...link, ...patch } : link))
  }

  return (
    <>
      <form id="setup-details" className={styles.identity} ref={form} noValidate onSubmit={event => {
        event.preventDefault()
        submit(event.nativeEvent?.submitter?.value)
      }}>
        <header>
          <h1>Introduce your group</h1>
        </header>

        <div className={styles.spread}>
          <div className={styles.fields}>
            <div>
              <label htmlFor="name">Organization name</label>
              <input {...control('name')} required maxLength={100} value={organization.name}
                placeholder={exampleName}
                onChange={event => change('name', event.target.value)} />
              {error('name')}
            </div>
            <div>
              <label htmlFor="description">About</label>
              <textarea {...control('description')} required rows={4} maxLength={500} value={description}
                placeholder={exampleAbout}
                onChange={event => change('description', event.target.value)} />
              <div className={styles.count}>
                <span id="about-limit">At least 10 characters</span>
                <span>{description.length}/500</span>
              </div>
              {error('description')}
            </div>
          </div>

          <ProfilePreview organization={organization} />
        </div>

        <details ref={details} className={styles.extras}>
          <summary>
            <PiImage size={21} aria-hidden />
            Logo and links
            <span className={styles.hint} role="status">{uploading ? 'Uploading…' : extras.join(' · ') || 'Optional'}</span>
            <PiCaretDown size={18} aria-hidden />
          </summary>
          <div className={styles.extraBody}>
            <LogoUpload organization={organization} uploading={uploading} setUploading={setUploading} onChange={actions.setLogoURL} />
            <div>
              <h2>Links</h2>
              {links.map((link, index) => {
                const name = `links.${index}.name`
                const url = `links.${index}.url`
                return (
                  <div className={styles.linkRow} key={index}>
                    <div>
                      <label htmlFor={name}>Link label</label>
                      <input {...control(name)} value={link.name} placeholder="Website" maxLength={50}
                        onChange={event => editLink(index, { name: event.target.value })} />
                      {error(name)}
                    </div>
                    <div>
                      <label htmlFor={url}>Web address</label>
                      <input {...control(url)} value={link.url} placeholder="https://example.org" inputMode="url" autoCapitalize="none"
                        onChange={event => editLink(index, { url: event.target.value })} />
                      {error(url)}
                    </div>
                    <button type="button" aria-label={`Remove link ${index + 1}`}
                      onClick={() => change('links', links.filter((_, i) => i !== index))}>
                      <PiTrash size={19} aria-hidden />
                    </button>
                  </div>
                )
              })}
              {error('links')}
              {links.length < 10 && (
                <button type="button" className={styles.add} onClick={() => {
                  change('links', [...links, { name: '', url: '' }])
                  requestAnimationFrame(() => form.current?.elements.namedItem(`links.${links.length}.name`)?.focus())
                }}><PiLink size={18} aria-hidden />Add link</button>
              )}
            </div>
          </div>
        </details>

        <details ref={rewardNames} className={styles.extras}>
          <summary>
            <PiCoins size={21} aria-hidden />
            Reward name
            <span className={styles.hint}>{label}</span>
            <PiCaretDown size={18} aria-hidden />
          </summary>
          <div className={styles.rewardNames}>
            <p className={styles.hint}>Enable rewards and set limits in Tools.</p>
            <div className={styles.names}>
              <div>
                <label htmlFor="tokenName">Full name</label>
                <input {...control('tokenName')} value={organization.tokenName || ''} maxLength={64}
                  placeholder={`${organization.name.trim() || 'Your organization'} ${label}`}
                  onChange={event => change('tokenName', event.target.value)} />
                {error('tokenName')}
              </div>
              <div>
                <label htmlFor="tokenSymbol">Short name</label>
                <input {...control('tokenSymbol')} value={tokenSymbol || ''} maxLength={16} placeholder={DEFAULT_TOKEN_LABEL}
                  autoCapitalize="none" onChange={event => change('tokenSymbol', event.target.value)} />
                {error('tokenSymbol')}
              </div>
            </div>
            <label className={styles.option}>
              <input type="checkbox" name="useTokenSymbol" checked={useTokenSymbol === true}
                onChange={event => change('useTokenSymbol', event.target.checked)} />
              Use the short name for rewards and balances
            </label>
            <p className={styles.hint}>Members will see <strong>{label}</strong>.</p>
          </div>
        </details>

        <label className={styles.option}>
          <input type="checkbox" name="autoUpgrade" checked={organization.autoUpgrade}
            onChange={event => change('autoUpgrade', event.target.checked)} />
          <span>Automatic updates
            <small className={styles.hint}>{organization.autoUpgrade
              ? 'Apply updates as Poa approves them.'
              : 'Your group decides when to update.'}</small>
          </span>
        </label>

        {!!Object.keys(errors).length && <p role="alert" className={styles.error}>Check the highlighted fields before continuing.</p>}
      </form>
      <NavigationButtons onNext={() => submit()} nextLabel="Continue to roles"
        nextDisabled={uploading} backDisabled={uploading} />
    </>
  )
}

export default IdentityStep

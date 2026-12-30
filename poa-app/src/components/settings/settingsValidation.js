// The editor and the public preview should agree about which links work.
export function validOrganizationLink(link) {
  if (typeof link?.name !== 'string' || !link.name.trim() || typeof link.url !== 'string') return false;
  if (!/^https?:\/\/[^\s/]/i.test(link.url) || /\s/.test(link.url)) return false;
  try {
    return !!new URL(link.url).hostname;
  } catch {
    return false;
  }
}

// The payout calculator falls back to a default for missing metadata. Never
// apply that fallback to an incomplete edit or show it as a real preview.
export function validHourlyRate(value) {
  return /^(?:\d+\.?\d*|\.\d+)$/.test(value) && Number.isFinite(Number(value)) && Number(value) > 0;
}

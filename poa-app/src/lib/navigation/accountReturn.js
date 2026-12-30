import { getDefaultOrgForHost } from '@/config/hostDefaultOrg';

const single = (value) => typeof value === 'string' && value.trim() ? value : null;
const organization = (query) => single(query.org) || single(query.userDAO);

// The URL carries provenance across refresh/history without shared storage that
// could restore a different organization after an account or organization switch.
export function accountReturnTarget(query = {}) {
  return validatedReturn(query, false);
}

function validatedReturn(query, entering) {
  if (Array.isArray(query.org) || Array.isArray(query.userDAO) || (single(query.org) && single(query.userDAO) && query.org !== query.userDAO)) return '/';
  // WhiteLabelUrlCleaner can remove the default from both the source page
  // and Account. Only an absent selector can inherit the current host.
  const target = single(query.returnTo);
  const hostOrg = target && typeof window !== 'undefined' && window.location ? getDefaultOrgForHost() : '';
  const org = organization(query) || (query.org == null && query.userDAO == null && hostOrg);
  if (!org) return '/';
  const fallback = `/home/?org=${encodeURIComponent(org)}`;
  if (!target || !target.startsWith('/') || target.startsWith('//') || /[\\\u0000-\u0020]/.test(target)) return fallback;
  try {
    const url = new URL(target, 'https://poa.invalid');
    const decodedPath = decodeURIComponent(url.pathname);
    if (decodedPath.startsWith('//') || /[\\\u0000-\u0020]/.test(decodedPath)) return fallback;
    if (url.origin !== 'https://poa.invalid' || decodedPath.replace(/\/$/, '') === '/account') return fallback;
    if (url.searchParams.getAll('org').length > 1 || url.searchParams.getAll('userDAO').length > 1) return fallback;
    // Pin the source before embedding it. A copied Account link must never
    // apply those view parameters to another host's default organization.
    if (entering && org === hostOrg && !url.searchParams.has('org') && !url.searchParams.has('userDAO')) {
      url.searchParams.set('org', org);
    }
    const targetOrg = url.searchParams.get('org') ?? url.searchParams.get('userDAO');
    if (targetOrg !== org || (url.searchParams.has('org') && url.searchParams.has('userDAO') && url.searchParams.get('userDAO') !== org)) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return fallback; }
}

export function accountEntryUrl(org, returnTo) {
  if (!single(org)) return '/account/';
  const query = { org, returnTo };
  return `/account/?${new URLSearchParams({ org, returnTo: validatedReturn(query, true) })}`;
}

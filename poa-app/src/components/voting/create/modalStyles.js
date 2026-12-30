// Layout specific to the wizard. Form controls and focus states come from the
// shared Commons dialog. The role form renders its navigation into our footer.
export const createVoteModalStyles = {
  // The shared light role form normally uses warm gray on cream. Its help
  // text needs a stronger contrast on the white voting surface.
  '& [data-testid="role-form"], & [data-testid="role-form-back"]': {
    '--chakra-colors-warmGray-500': 'var(--commons-muted)',
  },
  '& [data-testid="role-form"] [role="progressbar"]': { bg: 'var(--commons-violet)' },
  '& [data-testid="role-form-add-project"]': { flexShrink: 0 },
  '& [data-testid="role-form-next"]': {
    minH: '44px', height: 'auto', py: 2, whiteSpace: 'normal',
    bg: 'var(--commons-link)', color: 'white', _hover: { bg: '#003e94' },
    _disabled: { bg: '#e8ebf2', color: '#576073', opacity: 1 },
  },
  '& .chakra-form__label': { fontSize: 'sm', fontWeight: 600, mb: 1.5 },
  '& [data-testid="vote-restrictions"] .chakra-wrap__list': {
    display: 'grid', gridTemplateColumns: { base: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
  },
  '& [data-testid="role-form"] [aria-label="Creation steps"] .chakra-wrap__list': {
    display: 'grid', gridTemplateColumns: { base: 'repeat(3, minmax(0, 1fr))', md: 'repeat(6, minmax(0, 1fr))' },
  },
  '& [data-testid="role-form"] [aria-label="Creation steps"] .chakra-button': {
    color: 'var(--commons-muted)', minH: '40px', height: 'auto', whiteSpace: 'normal',
    bg: 'transparent', _hover: { bg: '#f5f6fa' },
    '&[aria-current="step"]': { bg: '#f2edff', color: 'var(--commons-violet)' },
  },
  '& [data-testid="role-form"] button[aria-pressed]': {
    color: 'var(--commons-ink)', borderColor: 'var(--commons-line)', minH: '40px',
    whiteSpace: 'normal', height: 'auto', py: 2, _hover: { bg: '#f5f6fa' },
    '&[aria-pressed="true"]': { color: 'var(--commons-violet)', bg: '#f2edff', borderColor: 'var(--commons-violet)' },
  },
};

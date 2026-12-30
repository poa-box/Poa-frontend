// Chakra renders dialogs in a portal outside the page's .poa-commons scope.
// Set the scope on the surface itself. Leave size and focus policy to each flow.
export const commonsDialogProps = {
  className: 'poa-commons',
  bg: 'white',
  color: 'var(--commons-ink)',
  borderRadius: '16px',
  boxShadow: '0 12px 48px rgba(20,25,40,.17)',
  mx: 3,
  my: 4,
  maxH: 'calc(100dvh - 2rem)',
  overflowWrap: 'anywhere',
  sx: {
    colorScheme: 'light',
    '& .chakra-modal__header, & .chakra-alertdialog__header': {
      fontFamily: 'var(--commons-heading)', fontSize: 'xl', fontWeight: 700, letterSpacing: '-.026em', lineHeight: 1.3,
    },
    '& .chakra-modal__body': { overscrollBehavior: 'contain', minW: 0 },
    '& .chakra-modal__close-btn': { color: 'var(--commons-muted)', width: '40px', height: '40px', _hover: { bg: '#f1f3f8' } },
    '& .chakra-input, & .chakra-textarea, & .chakra-select, & .chakra-numberinput__field': {
      minW: 0, minH: '40px', bg: 'white', color: 'var(--commons-ink)', borderColor: '#798398',
      fontSize: { base: '16px', md: 'sm' },
      _placeholder: { color: '#666f81', opacity: 1 },
      _hover: { borderColor: 'var(--commons-muted)' },
      _invalid: { borderColor: 'red.600', boxShadow: '0 0 0 1px var(--chakra-colors-red-600)' },
      _focusVisible: { borderColor: 'var(--commons-link)', boxShadow: '0 0 0 1px var(--commons-link)' },
      _disabled: { bg: '#f4f5f7', color: 'var(--commons-muted)', opacity: 1 },
    },
    '& .chakra-input__right-addon, & .chakra-input__left-addon': {
      bg: '#f3f5fa', color: 'var(--commons-muted)', borderColor: '#798398',
    },
    '& .chakra-switch__track': {
      bg: '#70798b', _checked: { bg: 'var(--commons-violet)' },
    },
    '& .chakra-form__error-message, & .chakra-form__required-indicator': { color: 'red.700' },
    '& .chakra-radio__control, & .chakra-checkbox__control': {
      borderColor: '#798398',
      _checked: { bg: 'var(--commons-violet)', borderColor: 'var(--commons-violet)', color: 'white' },
    },
    '& .chakra-radio__label, & .chakra-checkbox__label': { minW: 0, overflowWrap: 'anywhere' },
    '& :is(button, a, summary):focus-visible, & [data-focus-visible]': {
      outline: '2px solid var(--commons-link)', outlineOffset: '2px',
    },
    '@media (prefers-reduced-motion: reduce)': {
      '& .chakra-button, & .chakra-radio__control, & .chakra-switch__thumb': { transition: 'none' },
    },
  },
};

export const commonsPrimaryProps = {
  variant: 'solid',
  minHeight: '44px',
  height: 'auto',
  py: 2,
  whiteSpace: 'normal',
  borderRadius: 'lg',
  bg: 'var(--commons-link)',
  color: 'white',
  fontWeight: 600,
  _hover: { bg: '#003e94', _disabled: { bg: '#e8ebf2' } },
  _active: { bg: '#032f6e' },
  _disabled: { bg: '#e8ebf2', color: '#576073', cursor: 'not-allowed', opacity: 1 },
};

// Chakra sends border and background props on Radio to the dot. Style the
// surrounding label from the group so the whole tappable row shows selection.
export const commonsChoiceGroupStyles = {
  '& .chakra-radio, & .chakra-checkbox': {
    w: 'full', px: 4, py: 3, minH: '48px',
    borderRadius: 'lg', border: '1px solid #ced3df',
    _checked: { bg: '#f4f0ff', borderColor: 'var(--commons-violet)' },
    _hover: { borderColor: 'var(--commons-violet)' },
    '&:has(input:focus-visible)': { outline: '2px solid var(--commons-link)', outlineOffset: '2px' },
  },
};

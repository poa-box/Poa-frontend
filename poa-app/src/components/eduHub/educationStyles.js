import { inputStyles } from '@/components/shared/glassStyles';

// Match the dark task and voting dialogs while sharing their form controls.
export const educationDialogStyle = {
  bg: 'rgba(15, 10, 25, 0.97)',
  color: 'white',
  borderRadius: 'xl',
  border: '1px solid rgba(148, 115, 220, 0.3)',
  boxShadow: 'dark-lg',
  sx: {
    '.chakra-form__error-message, .chakra-form__required-indicator': { color: 'red.300' },
  },
};

export const educationFieldStyle = {
  ...inputStyles,
  borderRadius: 'lg',
  fontSize: 'sm',
  focusBorderColor: 'purple.400',
};

export const educationCardStyle = {
  bg: 'white',
  border: '1px solid var(--commons-line)',
  borderRadius: '14px',
  color: 'var(--commons-ink)',
};

export const learningActionStyle = {
  variant: 'solid',
  bg: 'var(--commons-violet)',
  color: 'white',
  fontWeight: 'semibold',
  _hover: { bg: 'purple.700' },
  _active: { bg: 'purple.800' },
};

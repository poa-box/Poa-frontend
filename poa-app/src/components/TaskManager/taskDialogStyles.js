import { commonsDialogProps } from '@/components/shared/commonsDialog';

// Task detail, creation, editing and the tour preview share this surface.
// Scroll only the body, leaving the actions reachable on smaller screens.
export const taskDialogProps = {
  ...commonsDialogProps,
  sx: {
    ...commonsDialogProps.sx,
    '& .chakra-modal__header': {
      paddingInlineStart: { base: 4, md: 6 }, paddingInlineEnd: 14, pb: 2,
      flexShrink: 0, maxHeight: '32dvh', overflowY: 'auto',
    },
    '& .chakra-modal__body': {
      ...commonsDialogProps.sx['& .chakra-modal__body'],
      paddingInline: { base: 4, md: 6 }, pb: 5,
    },
    '& .chakra-modal__footer': {
      borderTop: '1px solid var(--commons-line)', paddingInline: { base: 4, md: 6 },
      py: 3, gap: 2, flexShrink: 0, flexWrap: 'wrap', maxHeight: '40dvh', overflowY: 'auto',
    },
    '& .chakra-modal__footer .chakra-button': { minH: '44px', height: 'auto', whiteSpace: 'normal', py: 2 },
    '& .chakra-textarea': { minH: '96px' },
    '& .chakra-input__group': { minWidth: 0 },
    '& .chakra-input__right-addon': {
      minH: '40px', background: '#f6f7fc', color: 'var(--commons-muted)', borderColor: '#929bad',
    },
    '& .chakra-select__wrapper': { minWidth: 0, color: 'var(--commons-ink)' },
    '& .chakra-form__label': { fontSize: 'sm', color: 'var(--commons-ink)', fontWeight: 600 },
    '& .chakra-badge': { textTransform: 'none', whiteSpace: 'normal', fontWeight: 550, fontSize: '13px' },
  },
};

export const taskSecondaryProps = {
  variant: 'ghost', color: 'var(--commons-link)', px: 3,
  _hover: { bg: '#edf3ff' }, _active: { bg: '#e2ecff' },
};

export const taskFieldToggle = active => ({
  'aria-pressed': active,
  color: active ? 'var(--commons-violet)' : 'var(--commons-muted)',
  bg: active ? '#f2edff' : 'white',
  variant: 'outline', borderColor: active ? 'var(--commons-violet)' : '#acb4c0',
  minH: '40px', fontSize: 'sm', fontWeight: 600, whiteSpace: 'normal', height: 'auto', py: 2,
  _hover: { bg: '#f2edff' },
});

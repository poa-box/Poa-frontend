// Keep the rail and the board on the same viewport, including mobile browser UI.
export const workspaceHeight = 'calc(100dvh - var(--commons-nav-height, 65px))';
export const railWidth = 'clamp(196px, 15.75vw, 240px)';
export const taskInset = { base: 4, md: 4, lg: '2vw' };
export const columnStyle = {
  width: '100%',
  height: '100%',
  borderRadius: '12px',
  backgroundColor: '#ececf6',
};

export const projectRowStyle = (selected) => ({
  width: '100%',
  minH: '40px',
  px: 3,
  py: 2,
  borderRadius: 'md',
  fontSize: 'sm',
  textAlign: 'left',
  fontWeight: selected ? '600' : '500',
  bg: selected ? '#eee9fc' : 'transparent',
  color: selected ? 'var(--commons-violet)' : 'var(--commons-ink)',
  _hover: { bg: selected ? '#e6defa' : '#e9ecf4' },
  _focusVisible: { outline: '2px solid var(--commons-link)', outlineOffset: '-2px' },
});

// The board reserves this height below its scrolling column on small screens.
export const TAB_BAR_HEIGHT_PX = 56;
export const mobileTabBarStyle = {
  backgroundColor: 'white',
  borderTop: '1px solid var(--commons-line)',
  paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 8px)',
  paddingTop: '6px',
};

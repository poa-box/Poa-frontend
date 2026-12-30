// Keep the task title and assignee link as independent keyboard targets.
// A pointer can also open the task from the rest of the row or card.
export function taskOpenProps(openTask, label) {
  const open = (event) => {
    if (event.detail && window.getSelection()?.isCollapsed === false) return;
    openTask();
  };

  return {
    onContainerClick(event) {
      if (!event.target.closest('a, button')) open(event);
    },
    titleProps: {
      as: 'button',
      type: 'button',
      'aria-label': label,
      'aria-haspopup': 'dialog',
      onClick: open,
      textAlign: 'left',
      minW: 0,
      userSelect: 'text',
      _focusVisible: { outline: '2px solid currentColor', outlineOffset: '2px' },
    },
  };
}

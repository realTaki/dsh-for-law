// Shared by tool-dispatch policy and the pinned browser MCP transport.
export const browserOperations = Object.freeze([
  'browser_navigate', 'browser_navigate_back', 'browser_snapshot',
  'browser_click', 'browser_type', 'browser_fill_form', 'browser_press_key',
  'browser_select_option', 'browser_hover', 'browser_tabs', 'browser_wait_for',
  'browser_handle_dialog', 'browser_close',
]);

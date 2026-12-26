// '' keeps the old behaviour: Chrome's options page, which reuses an open
// dashboard tab and lands on Decks.
export const DASHBOARD_START_PAGES = [
  { value: '', label: 'Decks (default)' },
  { value: 'study', label: 'Study' },
  { value: 'shadow', label: 'Practice speaking' },
  { value: 'shadow:foundation', label: 'Speaking: Foundation' },
  { value: 'shadow:practice', label: 'Speaking: Practice' },
  { value: 'shadow:plan', label: 'Speaking: Plan' },
  { value: 'notebooks', label: 'Notebooks' },
  { value: 'notes', label: 'Bookmarks' },
  { value: 'import', label: 'Import' },
  { value: 'settings', label: 'Settings' },
  { value: 'stats', label: 'Statistics' },
  { value: 'guide', label: 'Guide' },
] as const;

export type DashboardStartPage = (typeof DASHBOARD_START_PAGES)[number]['value'];

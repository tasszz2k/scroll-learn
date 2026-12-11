import type { FocusCategory } from '../types';

export const FOCUS_CATEGORIES: readonly FocusCategory[] = ['distracting', 'work', 'neutral'];

export const FOCUS_CATEGORY_LABELS: Record<FocusCategory, string> = {
  distracting: 'Distracting',
  work: 'Work',
  neutral: 'Neutral',
};

// Same palette as the popup and dashboard tokens (rose, moss, warm grey).
export const FOCUS_CATEGORY_COLORS: Record<FocusCategory, string> = {
  distracting: '#C4736B',
  work: '#6E7B5C',
  neutral: '#B5AA98',
};

// Where the learner stopped in each exercise, so closing the lab or switching
// tabs does not restart it. localStorage is enough: it is per-device view state,
// and the scores themselves live in IpaProgress.

const STORAGE_KEY = 'scroll-learn:ipa-lab-state';

function readAll(): Record<string, unknown> {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// `key` is '<exercise>:<sound symbol>'.
export function loadLabState<T>(key: string): T | undefined {
  return readAll()[key] as T | undefined;
}

export function saveLabState(key: string, value: unknown): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readAll(), [key]: value }));
  } catch {
    // Blocked or full storage only loses the position.
  }
}

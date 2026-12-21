import { MODEL_REVISION, SPACE_RESOLVE_BASE } from './pinned';

// Cache Storage name used by the pronunciada package.
export const SCORER_CACHE_NAME = 'pronunciada-1';

export interface ScorerUrls {
  revision: string;
  modelUrl: string;
  bundleUrl: string;
}

export function scorerUrls(revision: string = MODEL_REVISION): ScorerUrls {
  const base = `${SPACE_RESOLVE_BASE}${revision}/models/`;
  return { revision, modelUrl: base + 'model.onnx', bundleUrl: base + 'pronunciada-en.bin' };
}

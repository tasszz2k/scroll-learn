import { describe, expect, it } from 'vitest';
import { targetsMatchScorer } from '../src/common/pronScorer/targets';
import { MODEL_BASE_URL, MODEL_REVISION, PRONUNCIADA_VERSION } from '../src/common/pronScorer/pinned';
import pkg from '../package.json';

describe('targetsMatchScorer', () => {
  it('accepts targets built for the same scorer version', () => {
    expect(targetsMatchScorer({ scorerVersion: '1.4.0' }, '1.4.0')).toBe(true);
  });

  it('rejects a different or missing version', () => {
    expect(targetsMatchScorer({ scorerVersion: '1.3.0' }, '1.4.0')).toBe(false);
    expect(targetsMatchScorer({}, '1.4.0')).toBe(false);
    expect(targetsMatchScorer({ scorerVersion: 140 }, '1.4.0')).toBe(false);
  });
});

describe('pinned scorer constants', () => {
  it('keeps the pinned version equal to the exact npm dependency', () => {
    expect(pkg.dependencies.pronunciada).toBe(PRONUNCIADA_VERSION);
  });

  it('builds the model URL from the pinned revision', () => {
    expect(MODEL_REVISION).toMatch(/^[0-9a-f]{40}$/);
    expect(MODEL_BASE_URL).toContain(`/resolve/${MODEL_REVISION}/models/`);
  });
});

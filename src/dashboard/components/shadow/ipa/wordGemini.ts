// Optional vowel-level grading of one spoken word with Gemini audio. Opt-in
// (settings.pronCheckEngine = 'gemini'): the recording leaves the browser.

import { blobToBase64, blobToWav16kMono } from '../../../../common/audioWav';
import { runGeminiJob } from '../../../../common/gemini/router';
import { ipaLabel } from '../../../../common/pronAudio/ipa';

export interface WordCheckInput {
  target: string;
  targetSymbol?: string | null;
  contrastSymbol?: string | null;
  pairWord?: string | null;
}

export interface WordCheckReport {
  heard: string;
  targetSoundOk: boolean;
  confusedWith: string | null;
  score: number; // 0-100
  tip: string;
}

export function buildWordCheckPrompt(input: WordCheckInput): string {
  const lines = [
    'You are a strict but kind English pronunciation coach for a learner of General American English.',
    `The learner was asked to say the single word "${input.target}".`,
  ];
  if (input.targetSymbol) {
    lines.push(`Focus sound: /${ipaLabel(input.targetSymbol)}/.`);
  }
  if (input.contrastSymbol) {
    lines.push(`It is often confused with /${ipaLabel(input.contrastSymbol)}/.`);
  }
  if (input.pairWord) {
    lines.push(`The minimal-pair partner word is "${input.pairWord}".`);
  }
  lines.push(
    'Listen to the audio. Judge only what you hear. Do not assume the learner said the target.',
    'Reply with ONLY one JSON object, no markdown, in this shape:',
    '{"heard": string, "targetSoundOk": boolean, "confusedWith": string|null, "score": number, "tip": string}',
    '- heard: the word you actually heard (lower case).',
    '- targetSoundOk: true only if the focus sound was clearly correct (or the word was right when no focus sound is given).',
    '- confusedWith: the IPA symbol or word it sounded like when wrong, else null.',
    '- score: 0 to 100 for this one word.',
    '- tip: one short sentence of advice in plain English (max 20 words).',
  );
  return lines.join('\n');
}

export function parseWordCheckJSON(text: string): { ok: true; report: WordCheckReport } | { ok: false; error: string } {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return { ok: false, error: 'No JSON object in the reply.' };
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    return { ok: false, error: 'The reply was not valid JSON.' };
  }
  if (typeof raw !== 'object' || raw === null) return { ok: false, error: 'Unexpected reply shape.' };
  const r = raw as Record<string, unknown>;
  const score = typeof r.score === 'number' ? Math.max(0, Math.min(100, Math.round(r.score))) : NaN;
  if (typeof r.heard !== 'string' || typeof r.targetSoundOk !== 'boolean' || Number.isNaN(score)) {
    return { ok: false, error: 'The reply is missing required fields.' };
  }
  return {
    ok: true,
    report: {
      heard: r.heard.trim().toLowerCase(),
      targetSoundOk: r.targetSoundOk,
      confusedWith: typeof r.confusedWith === 'string' && r.confusedWith ? r.confusedWith : null,
      score,
      tip: typeof r.tip === 'string' ? r.tip.trim() : '',
    },
  };
}

export async function gradeWordWithGemini(
  blob: Blob,
  input: WordCheckInput,
): Promise<{ ok: true; report: WordCheckReport } | { ok: false; error: string }> {
  let base64: string;
  try {
    base64 = await blobToBase64(await blobToWav16kMono(blob));
  } catch (err) {
    return { ok: false, error: `Could not encode the recording: ${err instanceof Error ? err.message : String(err)}` };
  }
  const result = await runGeminiJob({
    prompt: buildWordCheckPrompt(input),
    mode: 'explain',
    audio: { base64, mimeType: 'audio/wav', filename: 'word-check.wav' },
  });
  if (!result.ok) return { ok: false, error: result.error };
  return parseWordCheckJSON(result.text || '');
}

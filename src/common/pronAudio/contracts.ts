// Shared types for the IPA and audio source work. Several modules are built in
// parallel against this file, so change it only together with every user.
// All IPA strings have no surrounding slashes or brackets.

export type IpaSourceId = 'cmu' | 'opendict' | 'freedict';

export interface IpaCandidate {
  ipa: string;
  source: IpaSourceId;
}

export interface IpaLookupResult {
  main: IpaCandidate | null;
  others: IpaCandidate[];
}

export interface AudioCredit {
  author?: string;
  license?: string;
  // File page on Wikimedia Commons, for attribution.
  url?: string;
}

export interface OpenDictIpa {
  ipa: string;
  // Accent tags from the API, for example ['US', 'General-American'].
  tags: string[];
}

export interface OpenDictAudio {
  url: string;
  accent: string | null;
  credit: AudioCredit;
}

export interface OpenDictResult {
  ipa: OpenDictIpa[];
  audio: OpenDictAudio[];
}

#!/usr/bin/env python3
"""Builds public/ipa/pron-targets-en.json: Pronunciada scoring targets.

The dashboard ships the npm pronunciada package (the browser WASM scorer),
which has no G2P, so the phone sequences are computed here ahead of time.
A target is only valid for the scorer that reads it. The file records the npm
version as "scorerVersion", and the dashboard ignores the targets when that
differs from its pinned scorer. The PyPI package must be the same major.minor
as the npm package in package.json (patch numbers differ between the two).
Run it by hand when you bump the npm package or add words to the IPA lab.

Run:
  python3 -m venv .venv && .venv/bin/pip install pronunciada==<same major.minor>
  node scripts/export-pron-words.mjs
  .venv/bin/python scripts/build-pron-targets.py [words.json]

Each word gets a "bare" target (the word alone) and a "carrier" target (the
word inside "I say <word>"), because the Speak tab asks for either.
Targets are stored exactly as phones_for returns them.

The practice sentences (scripts/data/pron-sentences.json) go to a second file,
public/ipa/pron-targets-sentences-en.json, keyed by " ".join(text.split()).lower()
(see src/common/pronScorer/sentenceKey.ts). It is a separate file so the word
targets stay small, and the dashboard loads it only when a sentence is scored.
"""

import json
import sys
from importlib.metadata import version
from pathlib import Path

from pronunciada.core import phones_for

CARRIER = "I say {word}"

HERE = Path(__file__).resolve().parent
DEFAULT_WORDS = HERE / "data" / "pron-words.json"
TARGET = HERE.parent / "public" / "ipa" / "pron-targets-en.json"
DEFAULT_SENTENCES = HERE / "data" / "pron-sentences.json"
SENTENCE_TARGET = HERE.parent / "public" / "ipa" / "pron-targets-sentences-en.json"
PACKAGE_JSON = HERE.parent / "package.json"


def main() -> int:
    installed = version("pronunciada")
    scorer = json.loads(PACKAGE_JSON.read_text(encoding="utf-8"))["dependencies"]["pronunciada"]
    if installed.split(".")[:2] != scorer.split(".")[:2]:
        print(f"PyPI pronunciada {installed} does not match npm {scorer} (major.minor)", file=sys.stderr)
        return 1

    words_path = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_WORDS
    words = json.loads(words_path.read_text(encoding="utf-8"))

    out = {}
    failed = []
    for word in words:
        try:
            out[word] = {
                "bare": phones_for(word, "en"),
                "carrier": phones_for(CARRIER.format(word=word), "en"),
            }
        except Exception as exc:  # keep going so one bad word does not hide the rest
            failed.append((word, repr(exc)))

    payload = {"version": 1, "pronunciada": installed, "scorerVersion": scorer, "carrier": CARRIER, "words": out}
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(out)} words to {TARGET}")
    for word, err in failed:
        print(f"FAILED {word}: {err}", file=sys.stderr)

    sentence_failed = build_sentences(installed, scorer)
    return 1 if failed or sentence_failed else 0


def build_sentences(installed: str, scorer: str) -> list:
    if not DEFAULT_SENTENCES.exists():
        return []
    sentences = json.loads(DEFAULT_SENTENCES.read_text(encoding="utf-8"))
    out = {}
    failed = []
    for text in sentences:
        key = " ".join(text.split()).lower()
        try:
            out[key] = phones_for(text, "en")
        except Exception as exc:
            failed.append((text, repr(exc)))
    payload = {"version": 1, "pronunciada": installed, "scorerVersion": scorer, "sentences": out}
    SENTENCE_TARGET.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"Wrote {len(out)} sentences to {SENTENCE_TARGET}")
    for text, err in failed:
        print(f"FAILED {text}: {err}", file=sys.stderr)
    return failed


if __name__ == "__main__":
    sys.exit(main())

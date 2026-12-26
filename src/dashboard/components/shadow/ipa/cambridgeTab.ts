import type { CambridgeFetchRequest, CambridgeFetchResult } from '../../../../common/pronAudio/cambridge';

const PAGE_URL = 'https://dictionary.cambridge.org/dictionary/english/';
const LOAD_TIMEOUT_MS = 30_000;
const REPLY_TIMEOUT_MS = 30_000;
// The content script starts shortly after the page reports it is complete.
const SCRIPT_TRIES = 20;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Listens before navigating, so the previous page is never asked by mistake.
function navigate(tabId: number, url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
    };
    const listener = (id: number, change: { status?: string }) => {
      if (id !== tabId || change.status !== 'complete') return;
      done();
      resolve();
    };
    // A page whose ads never finish is still readable.
    const timer = setTimeout(() => { done(); resolve(); }, LOAD_TIMEOUT_MS);
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.update(tabId, { url }).catch((err) => { done(); reject(err); });
  });
}

export async function openCambridgeTab() {
  const tab = await chrome.tabs.create({ active: false });
  const id = tab.id!;

  async function fetchWord(word: string): Promise<CambridgeFetchResult> {
    const message: CambridgeFetchRequest = { type: 'cambridge_fetch_word', word };
    try {
      await navigate(id, PAGE_URL + encodeURIComponent(word));
    } catch {
      return 'blocked';
    }
    for (let i = 0; i < SCRIPT_TRIES; i++) {
      try {
        const reply = await Promise.race([
          chrome.tabs.sendMessage<CambridgeFetchRequest, CambridgeFetchResult>(id, message),
          wait(REPLY_TIMEOUT_MS).then((): CambridgeFetchResult => 'blocked'),
        ]);
        if (reply) return reply;
      } catch {
        // Not injected yet.
      }
      await wait(500);
    }
    return 'blocked';
  }

  return {
    fetchWord,
    close: () => chrome.tabs.remove(id).catch(() => undefined),
  };
}

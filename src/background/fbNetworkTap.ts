// The page-world tap cannot be a manifest content script: crxjs wraps every
// manifest script in a loader that calls chrome.runtime, which is undefined in
// the page world. Registering it here also lets it run at document_start
// ahead of Facebook's own scripts, so it can wrap XHR/fetch before the first
// feed request.

const TAP_ID = 'scrolllearn-fb-network-tap';
const TAP_FILE = 'fbNetworkTap.js';
const TAP_MATCHES = ['https://www.facebook.com/*', 'https://web.facebook.com/*'];

export async function ensureFbNetworkTap(): Promise<void> {
  const scripting = chrome.scripting;
  if (!scripting?.registerContentScripts) return;
  try {
    const existing = await scripting.getRegisteredContentScripts({ ids: [TAP_ID] });
    const script: chrome.scripting.RegisteredContentScript = {
      id: TAP_ID,
      js: [TAP_FILE],
      matches: TAP_MATCHES,
      runAt: 'document_start',
      world: 'MAIN',
      allFrames: false,
      persistAcrossSessions: true,
    };
    if (existing.length > 0) {
      await scripting.updateContentScripts([script]);
    } else {
      await scripting.registerContentScripts([script]);
    }
  } catch (err) {
    // Dev server builds do not emit the fixed-name file; the DOM signals
    // still work without the network signal.
    console.warn('[ScrollLearn] Facebook network tap not registered:', err);
  }
}

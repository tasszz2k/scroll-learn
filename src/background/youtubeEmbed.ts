// Chrome sends no Referer header when an extension page loads an iframe, and
// YouTube's embed player answers that with Error 153 ("Video player
// configuration error"). This session rule sets a Referer only on YouTube
// embed frames that this extension's own pages open, so the IPA lab's Watch
// tab can play the video in place. Chrome rejects 'append' for Referer, so the
// rule uses 'set'. The value must not be a YouTube URL: YouTube refuses itself
// as the embedder with "This video is unavailable" (Error 152-4).

const RULE_ID = 9001;
const EMBED_REFERER = 'https://github.com/tasszz2k/scroll-learn';

export async function ensureYouTubeEmbedReferer(): Promise<void> {
  const dnr = chrome.declarativeNetRequest;
  if (!dnr?.updateSessionRules) return;
  try {
    await dnr.updateSessionRules({
      removeRuleIds: [RULE_ID],
      addRules: [
        {
          id: RULE_ID,
          priority: 1,
          action: {
            type: chrome.declarativeNetRequest.RuleActionType.MODIFY_HEADERS,
            requestHeaders: [
              {
                header: 'referer',
                operation: chrome.declarativeNetRequest.HeaderOperation.SET,
                value: EMBED_REFERER,
              },
            ],
          },
          condition: {
            requestDomains: ['youtube-nocookie.com', 'youtube.com'],
            initiatorDomains: [chrome.runtime.id],
            resourceTypes: [chrome.declarativeNetRequest.ResourceType.SUB_FRAME],
          },
        },
      ],
    });
  } catch (err) {
    // Without the rule the Watch tab still offers "Open on YouTube".
    console.warn('[ScrollLearn] YouTube embed Referer rule not registered:', err);
  }
}

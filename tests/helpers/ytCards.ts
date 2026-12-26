// Trimmed copies of cards as YouTube rendered them in Dec 2026. Names, ids and
// links are placeholders. Nesting, ids and class names are kept because the
// selectors depend on them.

export interface YtCard {
  title: string;
  channel?: string;
  handle?: string;
  id?: string;
}

const VIDEO_ID = 'video000001';

export function lockup({ title, channel = 'Test Channel', handle, id = VIDEO_ID }: YtCard): string {
  const name = handle ? `<a class="ytAttributedStringLink" href="/${handle}">${channel}</a>` : channel;
  return (
    '<yt-lockup-view-model class="lockup"><div>' +
    `<a class="ytLockupViewModelContentImage" href="/watch?v=${id}"></a>` +
    `<yt-lockup-metadata-view-model><h3 title="${title}"><a class="ytLockupMetadataViewModelTitle" href="/watch?v=${id}">` +
    `<span role="text">${title}</span></a></h3>` +
    '<yt-content-metadata-view-model><div class="ytContentMetadataViewModelMetadataRow">' +
    `<span class="ytContentMetadataViewModelMetadataText" role="text">${name}</span></div>` +
    '<div class="ytContentMetadataViewModelMetadataRow"><span role="text">85K</span></div>' +
    '</yt-content-metadata-view-model></yt-lockup-metadata-view-model></div></yt-lockup-view-model>'
  );
}

export function gridItem(card: YtCard): string {
  return `<ytd-rich-item-renderer>${lockup(card)}</ytd-rich-item-renderer>`;
}

export function gridMedia({ title, channel = 'Test Channel', id = VIDEO_ID }: YtCard): string {
  return (
    '<ytd-rich-item-renderer><ytd-rich-grid-media>' +
    `<a id="thumbnail" href="/watch?v=${id}"></a><h3><a id="video-title-link" title="${title}">` +
    `<yt-formatted-string id="video-title">${title}</yt-formatted-string></a></h3>` +
    `<ytd-channel-name id="channel-name"><yt-formatted-string id="text">${channel}</yt-formatted-string></ytd-channel-name>` +
    '</ytd-rich-grid-media></ytd-rich-item-renderer>'
  );
}

export function searchVideo({ title, channel = 'Test Channel', handle = '@testchannel', id = VIDEO_ID }: YtCard): string {
  return (
    `<ytd-video-renderer><a id="thumbnail" href="/watch?v=${id}"></a>` +
    `<h3><a id="video-title" title="${title}" href="/watch?v=${id}"><yt-formatted-string>${title}</yt-formatted-string></a></h3>` +
    `<ytd-channel-name id="channel-name"><yt-formatted-string id="text"><a href="/${handle}">${channel}</a></yt-formatted-string></ytd-channel-name>` +
    '</ytd-video-renderer>'
  );
}

export function shortsCard({ title, id = VIDEO_ID }: YtCard): string {
  return (
    '<ytm-shorts-lockup-view-model-v2><ytm-shorts-lockup-view-model>' +
    `<a href="/shorts/${id}"></a><h3 class="shortsLockupViewModelHostMetadataTitle">` +
    `<a href="/shorts/${id}" title="${title}"><span role="text">${title}</span></a></h3>` +
    '</ytm-shorts-lockup-view-model></ytm-shorts-lockup-view-model-v2>'
  );
}

export function panelVideo({ title, channel = 'Test Channel', id = VIDEO_ID }: YtCard): string {
  return (
    `<ytd-playlist-panel-video-renderer><a id="wc-endpoint" href="/watch?v=${id}&list=PL1">` +
    `<span id="video-title" title="${title}">${title}</span><span id="byline">${channel}</span></a>` +
    '</ytd-playlist-panel-video-renderer>'
  );
}

export function endScreenVideo({ title, channel = 'Test Channel', id = VIDEO_ID }: YtCard): string {
  return (
    `<a class="ytp-modern-videowall-still ytp-suggestion-set" href="https://www.youtube.com/watch?v=${id}">` +
    `<span class="ytp-modern-videowall-still-info-title">${title}</span>` +
    `<span class="ytp-modern-videowall-still-info-author">${channel}</span></a>`
  );
}

export function endCard({ title, id = VIDEO_ID }: YtCard): string {
  return (
    '<div class="ytp-ce-element ytp-ce-video"><a class="ytp-ce-covering-overlay" ' +
    `href="https://www.youtube.com/watch?v=${id}"><div class="ytp-ce-video-title">${title}</div></a></div>`
  );
}

export function channelCard({ channel = 'Test Channel', handle = '@testchannel' }: Partial<YtCard>): string {
  return (
    `<ytd-channel-renderer><a id="main-link" href="/${handle}"><ytd-channel-name id="channel-title">` +
    `<yt-formatted-string id="text">${channel}</yt-formatted-string></ytd-channel-name></a></ytd-channel-renderer>`
  );
}

export function adItem(title: string): string {
  return (
    '<ytd-rich-item-renderer><ytd-ad-slot-renderer><ytd-in-feed-ad-layout-renderer>' +
    `<yt-lockup-view-model><span>${title}</span></yt-lockup-view-model>` +
    '</ytd-in-feed-ad-layout-renderer></ytd-ad-slot-renderer></ytd-rich-item-renderer>'
  );
}

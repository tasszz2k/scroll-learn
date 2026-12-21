// Dev only: reloads the extension after `npm run build:watch` finishes a
// build. The Vite plugin `scrolllearn-dev-reload` writes dist/dev-reload.json
// with a new stamp on every build, and this module polls it. It is dead code
// in a normal build, so the production bundle drops it.

const ALARM = 'sl-dev-reload';
const STAMP_FILE = 'dev-reload.json';
const STAMP_KEY = 'sl_dev_stamp';
const TABS_KEY = 'sl_dev_reload_tabs';

const enabled = import.meta.env.MODE === 'development' && import.meta.env.PROD;

async function reopenExtensionTabs(): Promise<void> {
  const saved = (await chrome.storage.local.get(TABS_KEY))[TABS_KEY] as number[] | undefined;
  if (!saved?.length) return;
  await chrome.storage.local.remove(TABS_KEY);
  for (const id of saved) chrome.tabs.reload(id).catch(() => undefined);
}

async function check(): Promise<void> {
  let stamp: number;
  try {
    const res = await fetch(chrome.runtime.getURL(STAMP_FILE), { cache: 'no-store' });
    stamp = ((await res.json()) as { stamp: number }).stamp;
  } catch {
    return;
  }
  const known = (await chrome.storage.local.get(STAMP_KEY))[STAMP_KEY] as number | undefined;
  await chrome.storage.local.set({ [STAMP_KEY]: stamp });
  if (known === undefined || known === stamp) return;

  // Extension pages (dashboard, popup tab) die on reload, so reopen them after.
  const tabs = await chrome.tabs.query({ url: `chrome-extension://${chrome.runtime.id}/*` });
  await chrome.storage.local.set({ [TABS_KEY]: tabs.map((t) => t.id).filter((id): id is number => id != null) });
  chrome.runtime.reload();
}

export function initDevReload(): void {
  if (!enabled) return;
  void reopenExtensionTabs();
  // Unpacked extensions may use alarms shorter than 30s.
  chrome.alarms.create(ALARM, { periodInMinutes: 0.05 });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) void check();
  });
  void check();
}

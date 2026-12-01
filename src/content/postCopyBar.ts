/**
 * Debug "Copy post" bar for Facebook feed posts the blocker left visible.
 *
 * The bar is a plain element prepended to the post. It carries
 * data-sl-own-ui so the blocker's observer skips its own insertions, and the
 * host gets data-sl-copy-host so each post gets one bar only.
 */

export const COPY_BAR_ATTR = 'data-sl-copy-bar';
export const COPY_HOST_ATTR = 'data-sl-copy-host';

const BAR_STYLE = [
  'display:flex', 'align-items:center', 'gap:8px', 'padding:4px 8px',
  'margin:0 0 4px', 'font:12px/1.4 ui-monospace,Menlo,monospace',
  'background:#fff7e6', 'color:#5c3b00', 'border:1px dashed #d48806', 'border-radius:6px',
].join(';');

const BUTTON_STYLE = [
  'font:inherit', 'padding:2px 8px', 'cursor:pointer', 'border-radius:4px',
  'border:1px solid #d48806', 'background:#ffe7ba', 'color:inherit',
].join(';');

// navigator.clipboard can be blocked by the page's permissions policy, so
// fall back to the legacy copy command, which only needs the click gesture.
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute(COPY_BAR_ATTR, '');
    area.setAttribute('data-sl-own-ui', '');
    area.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
    document.documentElement.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

export function ensureCopyBar(host: Element, label: string, buildSample: () => string): void {
  if (host.hasAttribute(COPY_HOST_ATTR)) return;
  host.setAttribute(COPY_HOST_ATTR, '');

  const bar = document.createElement('div');
  bar.setAttribute(COPY_BAR_ATTR, '');
  bar.setAttribute('data-sl-own-ui', '');
  bar.style.cssText = BAR_STYLE;

  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Copy post';
  button.style.cssText = BUTTON_STYLE;

  const info = document.createElement('div');
  info.textContent = `ScrollLearn: ${label}`;

  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    void copyText(buildSample()).then((ok) => {
      button.textContent = ok ? 'Copied' : 'Copy failed';
      setTimeout(() => { button.textContent = 'Copy post'; }, 1500);
    });
  });

  bar.append(button, info);
  host.prepend(bar);
}

export function removeCopyBars(): void {
  for (const bar of document.querySelectorAll(`[${COPY_BAR_ATTR}]`)) bar.remove();
  for (const host of document.querySelectorAll(`[${COPY_HOST_ATTR}]`)) host.removeAttribute(COPY_HOST_ATTR);
}

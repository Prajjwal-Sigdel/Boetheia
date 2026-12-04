import { inspectPage } from './page-inspector.js';
import type { PageSnapshot } from './types.js';

const statusEl = document.getElementById('status') as HTMLElement;
const resultEl = document.getElementById('result') as HTMLElement;
const inspectBtn = document.getElementById('inspect') as HTMLButtonElement;
const copyBtn = document.getElementById('copy') as HTMLButtonElement;

let lastSnapshot: PageSnapshot | null = null;

/**
 * Run the inspector inside the active tab.
 *
 * Only the `activeTab` + `scripting` permissions are needed: the user clicking
 * the toolbar icon grants temporary access to this one tab, so the extension
 * has no standing access to every website.
 */
async function inspectActiveTab(): Promise<PageSnapshot> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('No active tab found.');

  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: inspectPage,
  });
  if (!injection?.result) throw new Error('The page returned no data.');
  return injection.result as PageSnapshot;
}

// ---- rendering --------------------------------------------------------------
// Page content is untrusted, so everything is rendered with textContent (never innerHTML).

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function section(
  title: string,
  count: number,
  truncated: boolean,
  rows: HTMLElement[],
): HTMLElement {
  const details = h('details');
  details.open = count > 0 && count <= 15;
  details.append(
    h('summary', undefined, `${title} (${count}${truncated ? '+' : ''})`),
  );
  if (rows.length === 0) {
    details.append(h('p', 'empty', 'None found'));
  } else {
    const list = h('ul');
    for (const row of rows) list.append(row);
    details.append(list);
  }
  return details;
}

function row(
  primary: string,
  meta: string[],
  secondary?: string,
): HTMLElement {
  const li = h('li');
  li.append(
    h(
      'span',
      primary ? 'name' : 'name unnamed',
      primary || '(no accessible name)',
    ),
  );
  const metaText = meta.filter(Boolean).join(' · ');
  if (metaText) li.append(h('span', 'meta', metaText));
  if (secondary) li.append(h('span', 'secondary', secondary));
  return li;
}

function isTruncated(
  coverage: PageSnapshot['coverage'],
  key: keyof NonNullable<PageSnapshot['coverage']>,
): boolean {
  return !!coverage?.[key]?.truncated;
}

function render(s: PageSnapshot): void {
  resultEl.replaceChildren();
  const t = s.coverage;

  const page = h('div', 'page');
  page.append(
    h('strong', undefined, s.page.title || '(untitled page)'),
    h('div', 'secondary', s.page.url),
  );
  resultEl.append(page);

  resultEl.append(
    section(
      'Headings',
      s.headings.length,
      isTruncated(t, 'headings'),
      s.headings.map((x) =>
        row(x.name, [`h${x.level}`, x.nameSource]),
      ),
    ),
    section(
      'Landmarks',
      s.landmarks.length,
      isTruncated(t, 'landmarks'),
      s.landmarks.map((x) =>
        row(x.name, [x.role, x.nameSource]),
      ),
    ),
    section(
      'Links',
      s.links.length,
      isTruncated(t, 'links'),
      s.links.map((x) =>
        row(
          x.name,
          [
            'link',
            x.landmarkId ?? '',
            x.external ? 'external' : '',
            x.inViewport ? 'in view' : '',
          ],
          x.href ?? undefined,
        ),
      ),
    ),
    section(
      'Buttons',
      s.buttons.length,
      isTruncated(t, 'buttons'),
      s.buttons.map((x) =>
        row(x.name, [
          'button',
          x.tag,
          x.type ?? '',
          x.disabled ? 'disabled' : '',
          x.expanded === null ? '' : `expanded=${x.expanded}`,
          x.landmarkId ?? '',
        ]),
      ),
    ),
    section(
      'Form controls (values never read)',
      s.formControls.length,
      isTruncated(t, 'formControls'),
      s.formControls.map((x) =>
        row(x.name, [
          x.role,
          x.tag,
          x.inputType ?? '',
          x.required ? 'required' : '',
          x.disabled ? 'disabled' : '',
          `name from ${x.nameSource}`,
        ]),
      ),
    ),
    section(
      'Forms',
      s.forms.length,
      isTruncated(t, 'forms'),
      s.forms.map((x) =>
        row(
          x.name ?? '(unnamed form)',
          [
            x.method.toUpperCase(),
            `${x.controlIds.length} controls`,
            `${x.submitButtonIds.length} submit`,
          ],
          x.action ?? undefined,
        ),
      ),
    ),
  );

  const raw = h('details');
  raw.append(
    h('summary', undefined, 'Raw JSON'),
    h('pre', undefined, JSON.stringify(s, null, 2)),
  );
  resultEl.append(raw);
}

// ---- wiring -----------------------------------------------------------------

async function run(): Promise<void> {
  statusEl.textContent = 'Inspecting…';
  statusEl.classList.remove('error', 'success');
  inspectBtn.disabled = true;
  copyBtn.disabled = true;

  try {
    lastSnapshot = await inspectActiveTab();
    render(lastSnapshot);
    copyBtn.disabled = false;
    const n = lastSnapshot;
    statusEl.textContent =
      `${n.headings.length} headings · ${n.links.length} links · ` +
      `${n.buttons.length} buttons · ${n.formControls.length} form controls · ` +
      `${n.forms.length} forms`;
    statusEl.classList.add('success');
  } catch (err) {
    lastSnapshot = null;
    copyBtn.disabled = true;
    resultEl.replaceChildren();
    // Browser-internal pages (chrome://, the Web Store, PDF viewer, ...) cannot be inspected.
    statusEl.textContent = `Can't inspect this tab: ${
      err instanceof Error ? err.message : String(err)
    }`;
    statusEl.classList.add('error');
  } finally {
    inspectBtn.disabled = false;
  }
}

inspectBtn.addEventListener('click', () => {
  void run();
});

copyBtn.addEventListener('click', async () => {
  if (!lastSnapshot) return;
  try {
    await navigator.clipboard.writeText(
      JSON.stringify(lastSnapshot, null, 2),
    );
    statusEl.textContent = 'Snapshot JSON copied to clipboard.';
    statusEl.classList.remove('error');
    statusEl.classList.add('success');
  } catch {
    statusEl.textContent = 'Failed to copy to clipboard.';
    statusEl.classList.add('error');
  }
});

void run(); // inspect immediately when the popup opens

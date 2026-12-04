/**
 * Popup UI. Orchestrates: inject -> capture -> build layers -> store -> render.
 * All page-derived text is rendered with textContent (never innerHTML).
 */
import { buildLLMContext } from '../ai/context-builder.js';
import { ensureContentScript, request } from '../messaging/client.js';
import { buildDocument, withObservations } from '../pipeline.js';
import type { BoetheiaDocument } from '../schema/document.js';
import type { ElementRef, RawElement } from '../schema/raw.js';
import type { Section } from '../schema/structure.js';
import { loadDocument, loadSettings, saveDocument } from '../storage/snapshot-store.js';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const statusEl = $('status');
const resultEl = $('result');
const captureBtn = $<HTMLButtonElement>('capture');
const recordBtn = $<HTMLButtonElement>('record');
const copyContextBtn = $<HTMLButtonElement>('copy-context');
const copyJsonBtn = $<HTMLButtonElement>('copy-json');

let tabId: number | null = null;
let doc: BoetheiaDocument | null = null;
let recording = false;

// ---------------------------------------------------------------- tiny DOM kit

function h<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function row(primary: string, meta: string[], secondary?: string): HTMLLIElement {
  const li = h('li');
  li.append(h('span', primary ? 'name' : 'name unnamed', primary || '(no accessible name)'));
  const metaText = meta.filter(Boolean).join(' · ');
  if (metaText) li.append(h('span', 'meta', metaText));
  if (secondary) li.append(h('span', 'secondary', secondary));
  return li;
}

const refOf = (raw: RawElement, documentId: string): ElementRef => ({
  documentId,
  id: raw.id,
  selector: raw.locator.selector,
  fingerprint: raw.locator.fingerprint,
  role: raw.role,
  name: raw.name.text,
});

// -------------------------------------------------------------------- render

function elementRow(element: RawElement, current: BoetheiaDocument): HTMLLIElement {
  const flags: string[] = [element.role];
  if (element.geometry.visibility === 'clipped') flags.push('hidden until revealed');
  else if (element.geometry.inViewport) flags.push('in view');
  if (element.states.disabled) flags.push('disabled');
  if (element.states.expanded !== null) flags.push(element.states.expanded ? 'expanded' : 'collapsed');

  let secondary: string | undefined;
  if (element.kind === 'link') secondary = element.href ?? `(${element.destination})`;
  if (element.kind === 'form') secondary = `${element.method.toUpperCase()} ${element.action ?? ''}`;
  if (element.kind === 'container' && element.table) {
    secondary = `${element.table.rowCount} rows · columns: ${element.table.columnHeaders.join(' | ')}`;
  }
  if (element.kind === 'form-control' && element.nameMayReflectValue) flags.push('name withheld');

  const li = row(element.kind === 'form-control' && element.nameMayReflectValue ? '' : element.name.text, [element.id, ...flags], secondary);
  li.classList.add('pick');
  li.title = 'Click to highlight on the page';
  li.addEventListener('click', () => {
    if (tabId === null) return;
    void request(tabId, 'HIGHLIGHT', { ref: refOf(element, current.raw.session.documentId) }).then((result) => {
      statusEl.textContent = result.found
        ? `Highlighted ${element.id} (found by ${result.method})`
        : result.ambiguous
          ? 'Several elements match; could not pick one.'
          : 'Could not find that element any more.';
    });
  });
  return li;
}

function renderSection(section: Section, current: BoetheiaDocument): HTMLElement {
  const byId = new Map(current.raw.elements.map((e) => [e.id, e]));
  const details = h('details');
  const printable = section.elementIds
    .map((id) => byId.get(id))
    .filter((e): e is RawElement => !!e && e.kind !== 'heading' && e.kind !== 'landmark' && e.kind !== 'dialog');
  const label =
    section.kind === 'heading' ? `h${section.level} ${section.title}` : section.kind === 'page' ? section.title : `${section.kind}: ${section.title}`;
  details.open = section.kind === 'page' || (printable.length > 0 && printable.length <= 8);
  details.append(h('summary', undefined, `${label} (${printable.length})`));

  const items: Array<{ order: number; node: HTMLElement }> = [];
  for (const element of printable) items.push({ order: element.order, node: elementRow(element, current) });
  for (const childId of section.childIds) {
    const child = current.structure.sections.find((s) => s.id === childId);
    if (child) items.push({ order: child.firstOrder, node: renderSection(child, current) });
  }
  items.sort((a, b) => a.order - b.order);

  const list = h('ul');
  for (const item of items) {
    if (item.node.tagName === 'LI') list.append(item.node);
    else {
      const li = h('li');
      li.append(item.node);
      list.append(li);
    }
  }
  if (items.length === 0) details.append(h('p', 'empty', 'Nothing captured directly in this section'));
  else details.append(list);
  return details;
}

function render(current: BoetheiaDocument): void {
  resultEl.replaceChildren();
  const { raw, structure, behavior } = current;

  const page = h('div');
  page.append(
    h('strong', undefined, raw.page.title || '(untitled page)'),
    h('span', 'secondary', raw.page.url),
    h(
      'span',
      'secondary',
      `Declared language ${raw.page.lang ?? 'none'}${raw.page.dominantScript ? ` · text is mostly ${raw.page.dominantScript}` : ''} · ` +
        `viewport ${raw.viewport.width}×${raw.viewport.height}, scrolled ${raw.viewport.scrollY}/${raw.viewport.documentHeight}px · ${raw.page.readyState}`,
    ),
  );
  resultEl.append(page);

  const limited = Object.entries(raw.coverage.byKind).filter(([, info]) => info.truncated);
  if (limited.length > 0 || raw.diagnostics.length > 0) {
    const warnings = h('details');
    warnings.append(h('summary', 'warn', `Coverage notes (${limited.length + raw.diagnostics.length})`));
    const list = h('ul');
    for (const [kind, info] of limited) list.append(row(`${kind}: ${info.extracted}/${info.discovered}`, [info.reason]));
    for (const d of raw.diagnostics) list.append(row(d.message, [d.code, String(d.count)]));
    list.append(row('Never captured', [raw.coverage.limitations.join(', ')]));
    warnings.append(list);
    resultEl.append(warnings);
  }

  const root = structure.sections[0];
  if (root) resultEl.append(renderSection(root, current));

  const nav = structure.navigation;
  const navDetails = h('details');
  navDetails.append(h('summary', undefined, `Navigation (${nav.targets.length} destinations)`));
  const navList = h('ul');
  navList.append(
    row(`${nav.navigationRegions.length} navigation landmark(s), ${nav.linkLists.length} link list(s)`, [
      nav.breadcrumb ? 'breadcrumb declared' : 'no declared breadcrumb',
    ]),
  );
  for (const target of nav.targets.slice(0, 40)) {
    navList.append(row(target.labels[0] ?? '', [target.destination, `${target.linkIds.length}×`], target.href));
  }
  navDetails.append(navList);
  resultEl.append(navDetails);

  const behaviorDetails = h('details');
  behaviorDetails.append(
    h('summary', undefined, `Behavior (${behavior.declared.length} declared, ${behavior.observed.length} observed)`),
  );
  const behaviorList = h('ul');
  for (const entry of behavior.observed) {
    behaviorList.append(
      row(`${entry.trigger.eventType} ${entry.trigger.ref?.name ?? entry.trigger.ref?.role ?? ''}`, [entry.observationId], entry.outcomes.map((o) => o.type).join(', ')),
    );
  }
  if (behavior.observed.length === 0) behaviorList.append(row('Nothing recorded yet', ['press "Start recording" and use the page']));
  behaviorDetails.append(behaviorList);
  resultEl.append(behaviorDetails);

  const rawDetails = h('details');
  rawDetails.append(h('summary', undefined, 'Raw layer JSON'), h('pre', undefined, JSON.stringify(raw, null, 2)));
  resultEl.append(rawDetails);

  copyContextBtn.disabled = false;
  copyJsonBtn.disabled = false;
  statusEl.textContent =
    `${raw.elements.length} elements · ${structure.sections.length} sections · ` +
    `captured ${new Date(raw.capturedAt).toLocaleTimeString()}`;
}

// ------------------------------------------------------------------- actions

async function activeTabId(): Promise<number> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new Error('No active tab found.');
  return tab.id;
}

async function capture(): Promise<void> {
  statusEl.textContent = 'Capturing…';
  captureBtn.disabled = true;
  try {
    tabId = await activeTabId();
    const ping = await ensureContentScript(tabId);
    setRecording(ping.recording);
    const settings = await loadSettings();
    const raw = await request(tabId, 'CAPTURE', { options: settings.capture });
    const observed = await request(tabId, 'RECORDING_READ');
    doc = buildDocument(raw, observed);
    await saveDocument(tabId, doc);
    render(doc);
  } catch (error) {
    // Browser-internal pages (chrome://, the Web Store, the PDF viewer) cannot be inspected.
    resultEl.replaceChildren();
    copyContextBtn.disabled = true;
    copyJsonBtn.disabled = true;
    statusEl.textContent = `Can't inspect this tab: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    captureBtn.disabled = false;
  }
}

function setRecording(value: boolean): void {
  recording = value;
  recordBtn.textContent = recording ? 'Stop recording' : 'Start recording';
  recordBtn.classList.toggle('on', recording);
}

async function toggleRecording(): Promise<void> {
  if (tabId === null) return;
  try {
    if (recording) {
      await request(tabId, 'RECORDING_STOP');
      setRecording(false);
      const observed = await request(tabId, 'RECORDING_READ');
      if (doc) {
        doc = withObservations(doc, observed);
        await saveDocument(tabId, doc);
        render(doc);
      }
    } else {
      await request(tabId, 'RECORDING_START');
      setRecording(true);
      statusEl.textContent = 'Recording: use the page, then reopen this popup and press Stop.';
    }
  } catch (error) {
    statusEl.textContent = error instanceof Error ? error.message : String(error);
  }
}

async function copy(text: string, message: string): Promise<void> {
  await navigator.clipboard.writeText(text);
  statusEl.textContent = message;
}

captureBtn.addEventListener('click', () => void capture());
recordBtn.addEventListener('click', () => void toggleRecording());
copyJsonBtn.addEventListener('click', () => {
  if (doc) void copy(JSON.stringify(doc, null, 2), 'Layered JSON copied.');
});
copyContextBtn.addEventListener('click', () => {
  if (!doc) return;
  void loadSettings().then((settings) => {
    const context = buildLLMContext(doc as BoetheiaDocument, {
      redaction: settings.redaction,
      maxElements: settings.maxContextElements,
    });
    return copy(context.text, `AI context copied (~${context.stats.estimatedTokens} tokens, ${context.stats.elementsOmitted} elements omitted).`);
  });
});

// Show the last capture for this tab immediately, then refresh it.
void (async () => {
  try {
    tabId = await activeTabId();
    const cached = await loadDocument(tabId);
    if (cached) {
      doc = cached;
      render(cached);
      statusEl.textContent = 'Showing last capture, refreshing…';
    }
  } catch {
    /* fall through to a fresh capture */
  }
  await capture();
})();

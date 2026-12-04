/**
 * CAPTURE — the raw-extraction pipeline. Orchestrates the single-purpose
 * modules and emits a RawSnapshot. It records what IS in the DOM; it never
 * decides what anything means.
 *
 *   dom-walker   candidates, in composed document order
 *   visibility   rendered? clipped? in the viewport?
 *   roles        which role / which kind of element
 *   accessibility names, descriptions, content hints
 *   states       ARIA / native states (never user input)
 *   identity     stable ids, locators, fingerprints
 *   forms        form ownership + site-authored validation rules
 *   containers   lists / tables / live regions (counts and headers only)
 *   urls         sanitising and classifying every URL
 */
import { DEFAULT_CAPTURE_OPTIONS, type CaptureOptions } from '../schema/options.js';
import {
  ELEMENT_KINDS,
  EXTRACTOR_VERSION,
  KNOWN_LIMITATIONS,
  SCHEMA_VERSION,
  type Diagnostic,
  type ElementKind,
  type KindCoverage,
  type RawButton,
  type RawElement,
  type RawElementBase,
  type RawFormControl,
  type RawPageInfo,
  type RawSnapshot,
  type ScriptName,
} from '../schema/raw.js';
import { accessibleDescription, accessibleName, clean, clipText, contentHints } from './accessibility.js';
import { containerDetails, type ContainerDetails } from './containers.js';
import { collectCandidates, composedParent } from './dom-walker.js';
import {
  EMPTY_VALIDATION,
  formAttributes,
  formOwnerOf,
  groupNameOf,
  optionCountOf,
  validationRulesOf,
} from './forms.js';
import { beginSnapshot, fingerprintOf, hrefAttribute, idFor, locatorFor } from './identity.js';
import { getRoleInfo, isNativeControl, kindOf } from './roles.js';
import { deepActiveElement, readStates } from './states.js';
import { createUrlPolicy } from './urls.js';
import { boxOf, measureVisibility, readViewport, renderedRect, type RenderedEntry } from './visibility.js';

const zeroCounts = (): Record<ElementKind, number> => ({
  landmark: 0,
  heading: 0,
  link: 0,
  button: 0,
  'form-control': 0,
  form: 0,
  widget: 0,
  dialog: 0,
  container: 0,
  frame: 0,
});

function scriptOf(code: number): ScriptName | null {
  if (code >= 0x900 && code <= 0x97f) return 'devanagari';
  if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a) || (code >= 0xc0 && code <= 0x24f)) return 'latin';
  if ((code >= 0x600 && code <= 0x6ff) || (code >= 0x750 && code <= 0x77f)) return 'arabic';
  if (code >= 0x400 && code <= 0x4ff) return 'cyrillic';
  if ((code >= 0x3040 && code <= 0x30ff) || (code >= 0x3400 && code <= 0x9fff) || (code >= 0xac00 && code <= 0xd7af)) {
    return 'cjk';
  }
  return null;
}

function dominantScript(samples: string[]): ScriptName | null {
  const text = samples.join(' ').slice(0, 6000);
  const counts = new Map<ScriptName, number>();
  for (let i = 0; i < text.length; i++) {
    const script = scriptOf(text.charCodeAt(i));
    if (script) counts.set(script, (counts.get(script) ?? 0) + 1);
  }
  let best: ScriptName | null = null;
  let bestCount = 0;
  for (const [script, count] of counts) {
    if (count > bestCount) {
      best = script;
      bestCount = count;
    }
  }
  return best;
}

function isModal(el: Element): boolean {
  if (el.getAttribute('aria-modal') === 'true') return true;
  try {
    return el.tagName === 'DIALOG' && el.matches(':modal');
  } catch {
    return false;
  }
}

export async function captureSnapshot(partial: Partial<CaptureOptions> = {}): Promise<RawSnapshot> {
  const started = performance.now();
  const opts: CaptureOptions = {
    ...DEFAULT_CAPTURE_OPTIONS,
    ...partial,
    limits: { ...DEFAULT_CAPTURE_OPTIONS.limits, ...(partial.limits ?? {}) },
  };

  const session = beginSnapshot();
  const urls = createUrlPolicy(opts.keepQueryParams);

  // 1. candidates, then 2. what is actually rendered, then 3. what can be seen
  const walk = collectCandidates();
  const viewport = readViewport();
  const rendered: RenderedEntry[] = [];
  let notRendered = 0;
  for (const el of walk.candidates) {
    const rect = renderedRect(el);
    if (rect) rendered.push({ el, rect });
    else notRendered++;
  }
  const measured = await measureVisibility(rendered, opts.observerTimeoutMs);

  // 4. classify and build, in document order
  const elements: RawElement[] = [];
  const emitted = new Map<Element, RawElement>();
  const pendingOwners: Array<{ raw: RawButton | RawFormControl; owner: Element | null }> = [];
  const nameSamples: string[] = [];

  const discovered = zeroCounts();
  const kept = zeroCounts();
  const extra = zeroCounts();
  let truncatedNames = 0;
  let errors = 0;
  let firstError: string | null = null;
  let timedOut = false;

  const take = (kind: ElementKind, inView: boolean): boolean => {
    discovered[kind]++;
    if (kept[kind] < opts.limits[kind]) {
      kept[kind]++;
      return true;
    }
    // Never lose what the user can see right now just because the page is long.
    if (inView && extra[kind] < opts.viewportExtra) {
      extra[kind]++;
      kept[kind]++;
      return true;
    }
    return false;
  };

  const nearestCaptured = (el: Element): RawElement | null => {
    let node = composedParent(el);
    while (node) {
      const hit = emitted.get(node);
      if (hit) return hit;
      node = composedParent(node);
    }
    return null;
  };

  const processElement = (el: Element, rect: DOMRect): void => {
    const info = getRoleInfo(el);
    if (!info) return;
    const kind = kindOf(el, info.role);
    if (!kind) return;

    const tag = el.tagName.toLowerCase();
    const inView = measured.inView.has(el);
    const unclipped = measured.unclipped.has(el);

    const nameResult = accessibleName(el, { kind, role: info.role }, opts.maxNameLength);
    if (kind === 'heading' && !nameResult.text) return;
    if (kind === 'landmark' && (info.role === 'region' || info.role === 'form') && !nameResult.text) return;

    let container: ContainerDetails | null = null;
    if (kind === 'container') {
      container = containerDetails(el, info.role);
      if (!container) return;
    }

    if (!take(kind, inView)) return;

    const parent = nearestCaptured(el);
    const href = kind === 'link' ? hrefAttribute(el) : null;
    const states = readStates(el, info.role, kind, opts.includeControlState);

    const base: RawElementBase = {
      id: idFor(el),
      order: elements.length,
      parentId: parent?.id ?? null,
      depth: parent ? parent.depth + 1 : 0,
      tag,
      role: info.role,
      roleSource: info.source,
      locator: locatorFor(el, fingerprintOf(info.role, nameResult.text, href)),
      geometry: {
        box: boxOf(rect, viewport.scrollX, viewport.scrollY),
        visibility: unclipped ? 'visible' : 'clipped',
        inViewport: inView && unclipped,
      },
      states,
      relations: {
        controlsDomIds: (el.getAttribute('aria-controls') ?? '').split(/\s+/).filter(Boolean),
        controls: [],
      },
      name: { text: nameResult.text, source: nameResult.source, truncated: nameResult.truncated },
      description: accessibleDescription(el, {
        maxLength: opts.maxDescriptionLength,
        nameCameFromTitle: nameResult.source === 'title',
        // Error text next to an invalid field often quotes what the user typed.
        withhold: kind === 'form-control' && states.invalid,
      }),
    };

    if (nameResult.truncated) truncatedNames++;
    if (nameResult.text && (kind === 'heading' || kind === 'link' || kind === 'button')) {
      nameSamples.push(nameResult.text);
    }

    let raw: RawElement;
    switch (kind) {
      case 'heading': {
        const level = Number(el.getAttribute('aria-level')) || Number(/^h([1-6])$/.exec(tag)?.[1]) || 2;
        raw = { ...base, kind, level };
        break;
      }
      case 'landmark':
        raw = { ...base, kind };
        break;
      case 'link': {
        const url = urls.describe(href);
        raw = {
          ...base,
          kind,
          href: url.href,
          destination: url.destination,
          fileType: url.fileType,
          target: el.getAttribute('target'),
          rel: el.getAttribute('rel'),
          download: el.hasAttribute('download'),
          contains: contentHints(el),
        };
        break;
      }
      case 'button': {
        const owner = formOwnerOf(el);
        let type: string | null = null;
        if (tag === 'button' || tag === 'input') {
          const declared = (el as HTMLButtonElement | HTMLInputElement).type;
          type = declared === 'image' ? 'submit' : declared;
          if (type === 'submit' && !owner) type = 'button'; // submits nothing
        }
        const button: RawButton = { ...base, kind, type, formId: null, contains: contentHints(el) };
        pendingOwners.push({ raw: button, owner });
        raw = button;
        break;
      }
      case 'form-control': {
        const native = isNativeControl(el);
        const control: RawFormControl = {
          ...base,
          kind,
          native,
          inputType: tag === 'input' ? (el as HTMLInputElement).type : null,
          formId: null,
          placeholder: clipText(clean(el.getAttribute('placeholder')), opts.maxNameLength).text || null,
          autocomplete: clean(el.getAttribute('autocomplete')) || null,
          validation: native ? validationRulesOf(el) : EMPTY_VALIDATION,
          groupName: groupNameOf(el, info.role, opts.maxNameLength),
          optionCount: optionCountOf(el),
          nameMayReflectValue: nameResult.mayReflectValue,
        };
        pendingOwners.push({ raw: control, owner: formOwnerOf(el) });
        raw = control;
        break;
      }
      case 'form':
        raw = { ...base, kind, ...formAttributes(el, urls), fieldIds: [], submitIds: [] };
        break;
      case 'widget':
        raw = { ...base, kind };
        break;
      case 'dialog':
        raw = { ...base, kind, modal: isModal(el) };
        break;
      case 'container': {
        const details = container as ContainerDetails;
        raw = { ...base, kind, itemCount: details.itemCount, table: details.table, live: details.live };
        break;
      }
      case 'frame': {
        let accessible = false;
        try {
          accessible = (el as HTMLIFrameElement).contentDocument !== null;
        } catch {
          accessible = false;
        }
        raw = {
          ...base,
          kind,
          src: urls.describe(el.getAttribute('src')).href,
          title: clipText(clean(el.getAttribute('title')), opts.maxNameLength).text || null,
          accessible,
        };
        break;
      }
    }

    elements.push(raw);
    emitted.set(el, raw);
  };

  for (let i = 0; i < rendered.length; i++) {
    if (i % 25 === 0 && performance.now() - started > opts.timeBudgetMs) {
      timedOut = true;
      break;
    }
    const entry = rendered[i] as RenderedEntry;
    try {
      processElement(entry.el, entry.rect);
    } catch (error) {
      errors++;
      if (!firstError) firstError = (error instanceof Error ? error.message : String(error)).slice(0, 160);
    }
  }

  // 5. relationships that need the full list
  for (const { raw, owner } of pendingOwners) {
    const form = owner ? emitted.get(owner) : undefined;
    if (!form || form.kind !== 'form') continue;
    raw.formId = form.id;
    if (raw.kind === 'form-control') form.fieldIds.push(raw.id);
    else if (raw.type === 'submit') form.submitIds.push(raw.id);
  }

  const byDomId = new Map<string, string>();
  for (const element of elements) {
    if (element.locator.domId && !byDomId.has(element.locator.domId)) byDomId.set(element.locator.domId, element.id);
  }
  for (const element of elements) {
    for (const domId of element.relations.controlsDomIds) {
      const target = byDomId.get(domId);
      if (target) element.relations.controls.push(target);
    }
  }

  // 6. page-level facts
  const pageUrl = new URL(location.href);
  const relLinks: RawPageInfo['relLinks'] = [];
  for (const link of Array.from(document.querySelectorAll('link[rel][href]')).slice(0, 40)) {
    const rels = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
    for (const rel of ['canonical', 'next', 'prev'] as const) {
      if (!rels.includes(rel) || relLinks.length >= 6) continue;
      const href = urls.describe(link.getAttribute('href')).href;
      if (href) relLinks.push({ rel, href });
    }
  }

  const focused = deepActiveElement();
  const page: RawPageInfo = {
    title: clipText(clean(document.title), opts.maxNameLength).text,
    url: urls.sanitize(pageUrl),
    origin: pageUrl.origin,
    pathname: pageUrl.pathname,
    lang: document.documentElement.lang || null,
    dir: document.documentElement.dir || null,
    description: clipText(clean(document.querySelector('meta[name="description"]')?.getAttribute('content')), opts.maxDescriptionLength).text || null,
    readyState: document.readyState,
    visibilityState: document.visibilityState === 'hidden' ? 'hidden' : 'visible',
    dominantScript: dominantScript(nameSamples),
    canonicalUrl: relLinks.find((link) => link.rel === 'canonical')?.href ?? null,
    relLinks,
    focusedElementId: focused ? (emitted.get(focused)?.id ?? null) : null,
  };

  const byKind = {} as Record<ElementKind, KindCoverage>;
  for (const kind of ELEMENT_KINDS) {
    const total = discovered[kind];
    const got = kept[kind];
    const reason: KindCoverage['reason'] =
      total > got ? 'item-limit' : timedOut ? 'time-limit' : errors > 0 ? 'error' : 'none';
    byKind[kind] = {
      discovered: total,
      extracted: got,
      limit: opts.limits[kind],
      truncated: reason !== 'none',
      reason,
    };
  }

  const diagnostics: Diagnostic[] = [];
  const note = (code: Diagnostic['code'], count: number, message: string): void => {
    if (count > 0) diagnostics.push({ code, count, message });
  };
  note('names-truncated', truncatedNames, `Names cut at ${opts.maxNameLength} characters.`);
  note('url-params-redacted', urls.redactedCount(), 'Secret-looking URL parameter values were replaced with REDACTED.');
  note('time-limit', timedOut ? 1 : 0, `Capture stopped at the ${opts.timeBudgetMs}ms budget; later elements are missing.`);
  note('element-errors', errors, firstError ?? 'Some elements could not be read.');
  note('visibility-fallback', measured.reliable ? 0 : 1, 'IntersectionObserver unavailable or timed out; clipping by ancestors was not detected.');
  note('frames-not-inspected', walk.frames, 'iframe contents are not inspected.');

  return {
    schemaVersion: SCHEMA_VERSION,
    layer: 'raw',
    session,
    capturedAt: new Date().toISOString(),
    extractor: { name: 'boetheia-inspector', version: EXTRACTOR_VERSION },
    page,
    viewport,
    elements,
    coverage: {
      byKind,
      domNodesVisited: walk.domNodesVisited,
      excluded: { hiddenSubtrees: walk.hiddenSubtrees, notRendered },
      frames: { found: walk.frames, inspected: 0 },
      openShadowRoots: walk.openShadowRoots,
      durationMs: Math.round(performance.now() - started),
      limitations: [...KNOWN_LIMITATIONS],
    },
    diagnostics,
  };
}

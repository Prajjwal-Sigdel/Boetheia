/**
 * AI CONTEXT GENERATION — renders the layered document as compact, id-grounded
 * text a model can read cheaply. Design rules:
 *
 *  - every element or section the text mentions carries its id, and the result
 *    lists those ids, so an answer can be checked against them
 *  - what the page DECLARES (links, forms, aria state) and what was OBSERVED is
 *    shown; nothing from the enrichment layer is mixed in
 *  - redaction happens here, on the way out; the raw capture stays local
 *  - exact duplicate links collapse into one line; long lists are budgeted by
 *    priority (in view, interactive, forms first)
 */
import { normalize, type Availability, type NormalizedElement } from '../normalize/normalize.js';
import { createRedactor, DEFAULT_REDACTION, type RedactionConfig } from '../normalize/redact.js';
import type { BehaviorModel, ObservedInteraction, ObservedOutcome } from '../schema/behavior.js';
import type { LLMContext } from '../schema/document.js';
import type { RawElement, RawSnapshot } from '../schema/raw.js';
import type { Section, StructureModel } from '../schema/structure.js';

export interface ContextOptions {
  maxElements: number;
  maxSections: number;
  maxLabelLength: number;
  maxObserved: number;
  redaction: RedactionConfig;
}

export const DEFAULT_CONTEXT_OPTIONS: ContextOptions = {
  maxElements: 250,
  maxSections: 150,
  maxLabelLength: 90,
  maxObserved: 5,
  redaction: DEFAULT_REDACTION,
};

const KIND_SCORE: Record<RawElement['kind'], number> = {
  dialog: 100,
  'form-control': 80,
  button: 70,
  form: 60,
  widget: 60,
  container: 40,
  link: 30,
  frame: 20,
  heading: 0,
  landmark: 0,
};

type Layers = { raw: RawSnapshot; structure: StructureModel; behavior: BehaviorModel };

const isPrintable = (element: RawElement): boolean => {
  if (element.kind === 'heading' || element.kind === 'landmark' || element.kind === 'dialog') return false; // shown as section headers
  if (element.kind === 'container') return element.table !== null || element.live !== null || element.role === 'tabpanel';
  return true;
};

export function buildLLMContext(layers: Layers, partial: Partial<ContextOptions> = {}): LLMContext {
  const options: ContextOptions = { ...DEFAULT_CONTEXT_OPTIONS, ...partial };
  const { raw, structure, behavior } = layers;
  const redact = createRedactor(options.redaction);
  const view = normalize(raw, structure);
  const rawById = new Map(raw.elements.map((element) => [element.id, element]));

  const shorten = (value: string): string =>
    value.length > options.maxLabelLength ? value.slice(0, options.maxLabelLength - 1) + '…' : value;
  const safe = (value: string): string => redact(shorten(value));

  const validElementIds = new Set<string>();
  const validSectionIds = new Set<string>();

  // ---- which elements fit the budget ------------------------------------
  const candidates = raw.elements.filter((element) => isPrintable(element) && !view.byId[element.id]?.duplicateOf);
  const scored = candidates
    .map((element) => ({
      id: element.id,
      score:
        KIND_SCORE[element.kind] +
        (element.geometry.inViewport ? 50 : 0) +
        (element.states.focused ? 20 : 0) +
        (element.states.disabled ? -10 : 0),
      order: element.order,
    }))
    .sort((a, b) => b.score - a.score || a.order - b.order);
  const included = new Set(scored.slice(0, options.maxElements).map((entry) => entry.id));
  // A form stays whole: if any field made the cut, so do the form and its submit
  // buttons (a plan that says "type, then click Search" needs the button).
  for (const id of [...included]) {
    const element = rawById.get(id);
    if (element?.kind !== 'form-control' || !element.formId) continue;
    included.add(element.formId);
    const form = rawById.get(element.formId);
    if (form?.kind === 'form') for (const submitId of form.submitIds) included.add(submitId);
  }
  /** Cross-references may only name elements that appear in the text. */
  const shown = (ids: string[]): string[] => ids.filter((id) => included.has(id));

  // ---- element lines -----------------------------------------------------
  const availabilityWord = (item: NormalizedElement): string | null => {
    const word: Record<Availability, string | null> = {
      'in-view': 'in-view',
      'scroll-down': `below:${item.screensAway ?? '?'}`,
      'scroll-up': `above:${item.screensAway ?? '?'}`,
      'scroll-sideways': 'off-side',
      'hidden-until-revealed': 'hidden-until-revealed',
      disabled: 'disabled',
    };
    return word[item.availability];
  };

  const linkTarget = (element: Extract<RawElement, { kind: 'link' }>): string => {
    if (!element.href) return element.destination === 'script' ? '(script action)' : '(no destination)';
    try {
      const url = new URL(element.href);
      switch (element.destination) {
        case 'internal':
          return redact(url.pathname + url.search + url.hash);
        case 'same-page':
          return url.hash || 'this page';
        case 'external':
          return redact(url.origin + url.pathname);
        default:
          return redact(element.href);
      }
    } catch {
      return redact(element.href);
    }
  };

  const stateWords = (element: RawElement): string[] => {
    const s = element.states;
    const words: string[] = [];
    if (s.expanded !== null) words.push(s.expanded ? 'expanded' : 'collapsed');
    if (s.hasPopup) words.push(`popup=${s.hasPopup}`);
    if (s.current) words.push(`current=${s.current}`);
    if (s.selected !== null) words.push(s.selected ? 'selected' : 'not-selected');
    if (s.pressed !== null) words.push(`pressed=${s.pressed}`);
    if (s.checked !== null) words.push(`checked=${s.checked}`);
    if (s.required) words.push('required');
    if (s.readOnly) words.push('read-only');
    if (s.invalid) words.push('invalid');
    if (s.busy) words.push('busy');
    if (s.focused) words.push('focused');
    return words;
  };

  const describe = (element: RawElement): string => {
    const item = view.byId[element.id] as NormalizedElement;
    const label = item.label ? `"${safe(item.label)}"` : item.labelHint ? `(unnamed ${item.labelHint})` : '(unnamed)';
    const parts: string[] = [];

    switch (element.kind) {
      case 'link': {
        parts.push(`${element.id} link ${label}`, `→ ${linkTarget(element)}`);
        if (element.fileType) parts.push(`file:${element.fileType}`);
        if (element.target === '_blank') parts.push('new-tab');
        break;
      }
      case 'button':
        parts.push(`${element.id} button ${label}`);
        if (element.type === 'submit' && element.formId && included.has(element.formId)) parts.push(`submits ${element.formId}`);
        break;
      case 'form-control': {
        const type = element.inputType && element.inputType !== element.role ? ` type=${element.inputType}` : '';
        parts.push(`${element.id} ${element.role}${type} ${label}`);
        if (element.groupName) parts.push(`group "${safe(element.groupName)}"`);
        if (element.placeholder && element.placeholder !== element.name.text) parts.push(`placeholder "${safe(element.placeholder)}"`);
        if (element.optionCount !== null) parts.push(`${element.optionCount} options`);
        const v = element.validation;
        if (v.pattern) parts.push(`pattern=${v.pattern}`);
        if (v.minLength !== null) parts.push(`minlength=${v.minLength}`);
        if (v.maxLength !== null) parts.push(`maxlength=${v.maxLength}`);
        if (v.min !== null) parts.push(`min=${v.min}`);
        if (v.max !== null) parts.push(`max=${v.max}`);
        if (element.formId && included.has(element.formId)) parts.push(`in ${element.formId}`);
        break;
      }
      case 'form':
        parts.push(
          `${element.id} form${element.name.text ? ` "${safe(element.name.text)}"` : ''}`,
          `${element.method.toUpperCase()} ${element.action ? safeAction(element.action) : '(no action)'}`,
          `fields ${shown(element.fieldIds).join(',') || 'none'}${element.fieldIds.length > shown(element.fieldIds).length ? ` (+${element.fieldIds.length - shown(element.fieldIds).length} not shown)` : ''}`,
          `submit ${shown(element.submitIds).join(',') || 'none'}`,
        );
        break;
      case 'widget':
        parts.push(`${element.id} ${element.role} ${label}`);
        if (shown(element.relations.controls).length > 0) parts.push(`controls ${shown(element.relations.controls).join(',')}`);
        break;
      case 'frame':
        parts.push(`${element.id} frame ${label}`, 'contents not inspected');
        break;
      case 'container':
        if (element.table) {
          const t = element.table;
          parts.push(`${element.id} table ${t.rowCount} rows × ${t.columnCount} cols`);
          if (t.columnHeaders.length > 0) parts.push(`columns: ${t.columnHeaders.map(safe).join(' | ')}`);
        } else if (element.live) {
          parts.push(`${element.id} ${element.role}`, `live=${element.live}`, 'text not captured');
        } else {
          parts.push(`${element.id} ${element.role} ${label}`);
        }
        break;
      default:
        parts.push(`${element.id} ${element.kind} ${label}`);
    }

    parts.push(...stateWords(element));
    const availability = availabilityWord(item);
    if (availability && availability !== 'disabled') parts.push(availability);
    if (item.labelQuality === 'truncated') parts.push('label-truncated');
    if (item.labelQuality === 'suspicious') parts.push('label-looks-odd');
    if (item.disambiguator) parts.push(`in: ${safe(item.disambiguator)}`);
    if (element.description && element.kind !== 'form') parts.push(`hint "${safe(element.description.text)}"`);

    const duplicates = raw.elements.filter((other) => view.byId[other.id]?.duplicateOf === element.id).map((d) => d.id);
    if (duplicates.length > 0) parts.push(`also ${duplicates.slice(0, 4).join(',')}${duplicates.length > 4 ? ` +${duplicates.length - 4}` : ''}`);

    validElementIds.add(element.id);
    for (const d of duplicates) validElementIds.add(d);
    return parts.join(' · ');
  };

  const safeAction = (action: string): string => {
    try {
      const url = new URL(action);
      return redact(url.origin === new URL(raw.page.url).origin ? url.pathname + url.search : url.origin + url.pathname);
    } catch {
      return redact(action);
    }
  };

  // ---- outline -----------------------------------------------------------
  const lines: string[] = [];
  const sectionById = new Map(structure.sections.map((section) => [section.id, section]));
  let sectionBudget = options.maxSections;
  let sectionsSkipped = 0;

  const sectionHeader = (section: Section): string => {
    const owner = section.headingId ?? section.scopeElementId;
    const element = owner ? rawById.get(owner) : undefined;
    if (owner) validElementIds.add(owner);
    validSectionIds.add(section.id);

    const where = element && view.byId[element.id] ? availabilityWord(view.byId[element.id] as NormalizedElement) : null;
    const suffix = [owner ? `(${owner})` : '', where && where !== 'in-view' ? where : where ? 'in-view' : ''].filter(Boolean).join(' ');
    const title = safe(section.title);
    if (section.kind === 'heading') return `[${section.id}] h${section.level} "${title}" ${suffix}`.trimEnd();
    if (section.kind === 'dialog') {
      const modal = element?.kind === 'dialog' && element.modal ? ' modal' : '';
      return `[${section.id}] dialog${modal} "${title}" ${suffix}`.trimEnd();
    }
    return `[${section.id}] landmark:${element?.role ?? 'region'} ${section.title.startsWith('[') ? '' : `"${title}" `}${suffix}`.trimEnd();
  };

  type Item = { order: number; section?: Section; elementId?: string };

  const renderSection = (section: Section, depth: number): void => {
    const indent = '  '.repeat(depth);
    if (section.kind !== 'page') {
      if (sectionBudget <= 0) {
        sectionsSkipped++;
        return;
      }
      sectionBudget--;
      lines.push(indent + sectionHeader(section));
    }

    const items: Item[] = [];
    let omitted = 0;
    for (const id of section.elementIds) {
      const element = rawById.get(id);
      if (!element || !isPrintable(element) || view.byId[id]?.duplicateOf) continue;
      if (included.has(id)) items.push({ order: element.order, elementId: id });
      else omitted++;
    }
    for (const childId of section.childIds) {
      const child = sectionById.get(childId);
      if (child) items.push({ order: child.firstOrder, section: child });
    }
    items.sort((a, b) => a.order - b.order);

    const childIndent = section.kind === 'page' ? indent : indent + '  ';
    for (const item of items) {
      if (item.section) renderSection(item.section, section.kind === 'page' ? depth : depth + 1);
      else if (item.elementId) lines.push(childIndent + describe(rawById.get(item.elementId) as RawElement));
    }
    if (omitted > 0) lines.push(`${childIndent}… ${omitted} more element(s) not shown (budget)`);
  };

  const root = structure.sections[0];
  if (root) renderSection(root, 0);
  if (sectionsSkipped > 0) lines.push(`… ${sectionsSkipped} more section(s) not shown (budget)`);

  // ---- header ------------------------------------------------------------
  const { page, viewport, coverage } = raw;
  const screens = viewport.height > 0 ? Math.round((viewport.documentHeight / viewport.height) * 10) / 10 : 0;
  const header: string[] = [
    'BOETHEIA PAGE CONTEXT (format boetheia-context/1)',
    'Ids like e12 (elements) and s3 (sections) are the only valid references. Labels are quoted verbatim.',
    'Availability: in-view | below:N / above:N (screens to scroll) | hidden-until-revealed (clipped by a collapsed or off-screen container) | disabled',
    '',
    `PAGE "${safe(page.title)}"`,
    `URL ${redact(page.url)}`,
    `Language declared=${page.lang ?? 'none'}${page.dominantScript ? `, dominant script=${page.dominantScript}` : ''}; state=${page.readyState}, ${page.visibilityState}${page.focusedElementId && validElementIds.has(page.focusedElementId) ? `; focus=${page.focusedElementId}` : ''}`,
    `Viewport ${viewport.width}x${viewport.height}, scrolled ${viewport.scrollY}/${viewport.documentHeight}px (page is ${screens} screens tall)`,
    `Captured ${raw.capturedAt}`,
  ];

  const notes: string[] = [];
  for (const [kind, info] of Object.entries(coverage.byKind)) {
    if (info.truncated) notes.push(`${kind}: ${info.extracted}/${info.discovered} captured (${info.reason})`);
  }
  if (coverage.frames.found > 0) notes.push(`${coverage.frames.found} iframe(s) not inspected`);
  for (const diagnostic of raw.diagnostics) {
    if (diagnostic.code === 'time-limit' || diagnostic.code === 'element-errors') notes.push(diagnostic.message);
  }
  notes.push('Not captured: iframe contents, closed shadow roots, canvas/media, display:none content, plain page text');
  header.push(`Coverage notes: ${notes.join('; ')}`);

  const nav = structure.navigation;
  const crumbs = nav.breadcrumb?.linkIds.filter((id) => validElementIds.has(id)) ?? [];
  if (crumbs.length > 0) header.push(`Breadcrumb (declared by site): ${crumbs.join(' › ')}`);
  header.push('', 'OUTLINE');

  // ---- observed behaviour ------------------------------------------------
  const tail: string[] = [];
  const observed = behavior.observed.slice(-options.maxObserved);
  if (observed.length > 0) {
    tail.push('', 'OBSERVED (recorded while a person used the page)');
    for (const entry of observed) tail.push(describeObservation(entry, safe, validElementIds));
  }

  const text = [...header, ...lines, ...tail].join('\n');
  const nonAscii = (text.match(/[^\x00-\x7f]/g) ?? []).length;
  const estimatedTokens = Math.ceil((text.length - nonAscii) / 4 + nonAscii / 1.6);

  return {
    format: 'boetheia-context/1',
    text,
    validElementIds: [...validElementIds],
    validSectionIds: [...validSectionIds],
    stats: {
      elementsIncluded: included.size,
      elementsOmitted: candidates.length - included.size,
      estimatedTokens,
    },
  };
}

function describeObservation(
  entry: ObservedInteraction,
  safe: (value: string) => string,
  validElementIds: Set<string>,
): string {
  const ref = entry.trigger.ref;
  if (ref) validElementIds.add(ref.id);
  const who = ref ? `${ref.id} ${ref.role}${ref.name ? ` "${safe(ref.name)}"` : ''}` : 'unknown element';
  const outcomes = entry.outcomes.map((outcome) => outcomeText(outcome, validElementIds)).join('; ');
  return `${entry.observationId} ${entry.trigger.eventType}${entry.trigger.isTrusted ? '' : ' (scripted)'} on ${who} → ${outcomes}`;
}

function outcomeText(outcome: ObservedOutcome, validElementIds: Set<string>): string {
  switch (outcome.type) {
    case 'url-changed':
      return 'URL changed';
    case 'attribute-changed':
      validElementIds.add(outcome.elementId);
      return `${outcome.elementId} ${outcome.attribute} ${outcome.from ?? 'unset'}→${outcome.to ?? 'unset'}`;
    case 'nodes-changed':
      return `${outcome.added} nodes added, ${outcome.removed} removed`;
    case 'dialog-appeared':
      validElementIds.add(outcome.elementId);
      return `dialog ${outcome.elementId} appeared`;
    case 'alert-appeared':
      validElementIds.add(outcome.elementId);
      return `${outcome.role} ${outcome.elementId} appeared (text not captured)`;
    case 'page-unloading':
      return 'page began unloading (destination unknown)';
    case 'no-change-observed':
      return 'no change observed';
  }
}

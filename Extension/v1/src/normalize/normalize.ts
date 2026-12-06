/**
 * DATA NORMALIZATION — turns the raw + structural layers into a view that is
 * easy to reason about: one best label per element, quality flags, duplicate
 * groups, disambiguating context, and a plain "how do I reach this" status.
 * Produces NEW objects; the raw snapshot is never modified.
 */
import type { RawElement, RawSnapshot } from '../schema/raw.js';
import type { StructureModel } from '../schema/structure.js';

export type LabelQuality = 'good' | 'empty' | 'generic' | 'truncated' | 'suspicious' | 'withheld';

export type Availability =
  | 'in-view'
  | 'scroll-down'
  | 'scroll-up'
  | 'scroll-sideways'
  | 'hidden-until-revealed'
  | 'disabled';

export interface NormalizedElement {
  id: string;
  kind: RawElement['kind'];
  role: string;
  /** Best human label; '' when the element has none or it was withheld. */
  label: string;
  labelQuality: LabelQuality;
  /** Why the label is empty, e.g. "image link", "custom control". */
  labelHint: string | null;
  /** Another element has the same role and label but a different target. */
  ambiguous: boolean;
  /** Section path, only filled when needed to tell lookalikes apart. */
  disambiguator: string | null;
  /** Exact duplicate links (same label + same destination) share a group. */
  duplicateGroup: string | null;
  /** First member of the group; null for the first member itself. */
  duplicateOf: string | null;
  availability: Availability;
  /** For scroll-down / scroll-up: distance in viewport heights, one decimal. */
  screensAway: number | null;
  sectionId: string | null;
  sectionPath: string[];
}

export interface NormalizedView {
  elements: NormalizedElement[];
  byId: Record<string, NormalizedElement>;
}

const GENERIC_LABELS = new Set([
  'click here', 'here', 'more', 'read more', 'learn more', 'details', 'view', 'view more',
  'download', 'next', 'previous', 'prev', 'submit', 'go', 'ok', 'link',
  'थप हेर्नुहोस्', 'थप', 'डाउनलोड', 'विवरण', 'यहाँ क्लिक गर्नुहोस्',
]);

const SUSPICIOUS_PREFIX = /^(none|null|undefined|nan)\b/i;

function availabilityOf(element: RawElement, raw: RawSnapshot): { availability: Availability; screensAway: number | null } {
  if (element.states.disabled) return { availability: 'disabled', screensAway: null };
  if (element.geometry.visibility === 'clipped') return { availability: 'hidden-until-revealed', screensAway: null };
  if (element.geometry.inViewport) return { availability: 'in-view', screensAway: null };

  const { box } = element.geometry;
  const { scrollY, height } = raw.viewport;
  if (box.y + box.height <= scrollY) {
    return { availability: 'scroll-up', screensAway: round1((scrollY - (box.y + box.height)) / height) };
  }
  if (box.y >= scrollY + height) {
    return { availability: 'scroll-down', screensAway: round1((box.y - (scrollY + height)) / height) };
  }
  return { availability: 'scroll-sideways', screensAway: null };
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

export function normalize(raw: RawSnapshot, structure: StructureModel): NormalizedView {
  const elements: NormalizedElement[] = [];

  // Pass 1: labels and quality
  for (const element of raw.elements) {
    const ctx = structure.elementContext[element.id];
    const { availability, screensAway } = availabilityOf(element, raw);

    let label = element.name.text;
    let quality: LabelQuality = 'good';
    let hint: string | null = null;

    if (element.kind === 'form-control' && element.nameMayReflectValue) {
      label = '';
      quality = 'withheld';
      hint = 'custom control (name may contain the current selection)';
    } else if (!label) {
      quality = 'empty';
      if ((element.kind === 'link' || element.kind === 'button') && element.contains.hasImage) hint = 'image';
      else if ((element.kind === 'link' || element.kind === 'button') && element.contains.hasSvg) hint = 'icon';
    } else if (SUSPICIOUS_PREFIX.test(label)) {
      quality = 'suspicious';
    } else if (element.name.truncated) {
      quality = 'truncated';
    } else if (GENERIC_LABELS.has(label.trim().toLowerCase())) {
      quality = 'generic';
    }

    elements.push({
      id: element.id,
      kind: element.kind,
      role: element.role,
      label,
      labelQuality: quality,
      labelHint: hint,
      ambiguous: false,
      disambiguator: null,
      duplicateGroup: null,
      duplicateOf: null,
      availability,
      screensAway,
      sectionId: ctx?.sectionId ?? null,
      sectionPath: ctx?.sectionPath ?? [],
    });
  }

  const rawById = new Map(raw.elements.map((e) => [e.id, e]));

  // Pass 2: exact duplicate links (same label + same destination)
  const groups = new Map<string, string>();
  let groupCounter = 0;
  for (const item of elements) {
    const source = rawById.get(item.id);
    if (!source || source.kind !== 'link' || !source.href || !item.label) continue;
    const key = `${item.label.toLowerCase()}\u0001${source.href}`;
    const first = groups.get(key);
    if (first === undefined) {
      groups.set(key, item.id);
    } else {
      const firstItem = elements.find((e) => e.id === first);
      if (firstItem && !firstItem.duplicateGroup) firstItem.duplicateGroup = `g${++groupCounter}`;
      item.duplicateGroup = firstItem?.duplicateGroup ?? null;
      item.duplicateOf = first;
    }
  }

  // Pass 3: lookalikes with different targets need a disambiguator
  const lookalikes = new Map<string, NormalizedElement[]>();
  for (const item of elements) {
    if (!item.label || item.duplicateOf) continue;
    const key = `${item.kind}\u0001${item.role}\u0001${item.label.toLowerCase()}`;
    (lookalikes.get(key) ?? lookalikes.set(key, []).get(key))?.push(item);
  }
  for (const group of lookalikes.values()) {
    if (group.length < 2) continue;
    for (const item of group) {
      item.ambiguous = true;
      item.disambiguator = item.sectionPath.length > 0 ? item.sectionPath.join(' › ') : null;
    }
  }
  // Generic labels deserve context even when unique
  for (const item of elements) {
    if (item.labelQuality === 'generic' && !item.disambiguator && item.sectionPath.length > 0) {
      item.disambiguator = item.sectionPath.join(' › ');
    }
  }

  return { elements, byId: Object.fromEntries(elements.map((e) => [e.id, e])) };
}

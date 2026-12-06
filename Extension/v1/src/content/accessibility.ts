/**
 * ACCESSIBILITY (names & descriptions) — simplified W3C accessible-name
 * computation, with the privacy rules that matter for this project:
 *
 *  - text of <input>, <textarea>, <select> is never read into any name
 *  - for form controls, an aria-labelledby target that is the control itself or
 *    lives inside it is ignored: custom dropdowns (select2, MUI...) render the
 *    CURRENT VALUE inside the widget and point aria-labelledby at it
 *  - when a custom widget is still named through aria-labelledby, the result is
 *    flagged `mayReflectValue` so later layers can withhold it
 *  - the description of a control marked aria-invalid is withheld, because
 *    error messages often quote what the user typed
 */
import type {
  AccessibleDescription,
  AccessibleName,
  ContentHints,
  ElementKind,
  NameSource,
} from '../schema/raw.js';
import { OVERLAY_ATTR } from './dom-walker.js';

const NAME_SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'INPUT', 'TEXTAREA', 'SELECT']);
const CONTENT_NAMED_KINDS = new Set<ElementKind>(['heading', 'link', 'button', 'widget']);

export const clean = (value: string | null | undefined): string =>
  (value ?? '').replace(/\s+/g, ' ').trim();

export function clipText(value: string, max: number): { text: string; truncated: boolean } {
  if (value.length <= max) return { text: value, truncated: false };
  let end = max - 1;
  const code = value.charCodeAt(end);
  if (code >= 0xdc00 && code <= 0xdfff) end--; // do not split a surrogate pair
  return { text: value.slice(0, end) + '…', truncated: true };
}

function isHiddenNode(node: Element): boolean {
  if (node.hasAttribute(OVERLAY_ATTR)) return true;
  if (node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return true;
  const style = getComputedStyle(node);
  return style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse';
}

/** Text a node contributes to a name. Skips hidden nodes and form controls. */
export function contentText(node: Node, depth = 0): string {
  if (depth > 20) return '';
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof Element)) return '';
  if (NAME_SKIP_TAGS.has(node.tagName)) return '';

  if (depth > 0) {
    if (isHiddenNode(node)) return '';
    const own = clean(node.getAttribute('aria-label'));
    if (own) return own;
  }

  const tag = node.tagName.toLowerCase();
  if (tag === 'img') return node.getAttribute('alt') ?? '';
  if (tag === 'svg') {
    const title = Array.from(node.children).find((child) => child.tagName.toLowerCase() === 'title');
    return title?.textContent ?? '';
  }

  let out = '';
  for (const child of Array.from(node.childNodes)) {
    out += child instanceof Element ? ' ' + contentText(child, depth + 1) + ' ' : contentText(child, depth + 1);
  }
  return out;
}

export interface NameContext {
  kind: ElementKind;
  role: string;
}

export type NameResult = AccessibleName & { mayReflectValue: boolean };

export function accessibleName(el: Element, ctx: NameContext, maxLength: number): NameResult {
  const tag = el.tagName.toLowerCase();
  const native = tag === 'input' || tag === 'select' || tag === 'textarea';
  const isControl = ctx.kind === 'form-control';

  const done = (text: string, source: NameSource, mayReflectValue = false): NameResult => {
    const clipped = clipText(clean(text), maxLength);
    return { text: clipped.text, source, truncated: clipped.truncated, mayReflectValue };
  };

  const labelledby = el.getAttribute('aria-labelledby');
  if (labelledby) {
    const root = el.getRootNode() as Document | ShadowRoot;
    const parts: string[] = [];
    for (const id of labelledby.split(/\s+/)) {
      if (!id) continue;
      const target = root.getElementById(id);
      if (!target) continue;
      if (isControl && (target === el || el.contains(target))) continue; // the widget's own value text
      parts.push(clean(target.getAttribute('aria-label')) || contentText(target));
    }
    const text = clean(parts.join(' '));
    if (text) return done(text, 'aria-labelledby', isControl && !native);
  }

  const ariaLabel = clean(el.getAttribute('aria-label'));
  if (ariaLabel) return done(ariaLabel, 'aria-label');

  // <label for=...> or a wrapping <label>. contentText() skips the control itself.
  const labels = (el as HTMLInputElement).labels;
  if (labels && labels.length > 0) {
    const text = Array.from(labels, (label) => contentText(label)).join(' ');
    if (clean(text)) return done(text, 'label');
  }

  const inputType = tag === 'input' ? (el as HTMLInputElement).type : '';
  if (tag === 'img' || inputType === 'image') {
    const alt = clean(el.getAttribute('alt'));
    if (alt) return done(alt, 'alt');
  }
  if (inputType === 'button' || inputType === 'submit' || inputType === 'reset') {
    const value = clean(el.getAttribute('value')); // authored attribute, not user input
    if (value) return done(value, 'value');
  }

  if (tag === 'table') {
    const caption = el.querySelector(':scope > caption');
    const text = caption ? contentText(caption) : '';
    if (clean(text)) return done(text, 'caption');
  }
  if (tag === 'fieldset') {
    const legend = el.querySelector(':scope > legend');
    const text = legend ? contentText(legend) : '';
    if (clean(text)) return done(text, 'legend');
  }

  if (CONTENT_NAMED_KINDS.has(ctx.kind) && !native && tag !== 'img') {
    const text = contentText(el);
    if (clean(text)) return done(text, 'content');
  }

  const title = clean(el.getAttribute('title'));
  if (title) return done(title, 'title');

  if (tag === 'input' || tag === 'textarea') {
    const placeholder = clean(el.getAttribute('placeholder'));
    if (placeholder) return done(placeholder, 'placeholder');
  }

  return { text: '', source: 'none', truncated: false, mayReflectValue: false };
}

export function accessibleDescription(
  el: Element,
  options: { maxLength: number; nameCameFromTitle: boolean; withhold: boolean },
): AccessibleDescription | null {
  if (options.withhold) return null;

  const describedby = el.getAttribute('aria-describedby');
  if (describedby) {
    const root = el.getRootNode() as Document | ShadowRoot;
    const parts: string[] = [];
    for (const id of describedby.split(/\s+/)) {
      if (!id) continue;
      const target = root.getElementById(id);
      if (!target || target === el || el.contains(target)) continue;
      parts.push(contentText(target));
    }
    const text = clean(parts.join(' '));
    if (text) {
      const clipped = clipText(text, options.maxLength);
      return { text: clipped.text, source: 'aria-describedby', truncated: clipped.truncated };
    }
  }

  if (!options.nameCameFromTitle) {
    const title = clean(el.getAttribute('title'));
    if (title) {
      const clipped = clipText(title, options.maxLength);
      return { text: clipped.text, source: 'title', truncated: clipped.truncated };
    }
  }
  return null;
}

/** What a link/button visibly contains. Lets later layers flag icon-only controls. */
export function contentHints(el: Element): ContentHints {
  const tag = el.tagName.toLowerCase();
  return {
    hasText: clean(el.textContent).length > 0,
    hasImage: tag === 'img' || el.querySelector('img, picture') !== null,
    hasSvg: el.querySelector('svg') !== null,
  };
}

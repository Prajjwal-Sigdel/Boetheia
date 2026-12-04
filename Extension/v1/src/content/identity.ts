/**
 * ELEMENT IDENTIFICATION — three ways to point at an element, strongest first.
 *
 *  1. registry id ("e12"): assigned once per element, kept for the life of the
 *     document, so re-capturing after a scroll yields the same ids
 *  2. locator.selector: short CSS path anchored on the nearest unique DOM id
 *  3. fingerprint: hash of role | accessible name | href-path; survives re-renders
 *     that replace the DOM node
 *
 * `resolveElement` walks those tiers in order and says which one succeeded, so
 * callers (highlighting, future automation) know how much to trust the match.
 */
import type { ElementRef, Locator, ResolveMethod } from '../schema/raw.js';
import { accessibleName } from './accessibility.js';
import { collectCandidates } from './dom-walker.js';
import { getRoleInfo, kindOf } from './roles.js';

interface Registry {
  documentId: string;
  counter: number;
  sequence: number;
  ids: WeakMap<Element, string>;
  refs: Map<string, Element>;
}

const registry: Registry = {
  documentId: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
  counter: 0,
  sequence: 0,
  ids: new WeakMap(),
  refs: new Map(),
};

export function currentDocumentId(): string {
  return registry.documentId;
}

export function beginSnapshot(): { documentId: string; sequence: number } {
  registry.sequence++;
  for (const [id, el] of registry.refs) {
    if (!el.isConnected) registry.refs.delete(id);
  }
  return { documentId: registry.documentId, sequence: registry.sequence };
}

export function idFor(el: Element): string {
  const existing = registry.ids.get(el);
  if (existing) {
    if (!registry.refs.has(existing)) registry.refs.set(existing, el);
    return existing;
  }
  registry.counter++;
  const id = `e${registry.counter}`;
  registry.ids.set(el, id);
  registry.refs.set(id, el);
  return id;
}

// ------------------------------------------------------------- fingerprints

/** Href reduced to origin + path, so query/hash churn does not change identity. */
export function fingerprintHref(raw: string | null): string {
  if (!raw) return '';
  try {
    const url = new URL(raw.trim(), document.baseURI);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin + url.pathname : url.protocol;
  } catch {
    return '';
  }
}

export function fingerprintOf(role: string, name: string, rawHref: string | null): string {
  const input = `${role}\u0001${name}\u0001${fingerprintHref(rawHref)}`;
  let hash = 0x811c9dc5; // FNV-1a, 32 bit
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function hrefAttribute(el: Element): string | null {
  return el.getAttribute('href') ?? el.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
}

// ----------------------------------------------------------------- locators

function hasUniqueId(node: Element): boolean {
  const id = node.getAttribute('id');
  if (!id) return false;
  const scope = node.getRootNode() as Document | ShadowRoot;
  try {
    return scope.querySelectorAll(`[id="${CSS.escape(id)}"]`).length === 1;
  } catch {
    return false;
  }
}

export function locatorFor(el: Element, fingerprint: string): Locator {
  const parts: string[] = [];
  let node: Element | null = el;

  while (node) {
    if (hasUniqueId(node)) {
      parts.unshift(`#${CSS.escape(node.id)}`);
      break;
    }
    let part = node.tagName.toLowerCase();
    const parent: Element | null = node.parentElement;
    if (parent) {
      let same = 0;
      let index = 0;
      for (const sibling of Array.from(parent.children)) {
        if (sibling.tagName === node.tagName) {
          same++;
          if (sibling === node) index = same;
        }
      }
      if (same > 1) part += `:nth-of-type(${index})`;
    }
    parts.unshift(part);
    node = parent;
  }

  return {
    selector: parts.join(' > '),
    domId: el.getAttribute('id') || null,
    inShadowRoot: el.getRootNode() instanceof ShadowRoot,
    fingerprint,
  };
}

// --------------------------------------------------------------- references

function describeForFingerprint(el: Element, maxNameLength: number): { role: string; name: string; href: string | null } {
  const info = getRoleInfo(el);
  const role = info?.role ?? el.tagName.toLowerCase();
  const kind = info ? kindOf(el, info.role) : null;
  const name = kind ? accessibleName(el, { kind, role }, maxNameLength).text : '';
  return { role, name, href: kind === 'link' ? hrefAttribute(el) : null };
}

export function refFor(el: Element, maxNameLength = 200): ElementRef {
  const { role, name, href } = describeForFingerprint(el, maxNameLength);
  const fingerprint = fingerprintOf(role, name, href);
  return {
    documentId: registry.documentId,
    id: idFor(el),
    selector: locatorFor(el, fingerprint).selector,
    fingerprint,
    role,
    name,
  };
}

export interface Resolution {
  element: Element | null;
  method: ResolveMethod | null;
  /** True when the fingerprint matched several elements and none was chosen. */
  ambiguous: boolean;
}

export function resolveElement(ref: ElementRef, maxNameLength = 200): Resolution {
  const matches = (el: Element): boolean => {
    const { role, name, href } = describeForFingerprint(el, maxNameLength);
    return fingerprintOf(role, name, href) === ref.fingerprint;
  };

  if (ref.documentId === registry.documentId) {
    const known = registry.refs.get(ref.id);
    if (known && known.isConnected) return { element: known, method: 'registry', ambiguous: false };
  }

  try {
    const bySelector = document.querySelector(ref.selector);
    if (bySelector && matches(bySelector)) return { element: bySelector, method: 'selector', ambiguous: false };
  } catch {
    /* selector no longer valid */
  }

  const candidates = collectCandidates().candidates.filter(matches);
  const only = candidates.length === 1 ? candidates[0] : undefined;
  if (only) return { element: only, method: 'fingerprint', ambiguous: false };
  return { element: null, method: null, ambiguous: candidates.length > 1 };
}

/**
 * DOM INSPECTION — walks the composed tree (light DOM + open shadow roots) in
 * document order and returns elements that MIGHT be worth capturing. It makes
 * no decisions about meaning; roles.ts and capture.ts do that.
 */

/** Marks Boētheia's own overlay so it is never captured or recorded. */
export const OVERLAY_ATTR = 'data-boetheia-overlay';

export const CANDIDATE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  'dialog',
  'iframe',
  'frame',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'nav',
  'main',
  'header',
  'footer',
  'aside',
  'section',
  'form',
  'search',
  'ul',
  'ol',
  'menu',
  'table',
  'fieldset',
  'article',
  'figure',
  '[role]',
  '[contenteditable]',
].join(', ');

const PRUNE_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD']);

export interface WalkResult {
  candidates: Element[];
  domNodesVisited: number;
  /** Subtrees skipped because of [hidden], aria-hidden="true" or [inert]. */
  hiddenSubtrees: number;
  frames: number;
  openShadowRoots: number;
}

/** Parent in the composed tree: crosses from a shadow root to its host. */
export function composedParent(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

export function collectCandidates(): WalkResult {
  const result: WalkResult = {
    candidates: [],
    domNodesVisited: 0,
    hiddenSubtrees: 0,
    frames: 0,
    openShadowRoots: 0,
  };

  const start = document.documentElement;
  if (!start) return result;

  // Iterative pre-order traversal: deep DOMs cannot overflow the call stack.
  const stack: Element[] = [start];

  while (stack.length > 0) {
    const el = stack.pop() as Element;
    result.domNodesVisited++;

    if (PRUNE_TAGS.has(el.tagName)) continue;
    if (el.hasAttribute(OVERLAY_ATTR)) continue;

    if (
      el.hasAttribute('hidden') ||
      el.getAttribute('aria-hidden') === 'true' ||
      el.hasAttribute('inert')
    ) {
      result.hiddenSubtrees++;
      continue;
    }

    if (el.matches(CANDIDATE_SELECTOR)) result.candidates.push(el);

    if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
      result.frames++;
      continue; // children of a frame element are fallback content
    }

    // Stack is LIFO: push light children first so shadow children pop first,
    // and each group in reverse so the first child pops first.
    const light = el.children;
    for (let i = light.length - 1; i >= 0; i--) stack.push(light[i] as Element);

    const shadow = el.shadowRoot;
    if (shadow) {
      result.openShadowRoots++;
      const shadowChildren = shadow.children;
      for (let i = shadowChildren.length - 1; i >= 0; i--) {
        stack.push(shadowChildren[i] as Element);
      }
    }
  }

  return result;
}

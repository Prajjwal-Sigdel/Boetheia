
import type { ElementGeometry, VisibilityStatus } from "../types.js";

/**
 * Visibility and geometry inspection.
 *
 * This module only observes rendered geometry and computed styles.
 * It does not modify the page or interact with elements.
 *
 * Important distinctions:
 * - visible: the element has a rendered, non-hidden box.
 * - visually-hidden: the element is intentionally clipped or reduced
 *   to a tiny box, commonly for screen-reader-only content.
 * - hidden: hidden by HTML/CSS or excluded from the accessibility tree
 *   through an aria-hidden ancestor.
 * - not-rendered: the element has no rendered box.
 * - unknown: the browser could not provide reliable information.
 */

/* =========================================================
   Composed DOM traversal
   ========================================================= */

/**
 * Get the parent across ordinary DOM and open shadow DOM boundaries.
 *
 * assignedSlot is checked first so slotted elements follow the
 * composed tree rather than only their light-DOM parent.
 */
function composedParent(element: Element): Element | null {
  if (element.assignedSlot) {
    return element.assignedSlot;
  }

  if (element.parentElement) {
    return element.parentElement;
  }

  const root = element.getRootNode();

  if (root instanceof ShadowRoot) {
    return root.host;
  }

  return null;
}

/**
 * Returns true when `ancestor` is the element itself or one of
 * its ancestors in the composed DOM tree.
 */
function composedContains(
  ancestor: Element,
  element: Element,
): boolean {
  let current: Element | null = element;

  while (current) {
    if (current === ancestor) {
      return true;
    }

    current = composedParent(current);
  }

  return false;
}

/* =========================================================
   Geometry
   ========================================================= */

/**
 * Return a JSON-safe, viewport-relative rectangle.
 *
 * Returns null when geometry is unavailable or invalid.
 */
export function rectOf(element: Element): ElementGeometry | null {
  try {
    const rect = element.getBoundingClientRect();

    const values = [
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      rect.top,
      rect.right,
      rect.bottom,
      rect.left,
    ];

    if (!values.every(Number.isFinite)) {
      return null;
    }

    return {
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      left: rect.left,
    };
  } catch {
    return null;
  }
}

/**
 * Check whether any part of the element's bounding rectangle
 * intersects the layout viewport.
 *
 * This does not guarantee that the element is unobstructed or
 * visible through every clipping ancestor.
 */
export function inViewport(element: Element): boolean {
  try {
    const rect = element.getBoundingClientRect();
    const view = element.ownerDocument.defaultView;

    if (!view) {
      return false;
    }

    if (rect.width <= 0 || rect.height <= 0) {
      return false;
    }

    return (
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < view.innerHeight &&
      rect.left < view.innerWidth
    );
  } catch {
    return false;
  }
}

/* =========================================================
   Hidden-state detection
   ========================================================= */

/**
 * Detect HTML and accessibility attributes that hide an element
 * or its descendants.
 *
 * Traverses composed ancestors, including open shadow hosts.
 */
function hasHiddenAncestor(element: Element): boolean {
  let current: Element | null = element;

  while (current) {
    if (
      current.hasAttribute("hidden") ||
      current.hasAttribute("aria-hidden") &&
        current.getAttribute("aria-hidden")?.trim().toLowerCase() === "true"
    ) {
      return true;
    }

    current = composedParent(current);
  }

  return false;
}

/**
 * Detect whether the element or an ancestor prevents rendering.
 *
 * `display: none` and `content-visibility: hidden` prevent the
 * relevant content from being rendered.
 *
 * Opacity is checked through ancestors because opacity is applied
 * to the entire rendered subtree.
 */
function hasNonVisibleRenderingStyle(element: Element): boolean {
  const view = element.ownerDocument.defaultView;

  if (!view) {
    return false;
  }

  let current: Element | null = element;

  while (current) {
    const style = view.getComputedStyle(current);

    if (
      style.display === "none" ||
      style.contentVisibility === "hidden"
    ) {
      return true;
    }

    const opacity = Number.parseFloat(style.opacity);

    if (Number.isFinite(opacity) && opacity === 0) {
      return true;
    }

    current = composedParent(current);
  }

  return false;
}

/**
 * Check whether the element itself is visually hidden by CSS.
 *
 * This is intentionally heuristic. Browsers do not expose a single
 * standard property that identifies every screen-reader-only style.
 */
function isVisuallyHidden(element: Element): boolean {
  const view = element.ownerDocument.defaultView;

  if (!view) {
    return false;
  }

  const style = view.getComputedStyle(element);
  const rect = element.getBoundingClientRect();

  // CSS visibility is inherited, but descendants can override it.
  if (
    style.visibility === "hidden" ||
    style.visibility === "collapse"
  ) {
    return true;
  }

  const hasTinyBox =
    rect.width <= 1 &&
    rect.height <= 1;

  if (!hasTinyBox) {
    return false;
  }

  const hasClip =
    style.clip !== "auto" ||
    style.clipPath !== "none";

  const hasClippingOverflow =
    style.overflow === "hidden" ||
    style.overflow === "clip";

  const isAbsolutelyPositioned =
    style.position === "absolute" ||
    style.position === "fixed";

  return (
    hasClip ||
    (hasClippingOverflow && isAbsolutelyPositioned)
  );
}

/* =========================================================
   Visibility classification
   ========================================================= */

/**
 * Classify the element's current visibility.
 *
 * Note:
 * - This is a point-in-time observation.
 * - It does not determine whether an element is enabled.
 * - It does not determine whether another element covers it.
 * - It does not determine whether an element is interactable.
 */
export function visibilityOf(element: Element): Visibility {
  try {
    const view = element.ownerDocument.defaultView;

    if (!view) {
      return "unknown";
    }

    // Hidden HTML and accessibility-tree ancestors.
    if (hasHiddenAncestor(element)) {
      return "hidden";
    }

    // Hidden input controls do not produce visible boxes.
    if (
      element instanceof view.HTMLInputElement &&
      element.type === "hidden"
    ) {
      return "hidden";
    }

    // display:none, content-visibility:hidden, or zero opacity.
    if (hasNonVisibleRenderingStyle(element)) {
      return "hidden";
    }

    const style = view.getComputedStyle(element);

    if (
      style.visibility === "hidden" ||
      style.visibility === "collapse"
    ) {
      return "hidden";
    }

    // Detect common screen-reader-only CSS patterns.
    if (isVisuallyHidden(element)) {
      return "visually-hidden";
    }

    const rect = element.getBoundingClientRect();

    if (
      rect.width === 0 &&
      rect.height === 0
    ) {
      return "not-rendered";
    }

    // An element with no client rects has no rendered box.
    if (element.getClientRects().length === 0) {
      return "not-rendered";
    }

    return "visible";
  } catch {
    return "unknown";
  }
}

/* =========================================================
   Occlusion
   ========================================================= */

/**
 * Determine whether another element covers the center point.
 *
 * Returns:
 * - true: another unrelated element covers the center point.
 * - false: the element or one of its descendants is at that point.
 * - null: the check cannot be performed reliably.
 *
 * This is a center-point test, not a full-area overlap calculation.
 */
export function isOccluded(element: Element): boolean | null {
  try {
    const document = element.ownerDocument;
    const view = document.defaultView;

    if (!view) {
      return null;
    }

    const rect = element.getBoundingClientRect();

    if (
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height) ||
      rect.width <= 0 ||
      rect.height <= 0
    ) {
      return null;
    }

    // Use the actual center point. Do not clamp an off-screen
    // center to a viewport edge, as that could inspect an
    // unrelated point.
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;

    if (
      x < 0 ||
      y < 0 ||
      x >= view.innerWidth ||
      y >= view.innerHeight
    ) {
      return null;
    }

    const hit = document.elementFromPoint(x, y);

    if (!hit) {
      return null;
    }

    // A hit on the target or any composed descendant means
    // the target is not occluded at its center point.
    if (composedContains(element, hit)) {
      return false;
    }

    // A hit on an ancestor can happen with shadow DOM retargeting.
    // It is not sufficient evidence of occlusion.
    if (composedContains(hit, element)) {
      return false;
    }

    return true;
  } catch {
    return null;
  }
}

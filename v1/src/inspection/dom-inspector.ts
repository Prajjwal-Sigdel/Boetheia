
/**
 * Boētheia — DOM Inspector
 *
 * Responsibilities:
 * - Discover meaningful DOM elements.
 * - Assign unique Boētheia element IDs.
 * - Preserve document order and DOM relationships.
 * - Extract sanitized attributes and safe text.
 * - Capture basic native DOM state.
 * - Discover open shadow roots.
 * - Inspect accessible same-origin iframes when enabled.
 * - Produce RawElement[] compatible with types.ts.
 *
 * This module does NOT:
 * - Perform complete accessible-name computation.
 * - Generate or verify CSS/XPath locators.
 * - Perform detailed visibility or occlusion analysis.
 * - Build complete form representations.
 * - Observe user interactions.
 * - Generate AI interpretations.
 *
 * Those responsibilities belong to their respective modules.
 */

import type {
  DOMAttributes,
  ElementGeometry,
  ElementId,
  ElementIdentity,
  ElementInteractionCapabilities,
  ElementKind,
  ElementNavigation,
  ElementRelationship,
  ElementState,
  ElementVisibility,
  FrameId,
  InspectionOptions,
  RawElement,
  SemanticRole,
} from "../types.js";

import {
  extractDOMId,
  extractSafeAttributes,
  extractSafeText,
  extractTestId,
  normalizeBooleanAttribute,
  normalizeDestinationUrl,
  normalizeInteger,
  normalizeText,
  isSameOrigin,
} from "./normalize.js";

// ============================================================
// 1. CONSTANTS
// ============================================================

const DEFAULT_MAX_ELEMENTS = 3000;

const DEFAULT_MAX_TEXT_LENGTH = 500;

/**
 * Elements that should always be considered for inspection.
 *
 * This selector covers:
 * - Navigation and interactive elements.
 * - Headings and structural landmarks.
 * - Forms and form controls.
 * - Lists and tables.
 * - Media.
 * - Common ARIA widgets.
 * - Elements with explicit keyboard or interaction behavior.
 */
const IMPORTANT_ELEMENT_SELECTOR = [
  // Interactive elements
  "a[href]",
  "area[href]",
  "button",
  "input",
  "textarea",
  "select",
  "option",
  "summary",

  // Forms
  "form",
  "fieldset",
  "legend",
  "label",
  "output",

  // Headings
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",

  // Structural landmarks
  "header",
  "footer",
  "main",
  "nav",
  "aside",
  "article",
  "section",
  "address",

  // Lists
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",

  // Tables
  "table",
  "caption",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "colgroup",
  "col",

  // Media
  "img",
  "picture",
  "video",
  "audio",
  "iframe",
  "object",
  "embed",
  "canvas",
  "svg",

  // Interactive widgets
  "dialog",
  "details",
  "menu",
  "progress",
  "meter",

  // Custom accessibility roles
  "[role]",

  // Keyboard and interaction hints
  "[tabindex]",
  "[contenteditable]",
  "[onclick]",
  "[onmousedown]",
  "[onmouseup]",
  "[onkeydown]",
  "[onkeyup]",

  // Common test identifiers
  "[data-testid]",
  "[data-test]",
  "[data-test-id]",
  "[data-cy]",
  "[data-qa]",
  "[data-automation-id]",
].join(",");

/**
 * Structural elements that can optionally be included even when
 * they do not match the primary discovery selector.
 */
const STRUCTURAL_ELEMENT_SELECTOR = [
  "div",
  "span",
  "p",
  "blockquote",
  "pre",
  "code",
  "figure",
  "figcaption",
  "hr",
  "br",
  "time",
  "address",
].join(",");

/**
 * Elements whose text should never be collected as ordinary text.
 *
 * normalize.ts also performs this protection, but we keep a local
 * guard to avoid unnecessary extraction work.
 */
const SENSITIVE_OR_NON_CONTENT_TAGS = new Set([
  "input",
  "textarea",
  "select",
  "option",
  "script",
  "style",
  "noscript",
]);

// ============================================================
// 2. INTERNAL TYPES
// ============================================================

interface DiscoveredElement {
  element: Element;

  elementId: ElementId;

  frameId: FrameId;

  insideFrame: boolean;

  shadowRoot: boolean;

  shadowHostId: ElementId | null;

  documentOrder: number;
}

interface InspectionContext {
  options: Required<InspectionOptions>;

  elements: DiscoveredElement[];

  elementIds: WeakMap<Element, ElementId>;

  frameCount: number;

  inspectedFrames: number;

  inspectedShadowRoots: number;

  nextElementNumber: number;

  nextFrameNumber: number;

  truncated: boolean;

  limitations: string[];
}

// ============================================================
// 3. DEFAULT OPTIONS
// ============================================================

function resolveOptions(
  options: InspectionOptions = {},
): Required<InspectionOptions> {
  return {
    maxElements: Math.max(
      1,
      options.maxElements ?? DEFAULT_MAX_ELEMENTS,
    ),

    maxTextLength: Math.max(
      1,
      options.maxTextLength ?? DEFAULT_MAX_TEXT_LENGTH,
    ),

    includeHidden: options.includeHidden ?? true,

    inspectFrames: options.inspectFrames ?? true,

    inspectShadowDOM: options.inspectShadowDOM ?? true,

    captureGeometry: options.captureGeometry ?? true,

    generateLocators: options.generateLocators ?? true,

    inspectForms: options.inspectForms ?? true,

    includeStructuralElements:
      options.includeStructuralElements ?? true,

    includeContent: options.includeContent ?? true,
  };
}

// ============================================================
// 4. MAIN ENTRY POINT
// ============================================================

/**
 * Inspect the current document and return its discovered elements.
 *
 * This is the main entry point used by page-inspector.ts.
 *
 * Example:
 *
 * const elements = inspectDOM({
 *   maxElements: 3000,
 *   inspectFrames: true,
 *   inspectShadowDOM: true,
 * });
 *
 * Returns RawElement[] so the result can be consumed directly
 * by the other inspection modules.
 */
export function inspectDOM(
  options: InspectionOptions = {},
): RawElement[] {
  if (typeof document === "undefined") {
    return [];
  }

  const context: InspectionContext = {
    options: resolveOptions(options),

    elements: [],

    elementIds: new WeakMap<Element, ElementId>(),

    frameCount: 0,

    inspectedFrames: 0,

    inspectedShadowRoots: 0,

    nextElementNumber: 1,

    nextFrameNumber: 1,

    truncated: false,

    limitations: [],
  };

  const topFrameId: FrameId = "top";

  inspectDocument(
    document,
    topFrameId,
    false,
    context,
  );

  return buildRawElements(context);
}

/**
 * Inspect the current document and return elements together with
 * inspection coverage information.
 *
 * This is useful for page-inspector.ts because coverage information
 * is part of PageSnapshot.
 */
export function inspectDOMWithCoverage(
  options: InspectionOptions = {},
): {
  elements: RawElement[];

  coverage: {
    totalDOMElements: number;
    capturedElements: number;
    interactiveElements: number;
    forms: number;
    headings: number;
    landmarks: number;
    frames: number;
    inspectedFrames: number;
    inspectedShadowRoots: number;
    closedShadowRootsDetected: boolean;
    truncated: boolean;
    limitations: string[];
  };
} {
  if (typeof document === "undefined") {
    return {
      elements: [],
      coverage: {
        totalDOMElements: 0,
        capturedElements: 0,
        interactiveElements: 0,
        forms: 0,
        headings: 0,
        landmarks: 0,
        frames: 0,
        inspectedFrames: 0,
        inspectedShadowRoots: 0,
        closedShadowRootsDetected: false,
        truncated: false,
        limitations: ["DOM inspection is unavailable outside a browser document."],
      },
    };
  }

  const context: InspectionContext = {
    options: resolveOptions(options),

    elements: [],

    elementIds: new WeakMap<Element, ElementId>(),

    frameCount: 0,

    inspectedFrames: 0,

    inspectedShadowRoots: 0,

    nextElementNumber: 1,

    nextFrameNumber: 1,

    truncated: false,

    limitations: [],
  };

  inspectDocument(
    document,
    "top",
    false,
    context,
  );

  const elements = buildRawElements(context);

  const interactiveElements = elements.filter(
    (element) => element.interaction.available.length > 0,
  ).length;

  return {
    elements,

    coverage: {
      totalDOMElements: context.elements.length,
      capturedElements: elements.length,
      interactiveElements,

      forms: elements.filter(
        (element) => element.identity.kind === "form",
      ).length,

      headings: elements.filter(
        (element) => element.headingLevel !== null,
      ).length,

      landmarks: elements.filter(
        (element) => element.landmark !== null,
      ).length,

      frames: context.frameCount,

      inspectedFrames: context.inspectedFrames,

      inspectedShadowRoots: context.inspectedShadowRoots,

      // Closed shadow roots cannot be enumerated reliably.
      closedShadowRootsDetected: false,

      truncated: context.truncated,

      limitations: [...context.limitations],
    },
  };
}

// ============================================================
// 5. DOCUMENT DISCOVERY
// ============================================================

/**
 * Discover candidate elements within a document.
 *
 * Traversal is recursive so that open shadow roots can be inspected
 * without losing their relationship to the host element.
 */
function inspectDocument(
  doc: Document,
  frameId: FrameId,
  insideFrame: boolean,
  context: InspectionContext,
): void {
  if (context.truncated) {
    return;
  }

  let root: Element | null = doc.documentElement;

  if (!root) {
    context.limitations.push(
      `Document ${frameId} has no documentElement.`,
    );

    return;
  }

  const visited = new WeakSet<Element>();

  traverseElement(
    root,
    frameId,
    insideFrame,
    null,
    false,
    context,
    visited,
  );

  // Inspect iframe documents after the current document has been
  // traversed. This keeps frame traversal predictable.
  if (context.options.inspectFrames) {
    inspectFramesInDocument(doc, context);
  }
}

/**
 * Recursively traverse DOM elements and open shadow roots.
 */
function traverseElement(
  element: Element,
  frameId: FrameId,
  insideFrame: boolean,
  shadowHostId: ElementId | null,
  insideShadowRoot: boolean,
  context: InspectionContext,
  visited: WeakSet<Element>,
): void {
  if (context.truncated || visited.has(element)) {
    return;
  }

  visited.add(element);

  const elementId = shouldCaptureElement(element, context)
    ? registerElement(
        element,
        frameId,
        insideFrame,
        insideShadowRoot,
        shadowHostId,
        context,
      )
    : null;

  // Inspect child nodes.
  for (const child of Array.from(element.children)) {
    traverseElement(
      child,
      frameId,
      insideFrame,
      shadowHostId,
      insideShadowRoot,
      context,
      visited,
    );

    if (context.truncated) {
      return;
    }
  }

  // Inspect open shadow roots.
  if (
    context.options.inspectShadowDOM &&
    element.shadowRoot
  ) {
    context.inspectedShadowRoots += 1;

    for (const shadowChild of Array.from(
      element.shadowRoot.children,
    )) {
      traverseElement(
        shadowChild,
        frameId,
        insideFrame,
        elementId ?? shadowHostId,
        true,
        context,
        visited,
      );

      if (context.truncated) {
        return;
      }
    }
  }
}

// ============================================================
// 6. ELEMENT DISCOVERY
// ============================================================

/**
 * Determine whether an element is worth capturing.
 */
function shouldCaptureElement(
  element: Element,
  context: InspectionContext,
): boolean {
  const tagName = element.tagName.toLowerCase();

  if (SENSITIVE_OR_NON_CONTENT_TAGS.has(tagName)) {
    // Form controls still need inspection, but their values and
    // contents must never be read.
    return true;
  }

  if (element.matches(IMPORTANT_ELEMENT_SELECTOR)) {
    return true;
  }

  if (
    context.options.includeStructuralElements &&
    element.matches(STRUCTURAL_ELEMENT_SELECTOR)
  ) {
    return true;
  }

  if (context.options.includeContent) {
    // Include elements containing meaningful direct text.
    if (hasMeaningfulDirectText(element)) {
      return true;
    }
  }

  return false;
}

/**
 * Check whether an element has meaningful direct text content.
 *
 * Child text is deliberately excluded here. Otherwise a large
 * container would be captured simply because it contains nested text.
 */
function hasMeaningfulDirectText(
  element: Element,
): boolean {
  for (const node of Array.from(element.childNodes)) {
    if (node.nodeType !== Node.TEXT_NODE) {
      continue;
    }

    const text = normalizeText(node.textContent, 100);

    if (text) {
      return true;
    }
  }

  return false;
}

/**
 * Register an element and assign its internal Boētheia ID.
 */
function registerElement(
  element: Element,
  frameId: FrameId,
  insideFrame: boolean,
  shadowRoot: boolean,
  shadowHostId: ElementId | null,
  context: InspectionContext,
): ElementId {
  const existing = context.elementIds.get(element);

  if (existing) {
    return existing;
  }

  if (context.elements.length >= context.options.maxElements) {
    context.truncated = true;

    if (!context.limitations.includes(
      "Maximum element capture limit reached.",
    )) {
      context.limitations.push(
        "Maximum element capture limit reached.",
      );
    }

    return "";
  }

  const elementId = `el-${context.nextElementNumber++}`;

  context.elementIds.set(element, elementId);

  const discovered: DiscoveredElement = {
    element,

    elementId,

    frameId,

    insideFrame,

    shadowRoot,

    shadowHostId,

    documentOrder: context.elements.length,
  };

  context.elements.push(discovered);

  return elementId;
}

// ============================================================
// 7. IFRAME DISCOVERY
// ============================================================

/**
 * Inspect same-origin iframe documents.
 *
 * Cross-origin frames are not inspected here. They require separate
 * extension frame injection and appropriate host permissions.
 */
function inspectFramesInDocument(
  doc: Document,
  context: InspectionContext,
): void {
  const frames = Array.from(
    doc.querySelectorAll("iframe"),
  );

  for (const frame of frames) {
    context.frameCount += 1;

    if (context.truncated) {
      return;
    }

    try {
      const frameDocument = frame.contentDocument;

      if (!frameDocument) {
        context.limitations.push(
          "An iframe document could not be accessed.",
        );

        continue;
      }

      // Reading location can throw for cross-origin frames.
      const frameUrl = frameDocument.location.href;

      const sameOrigin = isSameOrigin(
        doc.location.href,
        frameUrl,
      );

      if (!sameOrigin) {
        context.limitations.push(
          "A cross-origin iframe was skipped.",
        );

        continue;
      }

      const frameId = `frame-${context.nextFrameNumber++}`;

      context.inspectedFrames += 1;

      inspectDocument(
        frameDocument,
        frameId,
        true,
        context,
      );
    } catch {
      context.limitations.push(
        "An iframe could not be inspected because browser security restrictions prevented access.",
      );
    }
  }
}

// ============================================================
// 8. RAW ELEMENT CONSTRUCTION
// ============================================================

/**
 * Convert discovered DOM elements into RawElement objects.
 */
function buildRawElements(
  context: InspectionContext,
): RawElement[] {
  const discoveredById = new Map<
    ElementId,
    DiscoveredElement
  >();

  for (const discovered of context.elements) {
    discoveredById.set(
      discovered.elementId,
      discovered,
    );
  }

  return context.elements.map((discovered) => {
    const {
      element,
      elementId,
      frameId,
      insideFrame,
      shadowRoot,
      shadowHostId,
      documentOrder,
    } = discovered;

    const identity = buildIdentity(
      element,
      elementId,
      frameId,
      shadowHostId,
      documentOrder,
      discoveredById,
    );

    return {
      identity,

      accessibility: {
        name: null,
        description: null,
        hasAccessibleName: false,
        nameSource: "none",
        labelledBy: [],
        describedBy: [],
        ariaHidden: readAriaBoolean(element, "aria-hidden"),
        ariaDisabled: readAriaBoolean(element, "aria-disabled"),
        hasLabel: false,
      },

      state: buildElementState(element),

      visibility: buildProvisionalVisibility(element),

      geometry: context.options.captureGeometry
        ? getElementGeometry(element)
        : null,

      identification: {
        primary: null,
        alternatives: [],
        identifiable: false,
      },

      navigation: buildNavigation(element),

      interaction: buildInteractionCapabilities(element),

      attributes: extractAttributes(
        element,
        context.options,
      ),

      text: extractElementText(
        element,
        context.options,
      ),

      headingLevel: getHeadingLevel(element),

      landmark: getLandmark(element),

      shadowRoot,

      shadowHostId,

      insideFrame,
    };
  });
}

// ============================================================
// 9. ELEMENT IDENTITY AND RELATIONSHIPS
// ============================================================

/**
 * Build the ElementIdentity object.
 */
function buildIdentity(
  element: Element,
  elementId: ElementId,
  frameId: FrameId,
  shadowHostId: ElementId | null,
  documentOrder: number,
  discoveredById: Map<ElementId, DiscoveredElement>,
): ElementIdentity {
  const parentId = findCapturedParent(
    element,
    discoveredById,
  );

  const childIds = findCapturedChildren(
    element,
    discoveredById,
  );

  const siblings = findCapturedSiblings(
    element,
    discoveredById,
  );

  const relationship: ElementRelationship = {
    parentId,

    childIds,

    previousSiblingId: siblings.previousSiblingId,

    nextSiblingId: siblings.nextSiblingId,

    // Detailed form association is populated by forms.ts.
    formId: null,

    // Detailed section association is populated by structure.ts.
    sectionId: null,

    frameId,
  };

  const tagName = element.tagName.toLowerCase();

  const explicitRole = normalizeText(
    element.getAttribute("role"),
    100,
  );

  const kind = inferElementKind(element);

  return {
    elementId,

    domId: extractDOMId(element),

    testId: extractTestId(element),

    tagName,

    kind,

    // accessibility.ts will calculate the actual role.
    role: normalizeSemanticRole(explicitRole),

    roleSource: explicitRole
      ? "explicit"
      : "fallback",

    documentOrder,

    relationships: relationship,
  };
}

/**
 * Find the nearest captured DOM ancestor.
 *
 * This includes shadow DOM boundaries. When an element belongs
 * to a shadow root, its nearest captured parent may be the host.
 */
function findCapturedParent(
  element: Element,
  discoveredById: Map<ElementId, DiscoveredElement>,
): ElementId | null {
  let parent: Element | null = element.parentElement;

  while (parent) {
    const discovered = findDiscoveredElement(
      parent,
      discoveredById,
    );

    if (discovered) {
      return discovered.elementId;
    }

    parent = parent.parentElement;
  }

  const root = element.getRootNode();

  if (root instanceof ShadowRoot) {
    const host = root.host;

    const discovered = findDiscoveredElement(
      host,
      discoveredById,
    );

    return discovered?.elementId ?? null;
  }

  return null;
}

/**
 * Find captured direct or nearest captured children.
 *
 * Non-captured intermediate DOM nodes are traversed so that
 * relationships are not lost merely because an element was
 * excluded from the snapshot.
 */
function findCapturedChildren(
  parent: Element,
  discoveredById: Map<ElementId, DiscoveredElement>,
): ElementId[] {
  const children: ElementId[] = [];

  const visited = new WeakSet<Element>();

  function visit(node: Element): void {
    if (visited.has(node)) {
      return;
    }

    visited.add(node);

    const discovered = findDiscoveredElement(
      node,
      discoveredById,
    );

    if (discovered) {
      children.push(discovered.elementId);

      // Stop at the nearest captured child. Its own relationships
      // will represent deeper descendants.
      return;
    }

    for (const child of Array.from(node.children)) {
      visit(child);
    }
  }

  for (const child of Array.from(parent.children)) {
    visit(child);
  }

  if (parent.shadowRoot) {
    for (const child of Array.from(
      parent.shadowRoot.children,
    )) {
      visit(child);
    }
  }

  return children;
}

/**
 * Find previous and next captured siblings.
 */
function findCapturedSiblings(
  element: Element,
  discoveredById: Map<ElementId, DiscoveredElement>,
): {
  previousSiblingId: ElementId | null;
  nextSiblingId: ElementId | null;
} {
  const parent = element.parentElement;

  if (!parent) {
    return {
      previousSiblingId: null,
      nextSiblingId: null,
    };
  }

  const siblings = Array.from(parent.children);

  const currentIndex = siblings.indexOf(element);

  if (currentIndex === -1) {
    return {
      previousSiblingId: null,
      nextSiblingId: null,
    };
  }

  let previousSiblingId: ElementId | null = null;
  let nextSiblingId: ElementId | null = null;

  for (let index = currentIndex - 1; index >= 0; index--) {
    const discovered = findDiscoveredElement(
      siblings[index],
      discoveredById,
    );

    if (discovered) {
      previousSiblingId = discovered.elementId;
      break;
    }
  }

  for (
    let index = currentIndex + 1;
    index < siblings.length;
    index++
  ) {
    const discovered = findDiscoveredElement(
      siblings[index],
      discoveredById,
    );

    if (discovered) {
      nextSiblingId = discovered.elementId;
      break;
    }
  }

  return {
    previousSiblingId,
    nextSiblingId,
  };
}

function findDiscoveredElement(
  element: Element,
  discoveredById: Map<ElementId, DiscoveredElement>,
): DiscoveredElement | undefined {
  for (const discovered of discoveredById.values()) {
    if (discovered.element === element) {
      return discovered;
    }
  }

  return undefined;
}

// ============================================================
// 10. ELEMENT KIND CLASSIFICATION
// ============================================================

/**
 * Infer the broad element kind from its DOM representation.
 *
 * This is not a substitute for ARIA role computation.
 */
function inferElementKind(
  element: Element,
): ElementKind {
  const tag = element.tagName.toLowerCase();

  const role = element.getAttribute("role")?.toLowerCase();

  if (tag === "a" || tag === "area") {
    return "link";
  }

  if (tag === "button") {
    return "button";
  }

  if (tag === "input") {
    return "input";
  }

  if (tag === "textarea") {
    return "textarea";
  }

  if (tag === "select") {
    return "select";
  }

  if (tag === "option") {
    return "option";
  }

  if (tag === "form") {
    return "form";
  }

  if (tag === "label") {
    return "label";
  }

  if (/^h[1-6]$/.test(tag)) {
    return "heading";
  }

  if (tag === "nav") {
    return "navigation";
  }

  if (tag === "article") {
    return "article";
  }

  if (
    tag === "section" ||
    tag === "main" ||
    tag === "header" ||
    tag === "footer" ||
    tag === "aside"
  ) {
    return "section";
  }

  if (tag === "ul" || tag === "ol" || tag === "dl") {
    return "list";
  }

  if (tag === "li" || tag === "dt" || tag === "dd") {
    return "list-item";
  }

  if (tag === "table") {
    return "table";
  }

  if (tag === "tr" || tag === "td" || tag === "th") {
    return "table-cell";
  }

  if (tag === "img" || tag === "picture" || tag === "svg") {
    return "image";
  }

  if (
    tag === "video" ||
    tag === "audio" ||
    tag === "canvas" ||
    tag === "object" ||
    tag === "embed"
  ) {
    return "media";
  }

  if (tag === "dialog" || role === "dialog" || role === "alertdialog") {
    return "dialog";
  }

  if (role === "menu") {
    return "menu";
  }

  if (role === "menuitem") {
    return "menu-item";
  }

  if (role === "tab") {
    return "tab";
  }

  if (role === "tabpanel") {
    return "tab-panel";
  }

  if (role === "tree") {
    return "tree";
  }

  if (role === "treeitem") {
    return "tree-item";
  }

  if (element.getAttribute("role")) {
    return "custom";
  }

  return "generic";
}

// ============================================================
// 11. SEMANTIC ROLE PLACEHOLDER
// ============================================================

/**
 * Convert an explicit role into the supported SemanticRole union.
 *
 * Full implicit role computation is handled by accessibility.ts.
 */
function normalizeSemanticRole(
  role: string | null,
): SemanticRole {
  if (!role) {
    return "unknown";
  }

  const supportedRoles: SemanticRole[] = [
    "alert",
    "alertdialog",
    "application",
    "article",
    "banner",
    "blockquote",
    "button",
    "caption",
    "cell",
    "checkbox",
    "code",
    "columnheader",
    "combobox",
    "complementary",
    "contentinfo",
    "definition",
    "deletion",
    "dialog",
    "directory",
    "document",
    "emphasis",
    "feed",
    "figure",
    "form",
    "generic",
    "grid",
    "gridcell",
    "group",
    "heading",
    "img",
    "insertion",
    "link",
    "list",
    "listbox",
    "listitem",
    "log",
    "main",
    "mark",
    "marquee",
    "math",
    "menu",
    "menubar",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio",
    "meter",
    "navigation",
    "none",
    "note",
    "option",
    "paragraph",
    "presentation",
    "progressbar",
    "radio",
    "radiogroup",
    "region",
    "row",
    "rowgroup",
    "rowheader",
    "scrollbar",
    "search",
    "searchbox",
    "separator",
    "slider",
    "spinbutton",
    "status",
    "strong",
    "subscript",
    "superscript",
    "switch",
    "tab",
    "table",
    "tablist",
    "tabpanel",
    "term",
    "textbox",
    "time",
    "timer",
    "toolbar",
    "tooltip",
    "tree",
    "treegrid",
    "treeitem",
  ];

  const tokens = role.split(/\s+/);

  for (const token of tokens) {
    if (supportedRoles.includes(token as SemanticRole)) {
      return token as SemanticRole;
    }
  }

  return "unknown";
}

// ============================================================
// 12. ELEMENT STATE
// ============================================================

/**
 * Capture basic state directly observable from native DOM properties
 * and ARIA attributes.
 *
 * This is a static snapshot, not an interaction observation.
 */
function buildElementState(
  element: Element,
): ElementState {
  const htmlElement = element as HTMLElement;

  const input = element as HTMLInputElement;

  const option = element as HTMLOptionElement;

  const details = element as HTMLDetailsElement;

  const dialog = element as HTMLDialogElement;

  const disabled =
    "disabled" in element
      ? Boolean(
          (element as HTMLButtonElement).disabled,
        )
      : readAriaBoolean(element, "aria-disabled");

  const readonly =
    "readOnly" in element
      ? Boolean(
          (element as HTMLInputElement).readOnly,
        )
      : readAriaBoolean(element, "aria-readonly");

  const checked =
    element instanceof HTMLInputElement &&
    (input.type === "checkbox" || input.type === "radio")
      ? input.checked
      : readAriaBooleanOrNull(element, "aria-checked");

  const selected =
    element instanceof HTMLOptionElement
      ? option.selected
      : readAriaBooleanOrNull(element, "aria-selected");

  let expanded = readAriaBooleanOrNull(
    element,
    "aria-expanded",
  );

  if (element instanceof HTMLDetailsElement) {
    expanded = details.open;
  }

  const pressed = readAriaBooleanOrNull(
    element,
    "aria-pressed",
  );

  const busy = readAriaBoolean(
    element,
    "aria-busy",
  );

  let invalid: boolean | null = readAriaBooleanOrNull(
    element,
    "aria-invalid",
  );

  if (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ) {
    invalid = !element.validity.valid;
  }

  const modal =
    element instanceof HTMLDialogElement
      ? dialog.open && dialog.matches(":modal")
      : readAriaBooleanOrNull(element, "aria-modal");

  const focusable = isPotentiallyFocusable(element);

  const focused =
    element.ownerDocument.activeElement === element;

  return {
    disabled,

    readonly,

    required:
      "required" in element
        ? Boolean(
            (element as HTMLInputElement).required,
          )
        : readAriaBoolean(element, "aria-required"),

    focused,

    checked,

    selected,

    expanded,

    pressed,

    busy,

    invalid,

    modal,

    focusable,

    interactable:
      !disabled &&
      !readAriaBoolean(element, "aria-hidden"),
  };
}

/**
 * Determine whether an element may receive keyboard focus.
 *
 * This does not guarantee that the element is currently visible.
 */
function isPotentiallyFocusable(
  element: Element,
): boolean {
  const htmlElement = element as HTMLElement;

  if (htmlElement.tabIndex >= 0) {
    return true;
  }

  const tag = element.tagName.toLowerCase();

  if (
    ["button", "input", "select", "textarea"].includes(tag)
  ) {
    return !("disabled" in element) ||
      !(element as HTMLButtonElement).disabled;
  }

  if (
    (tag === "a" || tag === "area") &&
    element.hasAttribute("href")
  ) {
    return true;
  }

  if (tag === "summary") {
    return true;
  }

  return false;
}

// ============================================================
// 13. PROVISIONAL VISIBILITY
// ============================================================

/**
 * Build a provisional visibility object.
 *
 * Detailed visibility analysis belongs to visibility.ts.
 *
 * This function only provides safe initial values so RawElement
 * conforms to the shared type contract.
 */
function buildProvisionalVisibility(
  element: Element,
): ElementVisibility {
  const rects = element.getClientRects();

  const hasDimensions =
    rects.length > 0 &&
    Array.from(rects).some(
      (rect) => rect.width > 0 && rect.height > 0,
    );

  const hidden =
    element.hasAttribute("hidden") ||
    element.getAttribute("aria-hidden") === "true";

  return {
    status: hidden
      ? "hidden"
      : hasDimensions
        ? "visible"
        : "not-rendered",

    inViewport: false,

    visibleToUser: !hidden && hasDimensions,

    occluded: null,

    clipped: false,

    hasDimensions,

    reason: "Provisional result; visibility.ts performs full analysis.",
  };
}

// ============================================================
// 14. ELEMENT GEOMETRY
// ============================================================

/**
 * Capture the element's bounding rectangle.
 *
 * Coordinates are viewport-relative for x/y and document-relative
 * for documentX/documentY.
 */
function getElementGeometry(
  element: Element,
): ElementGeometry | null {
  try {
    const rect = element.getBoundingClientRect();

    const view = element.ownerDocument.defaultView;

    const scrollX = view?.scrollX ?? 0;
    const scrollY = view?.scrollY ?? 0;

    if (
      !Number.isFinite(rect.x) ||
      !Number.isFinite(rect.y) ||
      !Number.isFinite(rect.width) ||
      !Number.isFinite(rect.height)
    ) {
      return null;
    }

    return {
      x: rect.x,

      y: rect.y,

      width: rect.width,

      height: rect.height,

      documentX: rect.left + scrollX,

      documentY: rect.top + scrollY,

      center: {
        x: rect.left + rect.width / 2,

        y: rect.top + rect.height / 2,
      },
    };
  } catch {
    return null;
  }
}

// ============================================================
// 15. NAVIGATION
// ============================================================

/**
 * Extract navigation information from anchors and areas.
 */
function buildNavigation(
  element: Element,
): ElementNavigation | null {
  const tag = element.tagName.toLowerCase();

  if (tag !== "a" && tag !== "area") {
    return null;
  }

  const rawHref = element.getAttribute("href");

  if (!rawHref) {
    return {
      navigates: false,

      destination: null,

      type: "unknown",

      opensNewContext: false,

      sameOrigin: null,

      target: null,

      download: false,
    };
  }

  const baseUrl =
    element.ownerDocument.location?.href ?? "";

  const destination = normalizeDestinationUrl(
    rawHref,
    baseUrl,
  );

  const type = classifyNavigation(rawHref, destination);

  const target = normalizeText(
    element.getAttribute("target"),
    100,
  );

  const currentUrl = normalizeDestinationUrl(
    baseUrl,
    baseUrl,
  );

  return {
    navigates: destination !== null,

    destination,

    type,

    opensNewContext:
      target === "_blank" ||
      (
        target !== null &&
        target !== "_self" &&
        target !== "_parent" &&
        target !== "_top"
      ),

    sameOrigin:
      destination && currentUrl
        ? isSameOrigin(destination, currentUrl)
        : null,

    target,

    download: element.hasAttribute("download"),
  };
}

/**
 * Classify an anchor destination.
 */
function classifyNavigation(
  rawHref: string,
  destination: string | null,
): ElementNavigation["type"] {
  const trimmed = rawHref.trim().toLowerCase();

  if (trimmed.startsWith("mailto:")) {
    return "email";
  }

  if (trimmed.startsWith("tel:")) {
    return "telephone";
  }

  if (trimmed.startsWith("#")) {
    return "anchor";
  }

  if (!destination) {
    return "unknown";
  }

  if (trimmed.startsWith("javascript:")) {
    return "unknown";
  }

  if (trimmed.startsWith("data:")) {
    return "unknown";
  }

  if (trimmed.startsWith("file:")) {
    return "unknown";
  }

  return "internal";
}

// ============================================================
// 16. INTERACTION CAPABILITIES
// ============================================================

/**
 * Infer possible interaction capabilities from native DOM semantics.
 *
 * These are potential capabilities only. Actual behavior is recorded
 * separately by interactions.ts.
 */
function buildInteractionCapabilities(
  element: Element,
): ElementInteractionCapabilities {
  const tag = element.tagName.toLowerCase();

  const role = element.getAttribute("role")?.toLowerCase();

  const capabilities =
    new Set<ElementInteractionCapabilities["available"][number]>();

  if (
    tag === "button" ||
    tag === "summary" ||
    tag === "input" ||
    tag === "select" ||
    tag === "textarea" ||
    role === "button" ||
    role === "menuitem" ||
    role === "tab" ||
    role === "checkbox" ||
    role === "radio" ||
    role === "switch"
  ) {
    capabilities.add("click");
  }

  if (
    tag === "a" ||
    tag === "area"
  ) {
    if (element.hasAttribute("href")) {
      capabilities.add("click");
      capabilities.add("navigate");
    }
  }

  if (
    tag === "form" ||
    role === "form"
  ) {
    capabilities.add("submit");
  }

  if (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    role === "textbox" ||
    role === "searchbox" ||
    role === "combobox"
  ) {
    capabilities.add("focus");
  }

  if (
    tag === "input" ||
    tag === "textarea" ||
    role === "textbox" ||
    role === "searchbox"
  ) {
    capabilities.add("type");
  }

  if (
    tag === "select" ||
    role === "listbox" ||
    role === "combobox"
  ) {
    capabilities.add("select");
  }

  if (
    role === "checkbox" ||
    role === "radio" ||
    role === "switch" ||
    (
      tag === "input" &&
      ["checkbox", "radio"].includes(
        (element as HTMLInputElement).type,
      )
    )
  ) {
    capabilities.add("check");
  }

  if (
    element instanceof HTMLElement &&
    element.tabIndex >= 0
  ) {
    capabilities.add("keyboard");
  }

  if (
    element instanceof HTMLElement &&
    element.draggable
  ) {
    capabilities.add("drag");
  }

  return {
    available: Array.from(capabilities),

    source: "dom-semantics",
  };
}

// ============================================================
// 17. SAFE ATTRIBUTE AND TEXT EXTRACTION
// ============================================================

function extractAttributes(
  element: Element,
  options: Required<InspectionOptions>,
): DOMAttributes {
  const baseUrl =
    element.ownerDocument.location?.href ?? undefined;

  const attributes = extractSafeAttributes(
    element,
    baseUrl,
  );

  // Some attributes are intentionally handled by dedicated
  // identity/navigation modules and are not included in DOMAttributes.
  //
  // The allowlist in normalize.ts remains the authority for
  // what may be persisted.
  return attributes;
}

function extractElementText(
  element: Element,
  options: Required<InspectionOptions>,
): string | null {
  const tagName = element.tagName.toLowerCase();

  if (SENSITIVE_OR_NON_CONTENT_TAGS.has(tagName)) {
    return null;
  }

  return extractSafeText(
    element,
    options.maxTextLength,
  );
}

// ============================================================
// 18. HEADING AND LANDMARK CLASSIFICATION
// ============================================================

function getHeadingLevel(
  element: Element,
): number | null {
  const tag = element.tagName.toLowerCase();

  const match = /^h([1-6])$/.exec(tag);

  if (match) {
    return Number(match[1]);
  }

  const role = element.getAttribute("role");

  if (role === "heading") {
    const ariaLevel = normalizeInteger(
      element.getAttribute("aria-level"),
    );

    if (
      ariaLevel !== null &&
      ariaLevel >= 1 &&
      ariaLevel <= 6
    ) {
      return ariaLevel;
    }
  }

  return null;
}

function getLandmark(
  element: Element,
): RawElement["landmark"] {
  const tag = element.tagName.toLowerCase();

  const role = element.getAttribute("role")?.toLowerCase();

  if (tag === "header" && !element.parentElement?.closest("article, aside, main, nav, section")) {
    return "banner";
  }

  if (tag === "main" || role === "main") {
    return "main";
  }

  if (tag === "nav" || role === "navigation") {
    return "navigation";
  }

  if (tag === "aside" || role === "complementary") {
    return "complementary";
  }

  if (tag === "footer" && !element.parentElement?.closest("article, aside, main, nav, section")) {
    return "contentinfo";
  }

  if (role === "search") {
    return "search";
  }

  if (role === "form") {
    return "form";
  }

  if (role === "region") {
    return "region";
  }

  return null;
}

// ============================================================
// 19. ARIA BOOLEAN HELPERS
// ============================================================

function readAriaBoolean(
  element: Element,
  attribute: string,
): boolean {
  return normalizeBooleanAttribute(
    element.getAttribute(attribute),
  );
}

function readAriaBooleanOrNull(
  element: Element,
  attribute: string,
): boolean | null {
  const value = element.getAttribute(attribute);

  if (value === null) {
    return null;
  }

  return normalizeBooleanAttribute(value);
}

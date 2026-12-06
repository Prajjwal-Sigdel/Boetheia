
/**
 * Boētheia — Website Understanding Types
 *
 * Central type definitions for the website inspection and understanding
 * pipeline.
 *
 * Architecture:
 *
 * PageSnapshot
 *   └── RawElement[]
 *         ├── ElementIdentity
 *         ├── ElementAccessibility
 *         ├── ElementVisibility
 *         ├── ElementState
 *         ├── ElementNavigation
 *         └── ElementGeometry
 *
 * BoetheiaDocument
 *   ├── snapshot    - Directly observed page information
 *   ├── structure   - Deterministic structural representation
 *   ├── behavior    - Observed interaction history
 *   └── semantics   - AI-generated interpretations
 *
 * IMPORTANT:
 * - Never store user-entered form values.
 * - Never store passwords, typed text, or sensitive input contents.
 * - Distinguish observed facts from AI-generated interpretations.
 * - Every element should have a stable ID within its snapshot.
 */

export const BOETHEIA_SCHEMA_VERSION = "3.0.0" as const;

export type BoetheiaSchemaVersion = typeof BOETHEIA_SCHEMA_VERSION;

// ============================================================
// 1. SHARED / UTILITY TYPES
// ============================================================

export type ISODateString = string;

export type ElementId = string;

export type FrameId = string;

export type SectionId = string;

export type FormId = string;

export type InteractionId = string;

export type Confidence = "low" | "medium" | "high";

export type EvidenceSource =
  | "dom"
  | "accessibility"
  | "computed-style"
  | "geometry"
  | "event"
  | "url"
  | "ai";

export interface Evidence {
  source: EvidenceSource;

  /**
   * Human-readable explanation of the evidence.
   * Must not contain user-entered values or sensitive data.
   */
  description: string;

  /**
   * Element associated with this evidence, if applicable.
   */
  elementId?: ElementId;

  /**
   * Confidence in this individual piece of evidence.
   */
  confidence?: Confidence;
}

// ============================================================
// 2. PAGE METADATA
// ============================================================

export interface PageMetadata {
  /** Document title. */
  title: string;

  /** Sanitized page URL. */
  url: string;

  /** URL origin, e.g. https://example.com. */
  origin: string;

  /** URL pathname without query parameters or hash. */
  pathname: string;

  /** Hostname of the current page. */
  hostname: string;

  /** Document language, e.g. en, en-US. */
  language: string | null;

  /** Document character encoding. */
  charset: string | null;

  /** Meta description, if available. */
  description: string | null;

  /** Document canonical URL, if available. */
  canonicalUrl: string | null;

  /** Name of the application or website, if declared. */
  siteName: string | null;

  /** Meta theme color, if declared. */
  themeColor: string | null;

  /** Viewport dimensions. */
  viewport: ViewportInfo;

  /** Full document dimensions. */
  documentSize: DocumentSize;

  /** Current scroll position. */
  scrollPosition: ScrollPosition;

  /** Page capture timestamp. */
  capturedAt: ISODateString;

  /** Browser document readiness state. */
  readyState: DocumentReadyState;

  /** Whether the document is currently visible. */
  documentVisible: boolean;

  /** Whether the page has focus. */
  hasFocus: boolean;

  /** Whether the page appears to be an application with client-side navigation. */
  isSinglePageApplication: boolean | null;
}

export type DocumentReadyState =
  | "loading"
  | "interactive"
  | "complete";

export interface ViewportInfo {
  width: number;
  height: number;
  devicePixelRatio: number;
}

export interface DocumentSize {
  width: number;
  height: number;
}

export interface ScrollPosition {
  x: number;
  y: number;
}

// ============================================================
// 3. DOM AND ELEMENT TYPES
// ============================================================

export type ElementTagName = string;

export type ElementKind =
  | "link"
  | "button"
  | "input"
  | "textarea"
  | "select"
  | "option"
  | "form"
  | "label"
  | "heading"
  | "landmark"
  | "section"
  | "article"
  | "navigation"
  | "list"
  | "list-item"
  | "table"
  | "table-row"
  | "table-cell"
  | "image"
  | "media"
  | "dialog"
  | "menu"
  | "menu-item"
  | "tab"
  | "tab-panel"
  | "tree"
  | "tree-item"
  | "generic"
  | "custom";

export type SemanticRole =
  | "alert"
  | "alertdialog"
  | "application"
  | "article"
  | "banner"
  | "blockquote"
  | "button"
  | "caption"
  | "cell"
  | "checkbox"
  | "code"
  | "columnheader"
  | "combobox"
  | "complementary"
  | "contentinfo"
  | "definition"
  | "deletion"
  | "dialog"
  | "directory"
  | "document"
  | "emphasis"
  | "feed"
  | "figure"
  | "form"
  | "generic"
  | "grid"
  | "gridcell"
  | "group"
  | "heading"
  | "img"
  | "insertion"
  | "link"
  | "list"
  | "listbox"
  | "listitem"
  | "log"
  | "main"
  | "mark"
  | "marquee"
  | "math"
  | "menu"
  | "menubar"
  | "menuitem"
  | "menuitemcheckbox"
  | "menuitemradio"
  | "meter"
  | "navigation"
  | "none"
  | "note"
  | "option"
  | "paragraph"
  | "presentation"
  | "progressbar"
  | "radio"
  | "radiogroup"
  | "region"
  | "row"
  | "rowgroup"
  | "rowheader"
  | "scrollbar"
  | "search"
  | "searchbox"
  | "separator"
  | "slider"
  | "spinbutton"
  | "status"
  | "strong"
  | "subscript"
  | "superscript"
  | "switch"
  | "tab"
  | "table"
  | "tablist"
  | "tabpanel"
  | "term"
  | "textbox"
  | "time"
  | "timer"
  | "toolbar"
  | "tooltip"
  | "tree"
  | "treegrid"
  | "treeitem"
  | "unknown";

export interface DOMAttributes {
  id?: string;
  className?: string;
  name?: string;
  type?: string;
  href?: string;
  src?: string;
  alt?: string;
  title?: string;
  role?: string;
  tabIndex?: number;

  /**
   * Only safe, explicitly allowlisted attributes.
   *
   * Do not include:
   * - value
   * - password contents
   * - inline event handlers
   * - arbitrary style attributes
   * - srcdoc
   */
  dataAttributes?: Record<string, string>;

  ariaAttributes?: Record<string, string>;
}

export interface ElementRelationship {
  /** Parent element in the inspected DOM tree. */
  parentId: ElementId | null;

  /** Direct child element IDs. */
  childIds: ElementId[];

  /** Previous sibling element ID. */
  previousSiblingId: ElementId | null;

  /** Next sibling element ID. */
  nextSiblingId: ElementId | null;

  /** Nearest containing form. */
  formId: FormId | null;

  /** Nearest containing structural section. */
  sectionId: SectionId | null;

  /** Frame containing the element. */
  frameId: FrameId;
}

export interface ElementIdentity {
  /** Unique identifier generated by Boētheia. */
  elementId: ElementId;

  /** Original DOM ID, if present. */
  domId: string | null;

  /** Test automation identifier, if present. */
  testId: string | null;

  /** Element tag name. */
  tagName: ElementTagName;

  /** Element kind inferred from its DOM representation. */
  kind: ElementKind;

  /** Computed or explicitly declared semantic role. */
  role: SemanticRole;

  /** Whether the role was explicitly declared or inferred. */
  roleSource: "explicit" | "implicit" | "fallback";

  /** DOM position in document order. */
  documentOrder: number;

  /** Element relationships. */
  relationships: ElementRelationship;
}

// ============================================================
// 4. ACCESSIBILITY INFORMATION
// ============================================================

export interface ElementAccessibility {
  /** Accessible name approximation. */
  name: string | null;

  /** Accessible description approximation. */
  description: string | null;

  /** Whether the element has an accessible name. */
  hasAccessibleName: boolean;

  /** Whether the accessible name was explicitly provided. */
  nameSource:
    | "aria-label"
    | "aria-labelledby"
    | "associated-label"
    | "alt"
    | "title"
    | "text-content"
    | "placeholder"
    | "none";

  /** Referenced elements used to compute the accessible name. */
  labelledBy: ElementId[];

  /** Referenced elements used to compute the description. */
  describedBy: ElementId[];

  /** Whether the element is hidden from accessibility APIs. */
  ariaHidden: boolean;

  /** Whether the element is disabled for assistive technology. */
  ariaDisabled: boolean;

  /** Whether the element has an explicit or implicit label. */
  hasLabel: boolean;
}

// ============================================================
// 5. ELEMENT STATE
// ============================================================

export interface ElementState {
  /** Whether the element is disabled. */
  disabled: boolean;

  /** Whether the element is readonly. */
  readonly: boolean;

  /** Whether the element is required. */
  required: boolean;

  /** Whether the element is currently focused. */
  focused: boolean;

  /** Whether the element is checked. */
  checked: boolean | null;

  /** Whether the element is selected. */
  selected: boolean | null;

  /** Whether the element is expanded. */
  expanded: boolean | null;

  /** Whether the element is pressed. */
  pressed: boolean | null;

  /** Whether the element is currently busy. */
  busy: boolean;

  /** Whether the element is invalid according to browser validation. */
  invalid: boolean | null;

  /** Whether the element is modal. */
  modal: boolean | null;

  /** Whether the element can receive keyboard focus. */
  focusable: boolean;

  /** Whether the element can be interacted with. */
  interactable: boolean;
}

// ============================================================
// 6. VISIBILITY AND GEOMETRY
// ============================================================

export type VisibilityStatus =
  | "visible"
  | "visually-hidden"
  | "hidden"
  | "not-rendered";

export interface ElementVisibility {
  status: VisibilityStatus;

  /** Whether the element intersects the viewport. */
  inViewport: boolean;

  /** Whether the element is considered visible to a user. */
  visibleToUser: boolean;

  /** Whether the element is obscured at its center point. */
  occluded: boolean | null;

  /** Whether the element is clipped by an ancestor. */
  clipped: boolean;

  /** Whether the element has non-zero dimensions. */
  hasDimensions: boolean;

  /** Relevant reason when the element is not visible. */
  reason?: string;
}

export interface ElementGeometry {
  x: number;
  y: number;
  width: number;
  height: number;

  /** Distance from the top of the document. */
  documentY: number;

  /** Distance from the left of the document. */
  documentX: number;

  /** Center point of the element. */
  center: {
    x: number;
    y: number;
  };
}

// ============================================================
// 7. ELEMENT IDENTIFICATION AND LOCATORS
// ============================================================

export type LocatorStrategy =
  | "dom-id"
  | "test-id"
  | "css"
  | "xpath"
  | "dom-path"
  | "role-name"
  | "text";

export interface ElementLocator {
  strategy: LocatorStrategy;

  /** Locator expression or identifying value. */
  value: string;

  /** Whether the locator uniquely identifies the element. */
  unique: boolean;

  /** Number of matching elements when checked. */
  matchCount: number | null;

  /** Relative reliability of this locator. */
  confidence: Confidence;

  /** Whether the locator was directly observed or constructed. */
  source: "observed" | "generated";
}

export interface ElementIdentification {
  primary: ElementLocator | null;

  /** Alternative ways to identify the same element. */
  alternatives: ElementLocator[];

  /** Whether a stable locator could be produced. */
  identifiable: boolean;
}

// ============================================================
// 8. NAVIGATION AND ACTION INFORMATION
// ============================================================

export type NavigationType =
  | "internal"
  | "external"
  | "email"
  | "telephone"
  | "anchor"
  | "download"
  | "unknown";

export interface ElementNavigation {
  /** Whether the element has navigation behavior. */
  navigates: boolean;

  /** Raw destination after URL sanitization. */
  destination: string | null;

  /** Classified navigation type. */
  type: NavigationType;

  /** Whether navigation opens a new browsing context. */
  opensNewContext: boolean;

  /** Whether the destination is same-origin. */
  sameOrigin: boolean | null;

  /** Link target, if present. */
  target: string | null;

  /** Whether the link indicates a download. */
  download: boolean;
}

export type InteractionCapability =
  | "click"
  | "submit"
  | "type"
  | "select"
  | "check"
  | "focus"
  | "hover"
  | "scroll"
  | "drag"
  | "keyboard"
  | "navigate";

export interface ElementInteractionCapabilities {
  /** Capabilities inferred from the element's DOM semantics. */
  available: InteractionCapability[];

  /**
   * These are potential capabilities, not proof that an interaction
   * succeeds. Successful behavior must be observed separately.
   */
  source: "dom-semantics" | "observed";
}

// ============================================================
// 9. RAW ELEMENT REPRESENTATION
// ============================================================

export interface RawElement {
  identity: ElementIdentity;

  accessibility: ElementAccessibility;

  state: ElementState;

  visibility: ElementVisibility;

  geometry: ElementGeometry | null;

  identification: ElementIdentification;

  navigation: ElementNavigation | null;

  interaction: ElementInteractionCapabilities;

  attributes: DOMAttributes;

  /**
   * Short, sanitized text representation.
   *
   * Must not include user-entered values from inputs,
   * textareas, editable fields, or password fields.
   */
  text: string | null;

  /** Heading level when the element is a heading. */
  headingLevel: number | null;

  /** Landmark type, if applicable. */
  landmark:
    | "banner"
    | "main"
    | "navigation"
    | "complementary"
    | "contentinfo"
    | "search"
    | "form"
    | "region"
    | null;

  /** Whether the element belongs to an open shadow root. */
  shadowRoot: boolean;

  /** Host element ID when inside a shadow root. */
  shadowHostId: ElementId | null;

  /** Whether the element belongs to an iframe. */
  insideFrame: boolean;
}

// ============================================================
// 10. FORM REPRESENTATION
// ============================================================

export type FormControlType =
  | "text"
  | "search"
  | "email"
  | "password"
  | "number"
  | "tel"
  | "url"
  | "date"
  | "time"
  | "datetime-local"
  | "month"
  | "week"
  | "color"
  | "range"
  | "checkbox"
  | "radio"
  | "file"
  | "hidden"
  | "submit"
  | "reset"
  | "button"
  | "textarea"
  | "select"
  | "unknown";

export interface FormConstraints {
  required: boolean;

  minLength: number | null;
  maxLength: number | null;

  min: string | null;
  max: string | null;
  step: string | null;

  pattern: string | null;

  multiple: boolean;

  /**
   * Whether the browser currently considers the field invalid.
   * Do not store validation messages if they contain user data.
   */
  invalid: boolean;
}

export interface FormField {
  elementId: ElementId;

  name: string | null;

  type: FormControlType;

  label: string | null;

  placeholder: string | null;

  autocomplete: string | null;

  required: boolean;

  disabled: boolean;

  readonly: boolean;

  constraints: FormConstraints;

  /** IDs of associated description elements. */
  descriptionIds: ElementId[];

  /** IDs of associated error elements. */
  errorIds: ElementId[];

  /**
   * Whether the field contains a value.
   *
   * This is intentionally a boolean only.
   * The actual value must NEVER be captured.
   */
  hasValue: boolean | null;
}

export interface FormRepresentation {
  formId: FormId;

  elementId: ElementId;

  name: string | null;

  accessibleName: string | null;

  method: string;

  action: string | null;

  encodingType: string | null;

  fields: FormField[];

  submitElementIds: ElementId[];

  fieldCount: number;

  requiredFieldCount: number;

  hasValidationErrors: boolean;
}

// ============================================================
// 11. PAGE COVERAGE AND INSPECTION DIAGNOSTICS
// ============================================================

export interface InspectionCoverage {
  /** Number of DOM elements examined. */
  totalDOMElements: number;

  /** Number of elements included in the snapshot. */
  capturedElements: number;

  /** Number of interactive elements discovered. */
  interactiveElements: number;

  /** Number of forms discovered. */
  forms: number;

  /** Number of headings discovered. */
  headings: number;

  /** Number of landmarks discovered. */
  landmarks: number;

  /** Number of iframes discovered. */
  frames: number;

  /** Number of same-origin frames inspected. */
  inspectedFrames: number;

  /** Number of open shadow roots inspected. */
  inspectedShadowRoots: number;

  /** Whether any closed shadow roots were detected or suspected. */
  closedShadowRootsDetected: boolean;

  /** Whether inspection was truncated due to configured limits. */
  truncated: boolean;

  /** Reasons for incomplete inspection. */
  limitations: string[];
}

export interface InspectionError {
  module: string;

  message: string;

  severity: "info" | "warning" | "error";

  elementId?: ElementId;

  timestamp: ISODateString;
}

export interface PageSnapshot {
  schemaVersion: BoetheiaSchemaVersion;

  snapshotId: string;

  metadata: PageMetadata;

  elements: RawElement[];

  forms: FormRepresentation[];

  coverage: InspectionCoverage;

  errors: InspectionError[];
}

// ============================================================
// 12. STRUCTURAL MODEL
// ============================================================

export type StructuralNodeType =
  | "document"
  | "landmark"
  | "section"
  | "article"
  | "heading"
  | "paragraph"
  | "list"
  | "list-item"
  | "table"
  | "form"
  | "navigation"
  | "content"
  | "interactive-group"
  | "generic";

export interface StructuralNode {
  id: SectionId;

  type: StructuralNodeType;

  /** Associated raw DOM element. */
  elementId: ElementId | null;

  /** Human-readable structural label. */
  label: string | null;

  /** Heading level when applicable. */
  headingLevel: number | null;

  /** Parent structural node. */
  parentId: SectionId | null;

  /** Child structural nodes. */
  children: StructuralNode[];

  /** Raw elements directly associated with this node. */
  elementIds: ElementId[];

  /** Position in document reading order. */
  order: number;
}

export interface HeadingEntry {
  elementId: ElementId;

  level: number;

  text: string;

  order: number;

  sectionId: SectionId | null;
}

export interface ReadingOrderEntry {
  elementId: ElementId;

  order: number;

  role: SemanticRole;

  text: string | null;
}

export interface PageStructure {
  root: StructuralNode;

  headings: HeadingEntry[];

  readingOrder: ReadingOrderEntry[];

  landmarkIds: ElementId[];

  sectionIds: SectionId[];
}

// ============================================================
// 13. OBSERVED BEHAVIOR
// ============================================================

export type ObservedEventType =
  | "click"
  | "submit"
  | "change"
  | "input"
  | "focus"
  | "blur"
  | "keydown"
  | "keyup";

export interface ObservedElementState {
  disabled?: boolean;

  checked?: boolean;

  selected?: boolean;

  expanded?: boolean;

  pressed?: boolean;

  focused?: boolean;
}

export interface InteractionOutcome {
  /** Whether the page URL changed. */
  urlChanged: boolean;

  /** Whether the document title changed. */
  titleChanged: boolean;

  /** Sanitized URL after the interaction. */
  resultingUrl?: string;

  /** Document title after the interaction. */
  resultingTitle?: string;

  /** Whether the element was removed from the DOM. */
  elementRemoved?: boolean;

  /** Whether a relevant state change was observed. */
  stateChanged?: boolean;
}

export interface ObservedInteraction {
  interactionId: InteractionId;

  eventType: ObservedEventType;

  elementId: ElementId | null;

  frameId: FrameId;

  timestamp: ISODateString;

  /** State immediately before the interaction. */
  before: ObservedElementState | null;

  /** State immediately after the interaction. */
  after: ObservedElementState | null;

  /** Observable outcome, if any. */
  outcome: InteractionOutcome | null;
}

export interface BehaviorModel {
  /** Whether observation is currently active. */
  observing: boolean;

  /** When behavior observation started. */
  startedAt: ISODateString | null;

  /** When behavior observation ended. */
  stoppedAt: ISODateString | null;

  /** Recorded interactions. */
  interactions: ObservedInteraction[];

  /** Number of recorded interactions. */
  interactionCount: number;

  /** Whether any events were dropped due to configured limits. */
  truncated: boolean;
}

// ============================================================
// 14. AI-GENERATED SEMANTIC MODEL
// ============================================================

export type SemanticEntityType =
  | "navigation"
  | "search"
  | "authentication"
  | "account-management"
  | "product"
  | "product-list"
  | "shopping-cart"
  | "checkout"
  | "payment"
  | "form"
  | "filter"
  | "sorting"
  | "pagination"
  | "content"
  | "dashboard"
  | "settings"
  | "modal"
  | "unknown";

export interface SemanticEntity {
  id: string;

  type: SemanticEntityType;

  label: string;

  description: string;

  /** Related DOM elements. */
  elementIds: ElementId[];

  /** Supporting evidence. */
  evidence: Evidence[];

  confidence: Confidence;
}

export interface SemanticRelationship {
  sourceId: string;

  targetId: string;

  relation:
    | "contains"
    | "controls"
    | "navigates-to"
    | "filters"
    | "submits-to"
    | "depends-on"
    | "related-to"
    | "unknown";

  evidence: Evidence[];

  confidence: Confidence;
}

export interface PageSemantics {
  /** Whether this model has been generated by an AI system. */
  generated: boolean;

  /** AI model identifier, if available. */
  model: string | null;

  /** When semantic analysis was performed. */
  generatedAt: ISODateString | null;

  /** High-level description of the website/page. */
  pagePurpose: string | null;

  /** Main purpose of the page. */
  primaryTask: string | null;

  /** Semantic entities discovered by AI. */
  entities: SemanticEntity[];

  /** Relationships between semantic entities. */
  relationships: SemanticRelationship[];

  /** Important observations or uncertainties. */
  notes: string[];

  /** Confidence in the overall semantic model. */
  confidence: Confidence | null;
}

// ============================================================
// 15. COMPLETE BOĒTHEIA DOCUMENT
// ============================================================

export interface BoetheiaDocument {
  schemaVersion: BoetheiaSchemaVersion;

  snapshot: PageSnapshot;

  structure: PageStructure;

  behavior: BehaviorModel;

  /**
   * AI-generated information.
   *
   * Null until a semantic analysis step has been performed.
   */
  semantics: PageSemantics | null;
}

// ============================================================
// 16. INSPECTION CONFIGURATION
// ============================================================

export interface InspectionOptions {
  /** Maximum number of DOM elements to capture. */
  maxElements?: number;

  /** Maximum text length for an individual element. */
  maxTextLength?: number;

  /** Whether to inspect hidden elements. */
  includeHidden?: boolean;

  /** Whether to inspect same-origin iframes. */
  inspectFrames?: boolean;

  /** Whether to inspect open shadow roots. */
  inspectShadowDOM?: boolean;

  /** Whether to capture geometry. */
  captureGeometry?: boolean;

  /** Whether to generate alternative locators. */
  generateLocators?: boolean;

  /** Whether to inspect forms. */
  inspectForms?: boolean;

  /** Whether to include generic structural elements. */
  includeStructuralElements?: boolean;

  /** Whether to include non-interactive content. */
  includeContent?: boolean;
}

// ============================================================
// 17. LLM CONTEXT
// ============================================================

export interface LLMContextOptions {
  /** Maximum serialized context size in characters. */
  maxCharacters?: number;

  /** Maximum number of elements to include. */
  maxElements?: number;

  /** Whether to include structural information. */
  includeStructure?: boolean;

  /** Whether to include observed interactions. */
  includeBehavior?: boolean;

  /** Whether to include AI semantic information. */
  includeSemantics?: boolean;

  /** Whether to include element geometry. */
  includeGeometry?: boolean;
}

export interface LLMContext {
  schemaVersion: BoetheiaSchemaVersion;

  snapshotId: string;

  page: {
    title: string;
    url: string;
    origin: string;
  };

  /** User's requested goal, if supplied. */
  userGoal: string | null;

  /** Relevant page elements. */
  elements: RawElement[];

  /** Optional structural representation. */
  structure?: PageStructure;

  /** Optional observed behavior. */
  behavior?: BehaviorModel;

  /** Optional AI-generated semantics. */
  semantics?: PageSemantics | null;

  /** Explicit limitations and missing information. */
  limitations: string[];

  /** Instructions to the consuming AI model. */
  instructions: string[];
}

// ============================================================
// 18. MESSAGING TYPES
// ============================================================

export type BoetheiaMessageType =
  | "INSPECT_PAGE"
  | "INSPECTION_RESULT"
  | "INSPECTION_ERROR"
  | "START_OBSERVATION"
  | "STOP_OBSERVATION"
  | "GET_PAGE_SNAPSHOT"
  | "PAGE_SNAPSHOT_UPDATED"
  | "BUILD_LLM_CONTEXT";

export interface BoetheiaMessage<T = unknown> {
  type: BoetheiaMessageType;

  requestId: string;

  timestamp: ISODateString;

  payload: T;
}

export interface BoetheiaMessageResponse<T = unknown> {
  requestId: string;

  success: boolean;

  data?: T;

  error?: {
    code: string;
    message: string;
  };
}

// ============================================================
// 19. STORAGE TYPES
// ============================================================

export interface StoredPageSnapshot {
  snapshotId: string;

  url: string;

  hostname: string;

  title: string;

  capturedAt: ISODateString;

  schemaVersion: BoetheiaSchemaVersion;

  document: BoetheiaDocument;
}

// ============================================================
// 20. TYPE GUARDS
// ============================================================

export function isBoetheiaDocument(
  value: unknown,
): value is BoetheiaDocument {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Partial<BoetheiaDocument>;

  return (
    candidate.schemaVersion === BOETHEIA_SCHEMA_VERSION &&
    typeof candidate.snapshot === "object" &&
    candidate.snapshot !== null &&
    typeof candidate.structure === "object" &&
    candidate.structure !== null &&
    typeof candidate.behavior === "object" &&
    candidate.behavior !== null
  );
}

/**
 * LAYER 1 — RAW EXTRACTION
 *
 * Only facts that were directly observed in the rendered DOM live here.
 * Nothing in this file may describe what an element is *for*, what will happen
 * when it is used, or which section it "really" belongs to. Those belong to
 * later layers:
 *
 *   raw         (this file)      observed DOM facts            written by src/content/*
 *   structure   (structure.ts)   deterministic derivation      written by src/structure/*
 *   behavior    (behavior.ts)    declared + observed behavior  written by src/behavior/* and the recorder
 *   enrichment  (enrichment.ts)  AI interpretation             written ONLY by an AI / human, never the inspector
 *
 * Privacy: no field here can hold a value the user typed, a selected option, or
 * the text of an input/textarea. `checked` is null unless the capture was
 * explicitly asked to include control state.
 */

export const SCHEMA_VERSION = '3.0' as const;
export const EXTRACTOR_VERSION = '3.0.0';

// ---------------------------------------------------------------- vocabulary

export type NameSource =
  | 'aria-labelledby'
  | 'aria-label'
  | 'label'
  | 'alt'
  | 'value'
  | 'caption'
  | 'legend'
  | 'content'
  | 'title'
  | 'placeholder'
  | 'none';

export type DescriptionSource = 'aria-describedby' | 'title';

export type ElementKind =
  | 'landmark'
  | 'heading'
  | 'link'
  | 'button'
  | 'form-control'
  | 'form'
  | 'widget'
  | 'dialog'
  | 'container'
  | 'frame';

export const ELEMENT_KINDS: readonly ElementKind[] = [
  'landmark',
  'heading',
  'link',
  'button',
  'form-control',
  'form',
  'widget',
  'dialog',
  'container',
  'frame',
];

/**
 * 'visible'  rendered and not wholly clipped by an overflow ancestor.
 * 'clipped'  rendered, but a clipping ancestor hides all of it (collapsed menu,
 *            off-screen carousel slide, scrolled-away list item).
 * Elements that are display:none / hidden / aria-hidden / inert are NOT emitted.
 */
export type VisibilityState = 'visible' | 'clipped';

export type LinkDestination =
  | 'internal'
  | 'external'
  | 'same-page'
  | 'mailto'
  | 'tel'
  | 'script'
  | 'unsupported'
  | 'none';

export type ScriptName = 'latin' | 'devanagari' | 'arabic' | 'cyrillic' | 'cjk' | 'other';

// ------------------------------------------------------------ shared pieces

export interface DocumentBox {
  /** Document coordinates (scroll-independent), CSS pixels, rounded. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Geometry {
  box: DocumentBox;
  visibility: VisibilityState;
  /** True only if the visible (unclipped) part intersects the viewport at capture time. */
  inViewport: boolean;
}

/**
 * Ways to find the element again, strongest first. None is a guarantee:
 *  1. the element `id` via the in-page registry: valid while the document lives
 *  2. `locator.selector`: id-anchored CSS path, valid until the DOM shape changes
 *  3. `locator.fingerprint`: hash of role|name|href, survives re-renders
 */
export interface Locator {
  selector: string;
  domId: string | null;
  /** True when the path is relative to an open shadow root, not the document. */
  inShadowRoot: boolean;
  fingerprint: string;
}

export interface ElementRef {
  /** Ids are only meaningful within the document that issued them. */
  documentId: string;
  id: string;
  selector: string;
  fingerprint: string;
  role: string;
  name: string;
}

export type ResolveMethod = 'registry' | 'selector' | 'fingerprint';

export interface AccessibleName {
  text: string;
  source: NameSource;
  /** True when `text` was cut at the configured maximum (ends with "…"). */
  truncated: boolean;
}

export interface AccessibleDescription {
  text: string;
  source: DescriptionSource;
  truncated: boolean;
}

export interface ElementStates {
  disabled: boolean;
  expanded: boolean | null;
  /** Only populated for role=tab (a UI state, not user input). */
  selected: boolean | null;
  pressed: boolean | 'mixed' | null;
  /** null unless CaptureOptions.includeControlState is true. */
  checked: boolean | 'mixed' | null;
  /** aria-current value ("page", "step", "true" ...) or null. */
  current: string | null;
  required: boolean;
  readOnly: boolean;
  /** aria-invalid as authored by the site. The browser's own :invalid is never read. */
  invalid: boolean;
  busy: boolean;
  /** aria-haspopup value ("menu", "dialog", "true" ...) or null. */
  hasPopup: string | null;
  focused: boolean;
}

export interface ElementRelations {
  /** Raw DOM ids listed in aria-controls. */
  controlsDomIds: string[];
  /** The subset of those that resolved to captured elements. */
  controls: string[];
}

export interface ContentHints {
  hasText: boolean;
  hasImage: boolean;
  hasSvg: boolean;
}

export interface ValidationRules {
  pattern: string | null;
  minLength: number | null;
  maxLength: number | null;
  min: string | null;
  max: string | null;
  step: string | null;
  multiple: boolean;
  accept: string | null;
}

// ------------------------------------------------------------------ elements

export interface RawElementBase {
  /** Stable for the lifetime of the document ("e12"); the ONLY id other layers may cite. */
  id: string;
  /** Index in document order among captured elements. */
  order: number;
  /** Nearest captured ancestor in the composed tree (crosses open shadow roots). */
  parentId: string | null;
  /** Number of captured ancestors. */
  depth: number;
  tag: string;
  role: string;
  roleSource: 'explicit' | 'implicit';
  locator: Locator;
  geometry: Geometry;
  states: ElementStates;
  relations: ElementRelations;
  name: AccessibleName;
  description: AccessibleDescription | null;
}

export interface RawLandmark extends RawElementBase {
  kind: 'landmark';
}

export interface RawHeading extends RawElementBase {
  kind: 'heading';
  level: number;
}

export interface RawLink extends RawElementBase {
  kind: 'link';
  /** Sanitised absolute URL, or null when there is none / it is not safe to keep. */
  href: string | null;
  destination: LinkDestination;
  /** Lower-case extension for downloadable files ("pdf", "docx"...), else null. */
  fileType: string | null;
  target: string | null;
  rel: string | null;
  download: boolean;
  contains: ContentHints;
}

export interface RawButton extends RawElementBase {
  kind: 'button';
  /**
   * Effective type: a <button type=submit> that has no form owner is reported as
   * "button", because it submits nothing.
   */
  type: string | null;
  formId: string | null;
  contains: ContentHints;
}

export interface RawFormControl extends RawElementBase {
  kind: 'form-control';
  /** True for <input>/<select>/<textarea>; false for ARIA/custom widgets. */
  native: boolean;
  inputType: string | null;
  formId: string | null;
  placeholder: string | null;
  autocomplete: string | null;
  validation: ValidationRules;
  /** fieldset legend / role=group name for radios and checkboxes. */
  groupName: string | null;
  /** Number of <option>s / datalist entries. The options themselves are NOT captured. */
  optionCount: number | null;
  /**
   * True when `name` comes from aria-labelledby on a custom widget. Such targets
   * are often the widget's *current value* (select2, MUI Select...), so consumers
   * must treat the name as possibly containing user-selected text.
   */
  nameMayReflectValue: boolean;
}

/** tab, menuitem, menuitemcheckbox, menuitemradio */
export interface RawWidget extends RawElementBase {
  kind: 'widget';
}

export interface RawDialog extends RawElementBase {
  kind: 'dialog';
  modal: boolean;
}

export interface RawForm extends RawElementBase {
  kind: 'form';
  /** Sanitised absolute action URL. Read from the attribute, not form.action (DOM clobbering). */
  action: string | null;
  method: 'get' | 'post' | 'dialog';
  noValidate: boolean;
  /** Captured form-controls owned by this form (native `form` owner, else DOM containment). */
  fieldIds: string[];
  /** Captured buttons that submit this form. */
  submitIds: string[];
}

export type ContainerRole =
  | 'list'
  | 'table'
  | 'grid'
  | 'group'
  | 'radiogroup'
  | 'tablist'
  | 'tabpanel'
  | 'menu'
  | 'menubar'
  | 'toolbar'
  | 'tree'
  | 'article'
  | 'figure'
  | 'alert'
  | 'status'
  | 'log';

export interface RawContainer extends RawElementBase {
  kind: 'container';
  /** Direct list items (list/menu/tablist...), else null. */
  itemCount: number | null;
  /** Tables only. Column headers are captured; cell contents never are. */
  table: { rowCount: number; columnCount: number; columnHeaders: string[] } | null;
  /** aria-live politeness for alert/status/log regions. Their text is never captured. */
  live: 'polite' | 'assertive' | null;
}

export interface RawFrame extends RawElementBase {
  kind: 'frame';
  src: string | null;
  title: string | null;
  /** True when the frame's document is same-origin and readable. Frames are never inspected. */
  accessible: boolean;
}

export type RawElement =
  | RawLandmark
  | RawHeading
  | RawLink
  | RawButton
  | RawFormControl
  | RawWidget
  | RawDialog
  | RawForm
  | RawContainer
  | RawFrame;

// ----------------------------------------------------------- page-level data

export interface ViewportInfo {
  width: number;
  height: number;
  scrollX: number;
  scrollY: number;
  documentWidth: number;
  documentHeight: number;
  devicePixelRatio: number;
}

export interface RawPageInfo {
  title: string;
  /** Sanitised. */
  url: string;
  origin: string;
  pathname: string;
  /** The <html lang> the site declares. Often wrong; compare with dominantScript. */
  lang: string | null;
  dir: string | null;
  description: string | null;
  readyState: 'loading' | 'interactive' | 'complete';
  visibilityState: 'visible' | 'hidden';
  /** Script most used by captured names. A script, not a language. */
  dominantScript: ScriptName | null;
  canonicalUrl: string | null;
  /** <link rel=next|prev|canonical> from the document head. */
  relLinks: Array<{ rel: 'next' | 'prev' | 'canonical'; href: string }>;
  /** Id of the captured element holding focus, if any. */
  focusedElementId: string | null;
}

export interface KindCoverage {
  discovered: number;
  extracted: number;
  limit: number;
  truncated: boolean;
  reason: 'none' | 'item-limit' | 'time-limit' | 'error';
}

/** Things the extractor knows it cannot see, listed so nobody assumes otherwise. */
export type KnownLimitation =
  | 'closed-shadow-roots'
  | 'iframe-contents'
  | 'canvas-and-media-content'
  | 'css-generated-content'
  | 'non-semantic-click-targets'
  | 'nested-scroll-containers'
  | 'display-none-content'
  | 'page-text-not-captured';

export const KNOWN_LIMITATIONS: readonly KnownLimitation[] = [
  'closed-shadow-roots',
  'iframe-contents',
  'canvas-and-media-content',
  'css-generated-content',
  'non-semantic-click-targets',
  'nested-scroll-containers',
  'display-none-content',
  'page-text-not-captured',
];

export interface Coverage {
  byKind: Record<ElementKind, KindCoverage>;
  domNodesVisited: number;
  excluded: { hiddenSubtrees: number; notRendered: number };
  frames: { found: number; inspected: number };
  openShadowRoots: number;
  durationMs: number;
  limitations: KnownLimitation[];
}

export type DiagnosticCode =
  | 'names-truncated'
  | 'url-params-redacted'
  | 'time-limit'
  | 'element-errors'
  | 'visibility-fallback'
  | 'frames-not-inspected';

export interface Diagnostic {
  code: DiagnosticCode;
  count: number;
  message: string;
}

export interface RawSnapshot {
  schemaVersion: typeof SCHEMA_VERSION;
  layer: 'raw';
  /** `documentId` changes on every page load; ids are only comparable within one. */
  session: { documentId: string; sequence: number };
  capturedAt: string;
  extractor: { name: 'boetheia-inspector'; version: string };
  page: RawPageInfo;
  viewport: ViewportInfo;
  /** Document order. Parent/child links are by `parentId`. */
  elements: RawElement[];
  coverage: Coverage;
  diagnostics: Diagnostic[];
}

// ------------------------------------------------------------------- helpers

export function isKind<K extends ElementKind>(
  element: RawElement,
  kind: K,
): element is Extract<RawElement, { kind: K }> {
  return element.kind === kind;
}

/* =========================================================
   Boētheia — Core Types
   Version: 2.0.0
   ========================================================= */

/* =========================
   Shared / Primitive Types
   ========================= */

export type NameSource =
  | 'aria-labelledby'
  | 'aria-label'
  | 'label'
  | 'alt'
  | 'value'
  | 'text'
  | 'title'
  | 'placeholder'
  | 'unknown';

export type ElementKind =
  | 'heading'
  | 'landmark'
  | 'link'
  | 'button'
  | 'form-control';

export type CollectionKind =
  | 'headings'
  | 'landmarks'
  | 'links'
  | 'buttons'
  | 'formControls'
  | 'forms';

export type VisibilityState =
  | 'visible'
  | 'hidden'
  | 'not-rendered'
  | 'unknown';

export type EvidenceOrigin =
  | 'observed'
  | 'inferred';

export type ConfidenceLevel =
  | 'high'
  | 'medium'
  | 'low';

/* =========================
   Element Identification
   ========================= */

export interface ElementLocator {
  tag: string;
  domId: string | null;
  cssSelectorHint: string | null;
  domPathHint: string | null;
}

export interface ElementBase {
  elementId: string;
  locator: ElementLocator;
  landmarkId: string | null;
  visibility: VisibilityState;
  inViewport: boolean;
}

/* =========================
   Extracted Element Types
   ========================= */

export interface HeadingInfo extends ElementBase {
  kind: 'heading';
  level: number;
  name: string;
  nameSource: NameSource;
}

export interface LandmarkInfo extends ElementBase {
  kind: 'landmark';
  role: string;
  name: string;
  nameSource: NameSource;
}

export interface LinkInfo extends ElementBase {
  kind: 'link';
  role: 'link';
  name: string;
  nameSource: NameSource;
  href: string | null;
  external: boolean;
  target: string | null;
  rel: string | null;
}

export interface ButtonInfo extends ElementBase {
  kind: 'button';
  role: string;
  name: string;
  nameSource: NameSource;
  tag: string;
  type: string | null;
  disabled: boolean;
  expanded: boolean | null;
}

export interface FormControlInfo extends ElementBase {
  kind: 'form-control';
  role: string;
  tag: string;
  inputType: string | null;
  name: string;
  nameSource: NameSource;
  required: boolean;
  disabled: boolean;
  readOnly: boolean;
  placeholder: string | null;
  autocomplete: string | null;
}

/* =========================
   Extracted Element Union
   ========================= */

export type ExtractedElement =
  | HeadingInfo
  | LandmarkInfo
  | LinkInfo
  | ButtonInfo
  | FormControlInfo;

/* =========================
   Raw Form Information
   ========================= */

export interface RawFormInfo {
  formId: string;
  elementId: string;
  name: string | null;
  action: string | null;
  method: string;
  controlIds: string[];
  submitButtonIds: string[];
}

/* =========================
   Page Metadata
   ========================= */

export interface PageMetadata {
  title: string;
  url: string;
  origin: string;
  pathname: string;
  lang: string | null;
  description: string | null;
}

/* =========================
   Extraction Coverage
   ========================= */

export interface CollectionCoverage {
  discovered: number;
  extracted: number;
  limit: number;
  truncated: boolean;
  reason: 'item-limit' | 'time-limit' | 'error' | 'none';
}

/* =========================
   Raw Page Snapshot
   ========================= */

export interface PageSnapshot {
  schemaVersion: '2.0';
  capturedAt: string;
  extractorVersion: string;

  page: PageMetadata;

  headings: HeadingInfo[];
  landmarks: LandmarkInfo[];
  links: LinkInfo[];
  buttons: ButtonInfo[];
  formControls: FormControlInfo[];
  forms: RawFormInfo[];

  coverage: Partial<Record<CollectionKind, CollectionCoverage>>;
}

/* =========================
   Structural Model
   ========================= */

export interface ElementReference {
  elementId: string;
  kind: ElementKind;
}

export interface SectionInfo {
  sectionId: string;
  name: string;
  role: string | null;
  landmarkId: string | null;
  parentSectionId: string | null;
  children: SectionInfo[];
  elements: ElementReference[];
}

export interface StructuralModel {
  root: SectionInfo;
  elementIndex: Record<string, ElementReference>;
}

/* =========================
   Behavioral Model
   ========================= */

export interface FormInfo {
  formId: string;
  name: string | null;
  action: string | null;
  method: string;
  controlIds: string[];
  submitButtonIds: string[];
}

export type InteractionKind =
  | 'navigate'
  | 'submit'
  | 'toggle'
  | 'expand'
  | 'collapse'
  | 'select'
  | 'input'
  | 'download'
  | 'unknown';

export type InteractionKnowledge =
  | 'observed'
  | 'inferred';

export interface InteractionEvidence {
  origin: EvidenceOrigin;
  description: string;
  sourceElementIds: string[];
}

export interface InteractionInfo {
  interactionId: string;
  elementId: string;
  kind: InteractionKind;
  knowledge: InteractionKnowledge;
  confidence: ConfidenceLevel;
  description: string;
  evidence: InteractionEvidence[];
}

export interface BehavioralModel {
  forms: FormInfo[];
  interactions: InteractionInfo[];
}

/* =========================
   Semantic Model
   ========================= */

export interface SemanticDescription {
  summary: string;
  purpose: string | null;
  confidence: ConfidenceLevel;
  source: 'ai' | 'rule-based';
}

export interface SemanticSection {
  sectionId: string;
  description: SemanticDescription;
  children: SemanticSection[];
}

export interface SemanticModel {
  pageDescription: SemanticDescription | null;
  sections: SemanticSection[];
}

/* =========================
   Final Boētheia Document
   ========================= */

export interface BoetheiaDocument {
  snapshot: PageSnapshot;
  structure: StructuralModel;
  behavior: BehavioralModel;
  semantics: SemanticModel | null;
}

/* =========================
   LLM Context
   ========================= */

export interface LLMContext {
  systemContext: string;
  pageContext: string;
  availableActions: InteractionInfo[];
}

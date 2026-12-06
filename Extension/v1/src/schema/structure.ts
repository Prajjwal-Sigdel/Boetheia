/**
 * LAYER 2 — STRUCTURAL MODEL
 *
 * Deterministically derived from the raw snapshot (document order, parent
 * links, heading levels, roles). Same input, same output, no guessing about
 * purpose. Written by src/structure/*, never by the inspector.
 */
import type { LinkDestination, RawPageInfo } from './raw.js';

export interface SourceRef {
  documentId: string;
  sequence: number;
  capturedAt: string;
}

export type SectionKind = 'page' | 'landmark' | 'dialog' | 'heading';

export interface Section {
  id: string;
  kind: SectionKind;
  /** Heading / landmark name, or "[role]" for an unnamed landmark. */
  title: string;
  /** Heading level for kind=heading. */
  level: number | null;
  /** The heading element that titles this section. */
  headingId: string | null;
  /** The landmark / dialog element that scopes this section. */
  scopeElementId: string | null;
  parentId: string | null;
  childIds: string[];
  /** Non-heading captured elements that belong directly to this section. */
  elementIds: string[];
  firstOrder: number;
}

export interface ElementContext {
  sectionId: string | null;
  /** Section titles from the page root down to this element's section. */
  sectionPath: string[];
  /** Nearest landmark ancestor (DOM containment). */
  landmarkId: string | null;
  dialogId: string | null;
  formId: string | null;
  /** Nearest container ancestor (list, table, group...). */
  containerId: string | null;
}

export interface NavigationRegion {
  /** The landmark element id. */
  landmarkId: string;
  name: string;
  linkIds: string[];
}

export interface LinkList {
  containerId: string;
  linkIds: string[];
  itemCount: number;
}

export interface Breadcrumb {
  landmarkId: string;
  linkIds: string[];
  /** The link carrying aria-current, if any. */
  currentLinkId: string | null;
}

export interface LinkTarget {
  href: string;
  destination: LinkDestination;
  fileType: string | null;
  linkIds: string[];
  /** Up to three distinct labels used for this target. */
  labels: string[];
}

export interface NavigationModel {
  currentUrl: string;
  navigationRegions: NavigationRegion[];
  /** Lists made mostly of links. A structural fact, not a claim that it is a menu. */
  linkLists: LinkList[];
  /** Only when the site labels a navigation landmark as breadcrumbs. */
  breadcrumb: Breadcrumb | null;
  /** Same-page anchor links among the first captured elements (skip links and the like). */
  earlyAnchorLinkIds: string[];
  /** Unique link destinations with the links that lead there. */
  targets: LinkTarget[];
  relLinks: RawPageInfo['relLinks'];
}

export interface StructureModel {
  schemaVersion: '3.0';
  layer: 'structure';
  derivedFrom: SourceRef;
  /** DOM containment among captured elements. */
  containment: { roots: string[]; children: Record<string, string[]> };
  /** Heading/landmark outline. sections[0] is the page root. */
  sections: Section[];
  elementContext: Record<string, ElementContext>;
  navigation: NavigationModel;
}

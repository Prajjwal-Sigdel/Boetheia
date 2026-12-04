/**
 * STRUCTURAL MODELING — derives containment, an outline of sections and per-
 * element context from a RawSnapshot. Deterministic and side-effect free:
 * it only re-arranges observed facts (parent links, document order, heading
 * levels, landmark roles). It does not decide what anything is for.
 */
import type { RawElement, RawSnapshot } from '../schema/raw.js';
import type { ElementContext, Section, StructureModel } from '../schema/structure.js';
import { buildNavigation } from './navigation.js';

interface ScopeState {
  scopeSectionId: string;
  stack: Array<{ level: number; sectionId: string }>;
}

export function buildStructure(raw: RawSnapshot): StructureModel {
  const byId = new Map<string, RawElement>();
  for (const element of raw.elements) byId.set(element.id, element);

  // --- containment ---------------------------------------------------------
  const children: Record<string, string[]> = {};
  const roots: string[] = [];
  for (const element of raw.elements) {
    if (element.parentId && byId.has(element.parentId)) {
      (children[element.parentId] ??= []).push(element.id);
    } else {
      roots.push(element.id);
    }
  }

  // --- per-element context inherited down the parent chain ----------------
  const context: Record<string, ElementContext> = {};
  for (const element of raw.elements) {
    const parent = element.parentId ? byId.get(element.parentId) : undefined;
    const inherited = parent ? context[parent.id] : undefined;
    context[element.id] = {
      sectionId: null,
      sectionPath: [],
      landmarkId: parent?.kind === 'landmark' ? parent.id : (inherited?.landmarkId ?? null),
      dialogId: parent?.kind === 'dialog' ? parent.id : (inherited?.dialogId ?? null),
      formId: parent?.kind === 'form' ? parent.id : (inherited?.formId ?? null),
      containerId: parent?.kind === 'container' ? parent.id : (inherited?.containerId ?? null),
    };
  }

  // --- outline -------------------------------------------------------------
  const sections: Section[] = [];
  const sectionById = new Map<string, Section>();
  const newSection = (init: Omit<Section, 'id' | 'childIds' | 'elementIds'>): Section => {
    const section: Section = { ...init, id: `s${sections.length}`, childIds: [], elementIds: [] };
    sections.push(section);
    sectionById.set(section.id, section);
    if (section.parentId) sectionById.get(section.parentId)?.childIds.push(section.id);
    return section;
  };

  const root = newSection({
    kind: 'page',
    title: raw.page.title || '(untitled page)',
    level: null,
    headingId: null,
    scopeElementId: null,
    parentId: null,
    firstOrder: 0,
  });

  // One heading stack per landmark/dialog scope, so a footer heading can never
  // swallow the elements of the main content (and vice versa).
  const scopes = new Map<string, ScopeState>([['', { scopeSectionId: root.id, stack: [] }]]);
  const scopeKeyOf = (id: string): string => context[id]?.dialogId ?? context[id]?.landmarkId ?? '';

  const currentSectionOf = (state: ScopeState): string => state.stack.at(-1)?.sectionId ?? state.scopeSectionId;

  const pathOf = (sectionId: string): string[] => {
    const path: string[] = [];
    let cursor: Section | undefined = sectionById.get(sectionId);
    while (cursor && cursor.kind !== 'page') {
      path.unshift(cursor.title);
      cursor = cursor.parentId ? sectionById.get(cursor.parentId) : undefined;
    }
    return path;
  };

  for (const element of raw.elements) {
    const state = scopes.get(scopeKeyOf(element.id)) ?? (scopes.get('') as ScopeState);
    const ctx = context[element.id] as ElementContext;

    if (element.kind === 'landmark' || element.kind === 'dialog') {
      const scope = newSection({
        kind: element.kind,
        title: element.name.text || `[${element.role}]`,
        level: null,
        headingId: null,
        scopeElementId: element.id,
        // A landmark or dialog is a region of its own, not a subsection of
        // whichever heading happened to precede it, so it hangs off its scope.
        parentId: state.scopeSectionId,
        firstOrder: element.order,
      });
      scopes.set(element.id, { scopeSectionId: scope.id, stack: [] });
      ctx.sectionId = scope.id;
    } else if (element.kind === 'heading') {
      while (state.stack.length > 0 && (state.stack.at(-1)?.level ?? 0) >= element.level) state.stack.pop();
      const section = newSection({
        kind: 'heading',
        title: element.name.text,
        level: element.level,
        headingId: element.id,
        scopeElementId: null,
        parentId: currentSectionOf(state),
        firstOrder: element.order,
      });
      state.stack.push({ level: element.level, sectionId: section.id });
      ctx.sectionId = section.id;
    } else {
      const sectionId = currentSectionOf(state);
      sectionById.get(sectionId)?.elementIds.push(element.id);
      ctx.sectionId = sectionId;
    }
    ctx.sectionPath = pathOf(ctx.sectionId as string);
  }

  return {
    schemaVersion: '3.0',
    layer: 'structure',
    derivedFrom: {
      documentId: raw.session.documentId,
      sequence: raw.session.sequence,
      capturedAt: raw.capturedAt,
    },
    containment: { roots, children },
    sections,
    elementContext: context,
    navigation: buildNavigation(raw, context),
  };
}

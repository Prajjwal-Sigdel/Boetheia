/**
 * Pipeline glue: raw capture -> structure -> behavior -> (later) enrichment.
 * Pure functions, so it runs the same in the popup, a service worker or Node.
 */
import { buildDeclaredBehavior } from './behavior/declared.js';
import type { BehaviorModel, ObservedInteraction } from './schema/behavior.js';
import type { BoetheiaDocument } from './schema/document.js';
import { SCHEMA_VERSION, type RawSnapshot } from './schema/raw.js';
import { buildStructure } from './structure/build-structure.js';

export function buildDocument(raw: RawSnapshot, observed: ObservedInteraction[] = []): BoetheiaDocument {
  const structure = buildStructure(raw);
  const behavior: BehaviorModel = {
    schemaVersion: '3.0',
    layer: 'behavior',
    derivedFrom: structure.derivedFrom,
    declared: buildDeclaredBehavior(raw),
    observed,
  };
  return { schemaVersion: SCHEMA_VERSION, raw, structure, behavior, enrichment: null };
}

/** Same document, newer recorder output. Raw, structure and enrichment are untouched. */
export function withObservations(doc: BoetheiaDocument, observed: ObservedInteraction[]): BoetheiaDocument {
  return { ...doc, behavior: { ...doc.behavior, observed } };
}

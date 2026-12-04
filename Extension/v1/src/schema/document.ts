import type { BehaviorModel } from './behavior.js';
import type { EnrichmentLayer } from './enrichment.js';
import type { RawSnapshot, SCHEMA_VERSION } from './raw.js';
import type { StructureModel } from './structure.js';

/**
 * The complete, layered result. Layers only point backwards:
 * enrichment -> behavior -> structure -> raw.
 */
export interface BoetheiaDocument {
  schemaVersion: typeof SCHEMA_VERSION;
  raw: RawSnapshot;
  structure: StructureModel;
  behavior: BehaviorModel;
  /** null until an AI (or a person) has produced one. */
  enrichment: EnrichmentLayer | null;
}

/** What actually goes to a model. Built from the layers above, after redaction. */
export interface LLMContext {
  /** Bump when the text format changes. */
  format: 'boetheia-context/1';
  text: string;
  /** Every element id the text mentions: the only ids a model may answer with. */
  validElementIds: string[];
  validSectionIds: string[];
  stats: {
    elementsIncluded: number;
    elementsOmitted: number;
    estimatedTokens: number;
  };
}

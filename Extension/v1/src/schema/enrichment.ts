/**
 * LAYER 4 — AI ENRICHMENT
 *
 * Interpretations: what an element is for, what a section is, what a user can
 * accomplish. Everything here is origin "ai-inference" (or "human") and carries
 * a confidence score and the evidence it rests on. The inspector never writes
 * to this layer, and no other layer depends on it, so it can be deleted or
 * regenerated at any time without losing a single observed fact.
 */
import type { SourceRef } from './structure.js';

export type EvidenceKind = 'element' | 'section' | 'attribute' | 'declared' | 'observed';

export interface EvidenceRef {
  kind: EvidenceKind;
  /** An element id (e12), section id (s3), declared id (d_e12) or observation id. */
  id: string;
  /** Optional field the claim rests on, e.g. "name", "href". */
  field?: string;
}

export interface Generator {
  kind: 'llm' | 'heuristic' | 'human';
  model: string | null;
  promptVersion: string;
  generatedAt: string;
}

export interface ElementEnrichment {
  elementId: string;
  /** Short statement of purpose, e.g. "Submits the domain availability search". */
  purpose: string;
  description: string;
  /** 0..1. Below 0.5 consumers should hedge. */
  confidence: number;
  evidence: EvidenceRef[];
}

export interface SectionEnrichment {
  sectionId: string;
  purpose: string;
  confidence: number;
  evidence: EvidenceRef[];
}

export interface UserTask {
  taskId: string;
  /** What a user would say they want, e.g. "check if a domain is available". */
  intent: string;
  description: string;
  /** Elements where the task begins. */
  entryElementIds: string[];
  confidence: number;
  evidence: EvidenceRef[];
}

export interface EnrichmentLayer {
  schemaVersion: '3.0';
  layer: 'enrichment';
  origin: 'ai-inference';
  derivedFrom: SourceRef;
  generator: Generator;
  elements: ElementEnrichment[];
  sections: SectionEnrichment[];
  tasks: UserTask[];
}

// ------------------------------------------------------------ navigation plan

export type PlanAction =
  | 'click'
  | 'type'
  | 'select-option'
  | 'toggle'
  | 'open-menu'
  | 'scroll-to'
  | 'read';

export interface PlanStep {
  step: number;
  action: PlanAction;
  /** Must be an element id that exists in the snapshot the plan was made from. */
  targetId: string;
  /** Plain-language instruction for the user. Never contains a made-up value. */
  instruction: string;
  /** For type / select-option: what the user must supply (never a value). */
  userSupplies: string | null;
  expectedOutcome: string | null;
  confidence: number;
  evidence: EvidenceRef[];
}

export interface NavigationPlan {
  goal: string;
  steps: PlanStep[];
  assumptions: string[];
  /** Things the model could not determine from the context. */
  unresolved: string[];
}

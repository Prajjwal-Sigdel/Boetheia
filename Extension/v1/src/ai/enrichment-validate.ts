/**
 * AI CONTEXT GENERATION (validation) — the guard between a model's JSON and
 * the rest of the system. A model can hallucinate ids, cite evidence that does
 * not exist, or suggest an impossible action; none of that may reach a user.
 *
 *  validateEnrichment   keeps only entries about real elements/sections, drops
 *                       unknown evidence, caps confidence of ungrounded claims
 *  validateNavigationPlan   checks every step against the element it targets
 *                       (is it there, is it usable, does the action fit its
 *                       role, is it reachable) and rejects the whole plan on
 *                       any hard error, so users never get a half-trusted plan
 */
import type { BehaviorModel } from '../schema/behavior.js';
import type {
  ElementEnrichment,
  EnrichmentLayer,
  EvidenceKind,
  EvidenceRef,
  Generator,
  NavigationPlan,
  PlanAction,
  PlanStep,
  SectionEnrichment,
  UserTask,
} from '../schema/enrichment.js';
import type { RawElement, RawSnapshot } from '../schema/raw.js';
import type { StructureModel } from '../schema/structure.js';

export interface ValidationIssue {
  path: string;
  message: string;
  severity: 'error' | 'warning';
}

type Layers = { raw: RawSnapshot; structure: StructureModel; behavior: BehaviorModel };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const asString = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null);
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const EVIDENCE_KINDS: ReadonlySet<string> = new Set<EvidenceKind>(['element', 'section', 'attribute', 'declared', 'observed']);
const PLAN_ACTIONS: ReadonlySet<string> = new Set<PlanAction>([
  'click', 'type', 'select-option', 'toggle', 'open-menu', 'scroll-to', 'read',
]);

function indexLayers(layers: Layers) {
  return {
    elements: new Map(layers.raw.elements.map((element) => [element.id, element])),
    sections: new Set(layers.structure.sections.map((section) => section.id)),
    declared: new Set(layers.behavior.declared.map((entry) => entry.id)),
    observations: new Set(layers.behavior.observed.map((entry) => entry.observationId)),
  };
}

function cleanConfidence(value: unknown, path: string, issues: ValidationIssue[]): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    issues.push({ path, message: 'confidence missing or not a number; set to 0.', severity: 'warning' });
    return 0;
  }
  if (value < 0 || value > 1) {
    issues.push({ path, message: `confidence ${value} outside 0..1; clamped.`, severity: 'warning' });
    return Math.min(1, Math.max(0, value));
  }
  return value;
}

function cleanEvidence(
  value: unknown,
  path: string,
  known: ReturnType<typeof indexLayers>,
  issues: ValidationIssue[],
): EvidenceRef[] {
  const out: EvidenceRef[] = [];
  asArray(value).forEach((entry, index) => {
    const at = `${path}[${index}]`;
    if (!isRecord(entry)) return void issues.push({ path: at, message: 'evidence entry is not an object; dropped.', severity: 'warning' });
    const kind = asString(entry['kind']);
    const id = asString(entry['id']);
    if (!kind || !id || !EVIDENCE_KINDS.has(kind)) {
      return void issues.push({ path: at, message: 'evidence needs a valid kind and id; dropped.', severity: 'warning' });
    }
    const exists =
      kind === 'section' ? known.sections.has(id)
      : kind === 'declared' ? known.declared.has(id)
      : kind === 'observed' ? known.observations.has(id)
      : known.elements.has(id); // element and attribute evidence both cite an element id
    if (!exists) return void issues.push({ path: at, message: `evidence cites unknown ${kind} "${id}"; dropped.`, severity: 'warning' });
    const field = asString(entry['field']);
    out.push({ kind: kind as EvidenceKind, id, ...(field ? { field } : {}) });
  });
  return out;
}

/** Ungrounded claims may not look confident. */
function capIfUngrounded(confidence: number, evidence: EvidenceRef[], path: string, issues: ValidationIssue[]): number {
  if (evidence.length === 0 && confidence > 0.3) {
    issues.push({ path, message: 'no valid evidence; confidence capped at 0.3.', severity: 'warning' });
    return 0.3;
  }
  return confidence;
}

export function validateEnrichment(
  candidate: unknown,
  layers: Layers,
  generator: Generator,
): { layer: EnrichmentLayer | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  if (!isRecord(candidate)) {
    return { layer: null, issues: [{ path: '$', message: 'enrichment is not a JSON object.', severity: 'error' }] };
  }
  const known = indexLayers(layers);

  const elements: ElementEnrichment[] = [];
  asArray(candidate['elements']).forEach((entry, index) => {
    const path = `elements[${index}]`;
    if (!isRecord(entry)) return void issues.push({ path, message: 'not an object; dropped.', severity: 'error' });
    const elementId = asString(entry['elementId']);
    if (!elementId || !known.elements.has(elementId)) {
      return void issues.push({ path, message: `unknown element id "${String(entry['elementId'])}"; dropped.`, severity: 'error' });
    }
    const purpose = asString(entry['purpose']);
    if (!purpose) return void issues.push({ path, message: 'missing purpose; dropped.', severity: 'error' });
    const evidence = cleanEvidence(entry['evidence'], `${path}.evidence`, known, issues);
    const confidence = capIfUngrounded(cleanConfidence(entry['confidence'], `${path}.confidence`, issues), evidence, path, issues);
    elements.push({ elementId, purpose, description: asString(entry['description']) ?? '', confidence, evidence });
  });

  const sections: SectionEnrichment[] = [];
  asArray(candidate['sections']).forEach((entry, index) => {
    const path = `sections[${index}]`;
    if (!isRecord(entry)) return void issues.push({ path, message: 'not an object; dropped.', severity: 'error' });
    const sectionId = asString(entry['sectionId']);
    if (!sectionId || !known.sections.has(sectionId)) {
      return void issues.push({ path, message: `unknown section id "${String(entry['sectionId'])}"; dropped.`, severity: 'error' });
    }
    const purpose = asString(entry['purpose']);
    if (!purpose) return void issues.push({ path, message: 'missing purpose; dropped.', severity: 'error' });
    const evidence = cleanEvidence(entry['evidence'], `${path}.evidence`, known, issues);
    const confidence = capIfUngrounded(cleanConfidence(entry['confidence'], `${path}.confidence`, issues), evidence, path, issues);
    sections.push({ sectionId, purpose, confidence, evidence });
  });

  const tasks: UserTask[] = [];
  asArray(candidate['tasks']).forEach((entry, index) => {
    const path = `tasks[${index}]`;
    if (!isRecord(entry)) return void issues.push({ path, message: 'not an object; dropped.', severity: 'error' });
    const intent = asString(entry['intent']);
    if (!intent) return void issues.push({ path, message: 'missing intent; dropped.', severity: 'error' });
    const entryElementIds = asArray(entry['entryElementIds']).filter(
      (id): id is string => typeof id === 'string' && known.elements.has(id),
    );
    if (entryElementIds.length === 0) {
      return void issues.push({ path, message: 'task has no valid entry element; dropped.', severity: 'error' });
    }
    const evidence = cleanEvidence(entry['evidence'], `${path}.evidence`, known, issues);
    const confidence = capIfUngrounded(cleanConfidence(entry['confidence'], `${path}.confidence`, issues), evidence, path, issues);
    tasks.push({
      taskId: asString(entry['taskId']) ?? `t${index + 1}`,
      intent,
      description: asString(entry['description']) ?? '',
      entryElementIds,
      confidence,
      evidence,
    });
  });

  const layer: EnrichmentLayer = {
    schemaVersion: '3.0',
    layer: 'enrichment',
    origin: 'ai-inference',
    derivedFrom: {
      documentId: layers.raw.session.documentId,
      sequence: layers.raw.session.sequence,
      capturedAt: layers.raw.capturedAt,
    },
    generator,
    elements,
    sections,
    tasks,
  };
  return { layer, issues };
}

// ------------------------------------------------------------- navigation plan

const TEXT_ROLES = new Set(['textbox', 'searchbox', 'spinbutton', 'combobox']);
const CHOICE_ROLES = new Set(['combobox', 'listbox']);
const TOGGLE_ROLES = new Set(['checkbox', 'radio', 'switch', 'menuitemcheckbox', 'menuitemradio']);

function actionFits(action: PlanAction, element: RawElement): string | null {
  const s = element.states;
  switch (action) {
    case 'click':
      return ['link', 'button', 'widget', 'form-control'].includes(element.kind)
        ? null
        : `cannot click a ${element.kind}; target a link, button, tab/menu item or control.`;
    case 'type':
      return element.kind === 'form-control' && TEXT_ROLES.has(element.role) && !s.readOnly
        ? null
        : `cannot type into ${element.kind} with role "${element.role}"${s.readOnly ? ' (read-only)' : ''}.`;
    case 'select-option':
      return element.kind === 'form-control' && CHOICE_ROLES.has(element.role)
        ? null
        : `select-option needs a combobox or listbox, not role "${element.role}".`;
    case 'toggle':
      return TOGGLE_ROLES.has(element.role) || s.pressed !== null || s.expanded !== null
        ? null
        : `"${element.role}" has no toggle or expanded state.`;
    case 'open-menu':
      return s.hasPopup !== null || s.expanded !== null
        ? null
        : 'open-menu needs an element with aria-haspopup or aria-expanded.';
    case 'scroll-to':
    case 'read':
      return null;
  }
}

export function validateNavigationPlan(
  candidate: unknown,
  layers: Layers,
  options: { strict?: boolean } = {},
): { plan: NavigationPlan | null; issues: ValidationIssue[] } {
  const strict = options.strict ?? true;
  const issues: ValidationIssue[] = [];
  if (!isRecord(candidate)) {
    return { plan: null, issues: [{ path: '$', message: 'plan is not a JSON object.', severity: 'error' }] };
  }
  const known = indexLayers(layers);

  const steps: PlanStep[] = [];
  const revealers: string[] = []; // ids already opened / toggled / clicked by earlier steps

  asArray(candidate['steps']).forEach((entry, index) => {
    const path = `steps[${index}]`;
    if (!isRecord(entry)) return void issues.push({ path, message: 'not an object.', severity: 'error' });

    const action = asString(entry['action']);
    if (!action || !PLAN_ACTIONS.has(action)) {
      return void issues.push({ path: `${path}.action`, message: `unknown action "${String(entry['action'])}".`, severity: 'error' });
    }
    const targetId = asString(entry['targetId']);
    const target = targetId ? known.elements.get(targetId) : undefined;
    if (!targetId || !target) {
      return void issues.push({ path: `${path}.targetId`, message: `unknown element "${String(entry['targetId'])}".`, severity: 'error' });
    }
    const instruction = asString(entry['instruction']);
    if (!instruction) return void issues.push({ path: `${path}.instruction`, message: 'missing instruction.', severity: 'error' });

    const misfit = actionFits(action as PlanAction, target);
    if (misfit) issues.push({ path, message: misfit, severity: 'error' });

    if (target.states.disabled && action !== 'read' && action !== 'scroll-to') {
      issues.push({ path, message: `${targetId} is disabled.`, severity: 'error' });
    }

    const userSupplies = asString(entry['userSupplies']);
    if ((action === 'type' || action === 'select-option') && !userSupplies) {
      issues.push({ path: `${path}.userSupplies`, message: `${action} must say what the person supplies.`, severity: 'error' });
    }

    if (target.geometry.visibility === 'clipped' && !revealers.some((id) => id !== targetId)) {
      issues.push({
        path,
        message: `${targetId} is hidden until revealed but no earlier step opens or toggles anything.`,
        severity: 'error',
      });
    }
    if (target.geometry.inViewport && action === 'scroll-to') {
      issues.push({ path, message: `${targetId} is already in view; scroll step is unnecessary.`, severity: 'warning' });
    }

    const evidence = cleanEvidence(entry['evidence'], `${path}.evidence`, known, issues);
    const confidence = capIfUngrounded(cleanConfidence(entry['confidence'], `${path}.confidence`, issues), evidence, path, issues);

    if (action === 'open-menu' || action === 'toggle' || action === 'click') revealers.push(targetId);

    steps.push({
      step: steps.length + 1,
      action: action as PlanAction,
      targetId,
      instruction,
      userSupplies,
      expectedOutcome: asString(entry['expectedOutcome']),
      confidence,
      evidence,
    });
  });

  if (steps.length === 0) issues.push({ path: 'steps', message: 'plan has no valid steps.', severity: 'error' });

  const plan: NavigationPlan = {
    goal: asString(candidate['goal']) ?? '',
    steps,
    assumptions: asArray(candidate['assumptions']).filter((v): v is string => typeof v === 'string'),
    unresolved: asArray(candidate['unresolved']).filter((v): v is string => typeof v === 'string'),
  };

  const hasError = issues.some((issue) => issue.severity === 'error');
  return { plan: strict && hasError ? null : plan, issues };
}

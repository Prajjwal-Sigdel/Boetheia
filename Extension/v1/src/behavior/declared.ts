/**
 * DECLARED BEHAVIOR — what the markup itself states will happen, each claim
 * citing the attribute it rests on. When the markup is silent the interaction
 * is `activate` with `outcomeKnown: false`; this module never guesses.
 */
import type { BehaviorModel, DeclaredInteraction } from '../schema/behavior.js';
import type { RawElement, RawSnapshot } from '../schema/raw.js';

const emptyTarget = (): DeclaredInteraction['target'] => ({
  url: null,
  opensNewContext: false,
  formId: null,
  controlsElementIds: [],
  inputKind: null,
});

function declare(element: RawElement, formsById: Map<string, RawElement>): DeclaredInteraction | null {
  const base = { id: `d_${element.id}`, elementId: element.id };
  const target = emptyTarget();

  switch (element.kind) {
    case 'link': {
      target.url = element.href;
      target.opensNewContext = element.target === '_blank';
      const evidence = [{ elementId: element.id, field: 'href', value: element.href }];
      switch (element.destination) {
        case 'internal':
        case 'external':
          return element.fileType
            ? { ...base, kind: 'download', basis: `href ends in .${element.fileType}`, target, outcomeKnown: true, evidence }
            : { ...base, kind: 'navigate', basis: 'href', target, outcomeKnown: true, evidence };
        case 'same-page':
          return { ...base, kind: 'jump-to-anchor', basis: 'href points into this page', target, outcomeKnown: true, evidence };
        case 'mailto':
        case 'tel':
          return { ...base, kind: 'open-external-app', basis: `href uses ${element.destination}:`, target, outcomeKnown: true, evidence };
        case 'script':
          return { ...base, kind: 'script-action', basis: 'href is javascript:', target, outcomeKnown: false, evidence };
        default:
          return { ...base, kind: 'activate', basis: 'link without a usable href', target, outcomeKnown: false, evidence };
      }
    }

    case 'button': {
      const form = element.formId ? formsById.get(element.formId) : undefined;
      if (element.type === 'submit' && form && form.kind === 'form') {
        target.formId = form.id;
        target.url = form.action;
        return {
          ...base,
          kind: 'submit-form',
          basis: 'type=submit inside a form',
          target,
          outcomeKnown: true,
          evidence: [
            { elementId: element.id, field: 'type', value: 'submit' },
            { elementId: form.id, field: 'action', value: form.action },
            { elementId: form.id, field: 'method', value: form.method },
          ],
        };
      }
      target.controlsElementIds = element.relations.controls;
      if (element.states.hasPopup) {
        return {
          ...base,
          kind: 'open-popup',
          basis: 'aria-haspopup',
          target,
          outcomeKnown: true,
          evidence: [{ elementId: element.id, field: 'aria-haspopup', value: element.states.hasPopup }],
        };
      }
      if (element.states.expanded !== null) {
        return {
          ...base,
          kind: 'toggle-disclosure',
          basis: element.tag === 'summary' ? '<details><summary>' : 'aria-expanded',
          target,
          outcomeKnown: true,
          evidence: [{ elementId: element.id, field: 'aria-expanded', value: String(element.states.expanded) }],
        };
      }
      if (element.states.pressed !== null) {
        return {
          ...base,
          kind: 'toggle-state',
          basis: 'aria-pressed',
          target,
          outcomeKnown: true,
          evidence: [{ elementId: element.id, field: 'aria-pressed', value: String(element.states.pressed) }],
        };
      }
      return { ...base, kind: 'activate', basis: 'button with no declared effect', target, outcomeKnown: false, evidence: [] };
    }

    case 'widget': {
      target.controlsElementIds = element.relations.controls;
      if (element.role === 'tab') {
        return {
          ...base,
          kind: 'select-tab',
          basis: 'role=tab',
          target,
          outcomeKnown: element.relations.controlsDomIds.length > 0,
          evidence: [{ elementId: element.id, field: 'aria-controls', value: element.relations.controlsDomIds.join(' ') || null }],
        };
      }
      return { ...base, kind: 'activate', basis: `role=${element.role}`, target, outcomeKnown: false, evidence: [] };
    }

    case 'form-control':
      target.inputKind = element.inputType ?? element.role;
      target.formId = element.formId;
      return {
        ...base,
        kind: 'provide-input',
        basis: `role=${element.role}`,
        target,
        outcomeKnown: true,
        evidence: [{ elementId: element.id, field: 'role', value: element.role }],
      };

    default:
      return null;
  }
}

export function buildDeclaredBehavior(raw: RawSnapshot): BehaviorModel['declared'] {
  const formsById = new Map<string, RawElement>();
  for (const element of raw.elements) if (element.kind === 'form') formsById.set(element.id, element);

  const declared: DeclaredInteraction[] = [];
  for (const element of raw.elements) {
    const item = declare(element, formsById);
    if (item) declared.push(item);
  }
  return declared;
}

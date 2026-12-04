/**
 * LAYER 3 — BEHAVIOR
 *
 * Two kinds of knowledge, kept apart:
 *
 *  declared  What the markup itself states will happen ("this link goes to X",
 *            "this button submits form Y", "this tab controls panel Z").
 *            Computed from raw attributes; each entry cites its evidence.
 *  observed  What actually happened while a human used the page and the
 *            recorder was on. Clicks are only *watched*, never performed.
 *
 * Neither layer contains guesses. When the outcome of an interaction is not
 * stated by the markup and has not been observed, `outcomeKnown` is false.
 */
import type { ElementRef } from './raw.js';
import type { SourceRef } from './structure.js';

export type DeclaredKind =
  | 'navigate'
  | 'jump-to-anchor'
  | 'download'
  | 'open-external-app'
  | 'script-action'
  | 'submit-form'
  | 'toggle-disclosure'
  | 'open-popup'
  | 'toggle-state'
  | 'select-tab'
  | 'provide-input'
  | 'activate';

export interface DeclaredEvidence {
  elementId: string;
  /** The attribute or property the claim rests on, e.g. "href", "aria-controls". */
  field: string;
  value: string | null;
}

export interface DeclaredInteraction {
  id: string;
  elementId: string;
  kind: DeclaredKind;
  basis: string;
  target: {
    url: string | null;
    opensNewContext: boolean;
    formId: string | null;
    controlsElementIds: string[];
    /** For provide-input: the control's input type or role. */
    inputKind: string | null;
  };
  /** False when the markup does not say what the interaction does. */
  outcomeKnown: boolean;
  evidence: DeclaredEvidence[];
}

/** Attributes the recorder is allowed to report changes of. Values never include user input. */
export const OBSERVED_ATTRIBUTES = [
  'aria-expanded',
  'aria-selected',
  'aria-pressed',
  'aria-current',
  'aria-hidden',
  'hidden',
  'open',
] as const;
export type ObservedAttribute = (typeof OBSERVED_ATTRIBUTES)[number];

export type ObservedEventType = 'click' | 'submit' | 'change';

export type ObservedOutcome =
  | { type: 'url-changed'; from: string; to: string }
  | {
      type: 'attribute-changed';
      elementId: string;
      attribute: ObservedAttribute;
      from: string | null;
      to: string | null;
    }
  | { type: 'nodes-changed'; added: number; removed: number }
  | { type: 'dialog-appeared'; elementId: string }
  /** Text of the alert is deliberately not captured. */
  | { type: 'alert-appeared'; elementId: string; role: string }
  | { type: 'page-unloading' }
  | { type: 'no-change-observed' };

export interface ObservedInteraction {
  observationId: string;
  at: string;
  windowMs: number;
  trigger: {
    ref: ElementRef | null;
    eventType: ObservedEventType;
    /** False for clicks dispatched by page scripts rather than a person. */
    isTrusted: boolean;
  };
  outcomes: ObservedOutcome[];
}

export interface BehaviorModel {
  schemaVersion: '3.0';
  layer: 'behavior';
  derivedFrom: SourceRef;
  declared: DeclaredInteraction[];
  /** Filled from the in-page recorder; empty if it was never started. */
  observed: ObservedInteraction[];
}

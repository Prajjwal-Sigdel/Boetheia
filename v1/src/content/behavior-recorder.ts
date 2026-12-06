/**
 * INTERACTIONS (observed) — a passive recorder. It WATCHES what a person does
 * and what the page does in response; it never clicks, types or submits.
 *
 * For each click / submit / change on an interactive element it records, for a
 * short window afterwards: URL change, ARIA state attributes that flipped,
 * dialogs and alerts that appeared, and how many nodes came and went.
 *
 * Privacy: no event payloads, no values, no text. Attribute changes are limited
 * to an allow-list of UI-state attributes. Alert text is never read.
 *
 * Limitation: a full page navigation destroys this script, so such an
 * observation ends with `page-unloading` and its destination is unknown here.
 */
import {
  OBSERVED_ATTRIBUTES,
  type ObservedAttribute,
  type ObservedEventType,
  type ObservedInteraction,
  type ObservedOutcome,
} from '../schema/behavior.js';
import { composedParent, OVERLAY_ATTR } from './dom-walker.js';
import { idFor, refFor } from './identity.js';
import { getRoleInfo, kindOf } from './roles.js';
import { createUrlPolicy } from './urls.js';

const WINDOW_MS = 1200;
const MAX_OBSERVATIONS = 100;
const MAX_ATTRIBUTE_OUTCOMES = 20;
const DIALOG_SELECTOR = '[role="dialog"], [role="alertdialog"], dialog[open]';
const ALERT_SELECTOR = '[role="alert"], [role="status"]';
const INTERACTIVE_KINDS = new Set(['link', 'button', 'widget', 'form-control', 'form']);
const EVENTS: ObservedEventType[] = ['click', 'submit', 'change'];

interface Pending {
  observationId: string;
  startedAt: number;
  startUrl: string;
  trigger: ObservedInteraction['trigger'];
  outcomes: ObservedOutcome[];
  added: number;
  removed: number;
  observer: MutationObserver;
  timer: number;
}

let recording = false;
let counter = 0;
let pending: Pending | null = null;
const observations: ObservedInteraction[] = [];
const urls = createUrlPolicy(true);

const currentUrl = (): string => urls.sanitize(new URL(location.href));

function interactiveAncestor(target: EventTarget | null): Element | null {
  let node = target instanceof Element ? target : null;
  while (node) {
    const info = getRoleInfo(node);
    const kind = info ? kindOf(node, info.role) : null;
    if (kind && INTERACTIVE_KINDS.has(kind)) return node;
    node = composedParent(node);
  }
  return null;
}

function absorb(records: MutationRecord[], into: Pending): void {
  for (const record of records) {
    const target = record.target;
    if (target instanceof Element && target.closest(`[${OVERLAY_ATTR}]`)) continue;

    if (record.type === 'attributes' && target instanceof Element && record.attributeName) {
      const attribute = record.attributeName as ObservedAttribute;
      const to = target.getAttribute(attribute);
      const from = record.oldValue;
      const attributeOutcomes = into.outcomes.filter((o) => o.type === 'attribute-changed').length;
      if (from !== to && attributeOutcomes < MAX_ATTRIBUTE_OUTCOMES) {
        into.outcomes.push({ type: 'attribute-changed', elementId: idFor(target), attribute, from, to });
      }
    } else if (record.type === 'childList') {
      into.added += record.addedNodes.length;
      into.removed += record.removedNodes.length;
      for (const node of Array.from(record.addedNodes)) {
        if (!(node instanceof Element)) continue;
        const dialog = node.matches(DIALOG_SELECTOR) ? node : node.querySelector(DIALOG_SELECTOR);
        if (dialog) into.outcomes.push({ type: 'dialog-appeared', elementId: idFor(dialog) });
        const alert = node.matches(ALERT_SELECTOR) ? node : node.querySelector(ALERT_SELECTOR);
        if (alert) {
          into.outcomes.push({
            type: 'alert-appeared',
            elementId: idFor(alert),
            role: alert.getAttribute('role') ?? 'alert',
          });
        }
      }
    }
  }
}

function finalize(unloading = false): void {
  const current = pending;
  if (!current) return;
  pending = null;
  clearTimeout(current.timer);
  absorb(current.observer.takeRecords(), current);
  current.observer.disconnect();

  const outcomes = current.outcomes;
  const endUrl = currentUrl();
  if (endUrl !== current.startUrl) outcomes.unshift({ type: 'url-changed', from: current.startUrl, to: endUrl });
  if (current.added > 0 || current.removed > 0) {
    outcomes.push({ type: 'nodes-changed', added: current.added, removed: current.removed });
  }
  if (unloading) outcomes.push({ type: 'page-unloading' });
  if (outcomes.length === 0) outcomes.push({ type: 'no-change-observed' });

  observations.push({
    observationId: current.observationId,
    at: new Date(current.startedAt).toISOString(),
    windowMs: Date.now() - current.startedAt,
    trigger: current.trigger,
    outcomes,
  });
  if (observations.length > MAX_OBSERVATIONS) observations.shift();
}

function onEvent(event: Event): void {
  if (!recording) return;
  const type = event.type as ObservedEventType;
  // A click on a submit button is followed by a submit event: count it once.
  if (type === 'submit' && pending && Date.now() - pending.startedAt < 300) return;

  const element = interactiveAncestor(event.target);
  if (!element) return;

  finalize();
  counter++;
  const observer = new MutationObserver((records) => {
    if (pending) absorb(records, pending);
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: [...OBSERVED_ATTRIBUTES],
  });

  pending = {
    observationId: `o${counter}`,
    startedAt: Date.now(),
    startUrl: currentUrl(),
    trigger: { ref: refFor(element), eventType: type, isTrusted: event.isTrusted },
    outcomes: [],
    added: 0,
    removed: 0,
    observer,
    timer: window.setTimeout(() => finalize(), WINDOW_MS),
  };
}

const onPageHide = (): void => finalize(true);

export function startRecording(): boolean {
  if (recording) return true;
  recording = true;
  for (const type of EVENTS) document.addEventListener(type, onEvent, { capture: true, passive: true });
  window.addEventListener('pagehide', onPageHide);
  return true;
}

export function stopRecording(): boolean {
  if (!recording) return false;
  recording = false;
  finalize();
  for (const type of EVENTS) document.removeEventListener(type, onEvent, { capture: true });
  window.removeEventListener('pagehide', onPageHide);
  return false;
}

export const isRecording = (): boolean => recording;
export const readObservations = (): ObservedInteraction[] => observations.slice();

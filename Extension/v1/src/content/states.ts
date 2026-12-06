/**
 * ACCESSIBILITY (states) — ARIA/native states. Never reads what a user typed or
 * which option is selected. `checked` is only read when explicitly enabled.
 */
import type { ElementKind, ElementStates } from '../schema/raw.js';

const toBool = (value: string | null): boolean | null =>
  value === 'true' ? true : value === 'false' ? false : null;

const toTriState = (value: string | null): boolean | 'mixed' | null =>
  value === 'mixed' ? 'mixed' : toBool(value);

const CHECKABLE_ROLES = new Set(['checkbox', 'radio', 'switch', 'menuitemcheckbox', 'menuitemradio']);

export function deepActiveElement(): Element | null {
  let active: Element | null = document.activeElement;
  while (active && active.shadowRoot && active.shadowRoot.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
}

export function readStates(
  el: Element,
  role: string,
  kind: ElementKind,
  includeControlState: boolean,
): ElementStates {
  const tag = el.tagName.toLowerCase();

  let expanded = toBool(el.getAttribute('aria-expanded'));
  if (expanded === null && tag === 'summary' && el.parentElement?.tagName === 'DETAILS') {
    expanded = (el.parentElement as HTMLDetailsElement).open; // disclosure state, not user input
  }

  let checked: boolean | 'mixed' | null = null;
  if (includeControlState && CHECKABLE_ROLES.has(role)) {
    checked =
      tag === 'input' && ((el as HTMLInputElement).type === 'checkbox' || (el as HTMLInputElement).type === 'radio')
        ? (el as HTMLInputElement).checked
        : toTriState(el.getAttribute('aria-checked'));
  }

  const current = el.getAttribute('aria-current');
  const popup = el.getAttribute('aria-haspopup');
  const field = el as HTMLInputElement;

  let disabled = el.getAttribute('aria-disabled') === 'true';
  try {
    disabled = disabled || el.matches(':disabled');
  } catch {
    /* selector unsupported: keep the ARIA answer */
  }

  const invalid = el.getAttribute('aria-invalid');

  return {
    disabled,
    expanded,
    selected: role === 'tab' ? toBool(el.getAttribute('aria-selected')) : null,
    pressed: kind === 'button' || role === 'button' ? toTriState(el.getAttribute('aria-pressed')) : null,
    checked,
    current: current && current !== 'false' ? current : null,
    required: field.required === true || el.getAttribute('aria-required') === 'true',
    readOnly: field.readOnly === true || el.getAttribute('aria-readonly') === 'true',
    invalid: invalid === 'true' || invalid === 'grammar' || invalid === 'spelling',
    busy: el.getAttribute('aria-busy') === 'true',
    hasPopup: popup && popup !== 'false' ? popup : null,
    focused: deepActiveElement() === el,
  };
}

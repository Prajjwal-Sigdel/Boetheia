/**
 * FORMS — form boundaries, field relationships and the validation rules the
 * SITE authored (pattern, min, max...). Nothing here reads a value, a checked
 * state, a selected option or the browser's own validity result.
 */
import type { ValidationRules } from '../schema/raw.js';
import { accessibleName } from './accessibility.js';
import type { UrlPolicy } from './urls.js';

const toNumber = (value: string | null): number | null => {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

export const EMPTY_VALIDATION: ValidationRules = {
  pattern: null,
  minLength: null,
  maxLength: null,
  min: null,
  max: null,
  step: null,
  multiple: false,
  accept: null,
};

export function validationRulesOf(el: Element): ValidationRules {
  return {
    pattern: el.getAttribute('pattern'),
    minLength: toNumber(el.getAttribute('minlength')),
    maxLength: toNumber(el.getAttribute('maxlength')),
    min: el.getAttribute('min'),
    max: el.getAttribute('max'),
    step: el.getAttribute('step'),
    multiple: el.hasAttribute('multiple'),
    accept: el.getAttribute('accept'),
  };
}

/** How many choices a select / datalist offers. The choices themselves are never read. */
export function optionCountOf(el: Element): number | null {
  if (el instanceof HTMLSelectElement) return el.options.length;
  if (el instanceof HTMLInputElement && el.list) return el.list.options.length;
  return null;
}

/** Legend / group name for radios and checkboxes ("Delivery method"). */
export function groupNameOf(el: Element, role: string, maxLength: number): string | null {
  if (role !== 'radio' && role !== 'checkbox') return null;

  let node: Element | null = el.parentElement;
  for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
    const groupRole = node.getAttribute('role');
    if (node.tagName === 'FIELDSET' || groupRole === 'group' || groupRole === 'radiogroup') {
      const name = accessibleName(node, { kind: 'container', role: 'group' }, maxLength).text;
      if (name) return name;
    }
  }
  return null;
}

/**
 * The form that owns a control or button: the native `form` owner (which honours
 * the form="" attribute), otherwise DOM containment. Containment matters for
 * custom widgets (select2 etc.), which are not form-associated elements.
 */
export function formOwnerOf(el: Element): Element | null {
  const native = (el as HTMLInputElement).form;
  if (native) return native;
  if (el.hasAttribute('form')) return null; // points at a form that does not exist
  return el.closest('form');
}

export function formAttributes(
  form: Element,
  urls: UrlPolicy,
): { action: string | null; method: 'get' | 'post' | 'dialog'; noValidate: boolean } {
  // Read attributes, never form.action / form.method: an <input name="action"> shadows them.
  const rawMethod = (form.getAttribute('method') ?? 'get').trim().toLowerCase();
  const method = rawMethod === 'post' || rawMethod === 'dialog' ? rawMethod : 'get';
  const rawAction = form.getAttribute('action');
  const action = urls.describe(rawAction !== null && rawAction.trim() !== '' ? rawAction : location.href).href;
  return { action, method, noValidate: form.hasAttribute('novalidate') };
}

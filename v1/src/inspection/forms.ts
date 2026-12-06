
import type {
  NameSource,
  RawForm,
  RawFormField,
} from '../types.js';

import { cleanText, safeUrl } from './normalize.js';

type ElementIdMap = WeakMap<Element, string>;

interface ExtractedForms {
  forms: RawForm[];
  fields: RawFormField[];
}

const NON_FIELD_INPUT_TYPES = new Set([
  'button',
  'image',
  'reset',
  'submit',
]);

const LABEL_TEXT_LIMIT = 240;
const ATTRIBUTE_LIMIT = 200;

/**
 * Extract native forms and their controls from the elements already
 * discovered by the DOM inspector.
 *
 * This function deliberately does not read control values.
 * It also does not trigger validation or submit forms.
 */
export function extractForms(
  elements: Element[],
  ids: ElementIdMap,
): ExtractedForms {
  const forms: RawForm[] = [];
  const fields: RawFormField[] = [];

  const formElements = elements.filter(
    (element) => element.tagName.toLowerCase() === 'form',
  );

  const formIdByElement = new WeakMap<HTMLFormElement, string>();

  for (const element of formElements) {
    const form = element as HTMLFormElement;
    const elementId = ids.get(form);

    // A form without a snapshot element cannot be referenced safely.
    if (!elementId) continue;

    formIdByElement.set(form, elementId);
  }

  // Build form records first so fields can refer to their owning form.
  for (const element of formElements) {
    const form = element as HTMLFormElement;
    const formId = formIdByElement.get(form);

    if (!formId) continue;

    const fieldIds: string[] = [];
    const submitterIds: string[] = [];

    for (const control of Array.from(form.elements)) {
      if (!(control instanceof Element)) continue;

      const controlId = ids.get(control);
      if (!controlId) continue;

      if (isSubmitter(control)) {
        submitterIds.push(controlId);
      } else if (isFormField(control)) {
        fieldIds.push(controlId);
      }
    }

    const rawAction = form.getAttribute('action');
    const action = rawAction
      ? safeUrl(rawAction, form.ownerDocument.baseURI)
      : safeUrl(form.ownerDocument.location.href);

    forms.push({
      formId,
      elementId: formId,
      name: cleanAttribute(form.getAttribute('name')),
      action,
      method: cleanText(
        (form.getAttribute('method') || 'get').toLowerCase(),
        20,
      ),
      encType: cleanAttribute(form.getAttribute('enctype')),
      fieldIds,
      submitterIds,
    });
  }

  // Extract fields from the inspector's candidate list. This includes
  // controls outside <form> elements when they are associated using form="...".
  const seenFields = new Set<string>();

  for (const element of elements) {
    if (!isFormField(element)) continue;

    const elementId = ids.get(element);
    if (!elementId || seenFields.has(elementId)) continue;

    seenFields.add(elementId);

    const form = getFormOwner(element);
    const formId = form ? formIdByElement.get(form) ?? null : null;

    fields.push(extractField(element, elementId, formId));
  }

  return { forms, fields };
}

/**
 * A form field is a native input, textarea, or select.
 * Submit/reset/button/image inputs are represented as submitters instead.
 */
function isFormField(element: Element): boolean {
  const tag = element.tagName.toLowerCase();

  if (tag === 'textarea' || tag === 'select') {
    return true;
  }

  if (tag !== 'input') {
    return false;
  }

  const type = (element.getAttribute('type') || 'text').toLowerCase();
  return !NON_FIELD_INPUT_TYPES.has(type);
}

function isSubmitter(element: Element): boolean {
  const tag = element.tagName.toLowerCase();

  if (tag === 'button') {
    const type = (element.getAttribute('type') || 'submit').toLowerCase();
    return type === 'submit';
  }

  if (tag !== 'input') {
    return false;
  }

  const type = (element.getAttribute('type') || 'text').toLowerCase();
  return type === 'submit' || type === 'image';
}

/**
 * Use the browser's form-owner algorithm. This handles:
 * - controls nested inside a form
 * - controls associated through the form="" attribute
 */
function getFormOwner(element: Element): HTMLFormElement | null {
  const tag = element.tagName.toLowerCase();

  if (
    tag !== 'input' &&
    tag !== 'textarea' &&
    tag !== 'select' &&
    tag !== 'button'
  ) {
    return null;
  }

  return (
    (element as
      | HTMLInputElement
      | HTMLTextAreaElement
      | HTMLSelectElement
      | HTMLButtonElement
    ).form ?? null
  );
}

function extractField(
  element: Element,
  elementId: string,
  formId: string | null,
): RawFormField {
  const label = labelFor(element);

  const attributes = element as
    | HTMLInputElement
    | HTMLTextAreaElement
    | HTMLSelectElement;

  const inputType =
    element.tagName.toLowerCase() === 'input'
      ? (element.getAttribute('type') || 'text').toLowerCase()
      : element.tagName.toLowerCase() === 'textarea'
        ? 'textarea'
        : 'select';

  const required =
    attributes.required ||
    element.getAttribute('aria-required') === 'true';

  const disabled =
    attributes.disabled ||
    element.getAttribute('aria-disabled') === 'true';

  const readOnly =
    'readOnly' in attributes
      ? Boolean(attributes.readOnly)
      : false;

  const describedByIds = idReferences(
    element.getAttribute('aria-describedby'),
  );

  const errorIds = collectErrorIds(element, describedByIds);

  return {
    elementId,
    formId,
    label: label.text,
    labelSource: label.source,
    placeholder: cleanAttribute(element.getAttribute('placeholder')),
    inputType,
    autocomplete: cleanAttribute(element.getAttribute('autocomplete')),
    required,
    disabled,
    readOnly,
    pattern: cleanAttribute(element.getAttribute('pattern')),
    min: cleanAttribute(element.getAttribute('min')),
    max: cleanAttribute(element.getAttribute('max')),
    minLength: numericAttribute(element, 'minlength'),
    maxLength: numericAttribute(element, 'maxlength'),
    multiple:
      element.tagName.toLowerCase() === 'select'
        ? Boolean((element as HTMLSelectElement).multiple)
        : element.hasAttribute('multiple'),
    validationMessagePresent: hasValidationError(element),
    describedByIds,
    errorIds,
  };
}

interface ResolvedLabel {
  text: string | null;
  source: NameSource;
}

/**
 * Resolve a field's human-readable label without reading its value.
 *
 * Priority:
 * 1. aria-labelledby
 * 2. aria-label
 * 3. associated <label>
 * 4. placeholder
 * 5. title
 */
function labelFor(element: Element): ResolvedLabel {
  const labelledBy = element.getAttribute('aria-labelledby');

  if (labelledBy) {
    const text = textFromIdReferences(element, labelledBy);
    if (text) return { text, source: 'aria-labelledby' };
  }

  const ariaLabel = cleanText(
    element.getAttribute('aria-label'),
    LABEL_TEXT_LIMIT,
  );

  if (ariaLabel) {
    return { text: ariaLabel, source: 'aria-label' };
  }

  const associatedLabel = associatedLabelText(element);

  if (associatedLabel) {
    return { text: associatedLabel, source: 'label' };
  }

  const placeholder = cleanText(
    element.getAttribute('placeholder'),
    LABEL_TEXT_LIMIT,
  );

  if (placeholder) {
    return { text: placeholder, source: 'placeholder' };
  }

  const title = cleanText(
    element.getAttribute('title'),
    LABEL_TEXT_LIMIT,
  );

  if (title) {
    return { text: title, source: 'title' };
  }

  return { text: null, source: 'unknown' };
}

/**
 * Resolve native labels through the labels property when available,
 * then fall back to label[for] and wrapping labels.
 */
function associatedLabelText(element: Element): string | null {
  const labelable = element as
    | HTMLInputElement
    | HTMLTextAreaElement
    | HTMLSelectElement;

  const nativeLabels = 'labels' in labelable
    ? labelable.labels
    : null;

  if (nativeLabels?.length) {
    const text = Array.from(nativeLabels)
      .map((label) => cleanText(label.textContent, LABEL_TEXT_LIMIT))
      .filter(Boolean)
      .join(' ');

    if (text) return cleanText(text, LABEL_TEXT_LIMIT);
  }

  // Fallback for elements where the labels property is unavailable.
  if (element.id) {
    const owner = element.ownerDocument;
    const matchingLabel = Array.from(
      owner.querySelectorAll('label[for]'),
    ).find((label) => label.htmlFor === element.id);

    if (matchingLabel) {
      const text = cleanText(
        matchingLabel.textContent,
        LABEL_TEXT_LIMIT,
      );

      if (text) return text;
    }
  }

  const wrappingLabel = element.closest('label');

  if (wrappingLabel) {
    const text = cleanText(
      wrappingLabel.textContent,
      LABEL_TEXT_LIMIT,
    );

    if (text) return text;
  }

  return null;
}

function textFromIdReferences(
  element: Element,
  references: string,
): string | null {
  const root = element.getRootNode();
  const texts: string[] = [];

  for (const id of idReferences(references)) {
    let referenced: Element | null = null;

    if ('getElementById' in root) {
      referenced = root.getElementById(id);
    }

    // ARIA references can also point to elements in the owner document.
    referenced ??= element.ownerDocument.getElementById(id);

    if (!referenced) continue;

    const text = cleanText(referenced.textContent, LABEL_TEXT_LIMIT);
    if (text) texts.push(text);
  }

  return texts.length
    ? cleanText(texts.join(' '), LABEL_TEXT_LIMIT)
    : null;
}

function idReferences(value: string | null): string[] {
  if (!value) return [];

  return Array.from(
    new Set(
      value
        .trim()
        .split(/\s+/)
        .filter(Boolean),
    ),
  );
}

/**
 * Error references include aria-errormessage and described-by targets
 * that are explicitly marked as alerts or live error announcements.
 */
function collectErrorIds(
  element: Element,
  describedByIds: string[],
): string[] {
  const errorIds = new Set(
    idReferences(element.getAttribute('aria-errormessage')),
  );

  for (const id of describedByIds) {
    const root = element.getRootNode();
    let referenced: Element | null = null;

    if ('getElementById' in root) {
      referenced = root.getElementById(id);
    }

    referenced ??= element.ownerDocument.getElementById(id);

    if (!referenced) continue;

    const role = referenced.getAttribute('role')?.toLowerCase();
    const live = referenced.getAttribute('aria-live')?.toLowerCase();

    if (
      role === 'alert' ||
      live === 'assertive' ||
      live === 'polite'
    ) {
      errorIds.add(id);
    }
  }

  return Array.from(errorIds);
}

/**
 * Return true only when the browser reports a native validity failure.
 * The validation message itself is intentionally never accessed.
 */
function hasValidationError(element: Element): boolean {
  if (!('validity' in element)) return false;

  const validity = (
    element as
      | HTMLInputElement
      | HTMLTextAreaElement
      | HTMLSelectElement
  ).validity;

  return Boolean(validity && !validity.valid);
}

function numericAttribute(
  element: Element,
  name: 'minlength' | 'maxlength',
): number | null {
  const raw = element.getAttribute(name);

  if (raw === null || raw.trim() === '') {
    return null;
  }

  const value = Number(raw);

  return Number.isInteger(value) && value >= 0
    ? value
    : null;
}

function cleanAttribute(value: string | null): string | null {
  if (value === null) return null;

  const cleaned = cleanText(value, ATTRIBUTE_LIMIT);
  return cleaned || null;
}

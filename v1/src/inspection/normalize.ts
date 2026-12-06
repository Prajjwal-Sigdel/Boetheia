
/**
 * Boētheia — DOM Normalization and Sanitization
 *
 * Responsibilities:
 * - Normalize text extracted from the DOM.
 * - Sanitize URLs before storing them.
 * - Sanitize DOM attributes.
 * - Exclude sensitive or unnecessary DOM information.
 * - Provide safe primitives for other inspection modules.
 *
 * This module does NOT:
 * - Inspect page structure.
 * - Calculate accessibility.
 * - Generate element locators.
 * - Determine element visibility.
 * - Capture form values or user-entered text.
 *
 * All inspection modules should use these utilities rather than
 * implementing their own sanitization logic.
 */

import type { DOMAttributes } from "../types.js";

// ============================================================
// 1. CONFIGURATION
// ============================================================

/**
 * Maximum default length for normalized text.
 */
const DEFAULT_MAX_TEXT_LENGTH = 500;

/**
 * Query parameter names that may contain sensitive information.
 *
 * Matching is case-insensitive and checks normalized parameter names.
 */
const SENSITIVE_QUERY_PARAMETERS = new Set([
  "access_token",
  "auth",
  "authorization",
  "code",
  "credential",
  "credentials",
  "jwt",
  "key",
  "password",
  "passwd",
  "refresh_token",
  "secret",
  "session",
  "session_id",
  "sessionid",
  "signature",
  "sig",
  "token",
  "api_key",
  "apikey",
  "client_secret",
]);

/**
 * Attributes that are safe and useful for website understanding.
 *
 * Intentionally excludes:
 * - value
 * - srcdoc
 * - style
 * - onclick and other event handlers
 * - arbitrary HTML attributes
 */
const SAFE_STANDARD_ATTRIBUTES = new Set([
  "id",
  "class",
  "name",
  "type",
  "href",
  "src",
  "alt",
  "title",
  "role",
  "tabindex",
  "target",
  "rel",
  "download",
  "placeholder",
  "autocomplete",
  "required",
  "disabled",
  "readonly",
  "multiple",
  "checked",
  "selected",
  "hidden",
  "for",
  "min",
  "max",
  "minlength",
  "maxlength",
  "step",
  "pattern",
  "accept",
  "method",
  "action",
  "enctype",
  "colspan",
  "rowspan",
  "scope",
  "open",
  "contenteditable",
  "draggable",
  "dir",
  "lang",
  "datetime",
  "width",
  "height",
]);

/**
 * ARIA attributes that provide useful structural and accessibility
 * information.
 *
 * Values are normalized and length-limited before being stored.
 */
const SAFE_ARIA_ATTRIBUTES = new Set([
  "aria-label",
  "aria-labelledby",
  "aria-describedby",
  "aria-description",
  "aria-hidden",
  "aria-disabled",
  "aria-expanded",
  "aria-pressed",
  "aria-checked",
  "aria-selected",
  "aria-required",
  "aria-readonly",
  "aria-invalid",
  "aria-busy",
  "aria-modal",
  "aria-haspopup",
  "aria-controls",
  "aria-owns",
  "aria-current",
  "aria-live",
  "aria-atomic",
  "aria-orientation",
  "aria-level",
  "aria-posinset",
  "aria-setsize",
  "aria-valuemin",
  "aria-valuemax",
  "aria-valuenow",
  "aria-sort",
  "aria-autocomplete",
  "aria-multiline",
  "aria-multiselectable",
  "aria-placeholder",
  "aria-roledescription",
]);

/**
 * Data attributes useful for element identification.
 *
 * We intentionally avoid collecting every data-* attribute because
 * websites frequently store application state and sensitive data in them.
 */
const SAFE_DATA_ATTRIBUTES = new Set([
  "data-testid",
  "data-test",
  "data-test-id",
  "data-cy",
  "data-qa",
  "data-automation-id",
]);

/**
 * URL attributes requiring special handling.
 */
const URL_ATTRIBUTES = new Set([
  "href",
  "src",
  "action",
]);

/**
 * Maximum stored length for individual attributes.
 */
const MAX_ATTRIBUTE_LENGTH = 500;

// ============================================================
// 2. TEXT NORMALIZATION
// ============================================================

/**
 * Normalize text extracted from the DOM.
 *
 * Operations:
 * - Convert unusual whitespace to regular spaces.
 * - Remove zero-width characters.
 * - Collapse repeated whitespace.
 * - Trim leading and trailing whitespace.
 * - Limit output length.
 *
 * IMPORTANT:
 * This function should only receive text that is appropriate to store.
 * It does not determine whether text came from a user-entered field.
 *
 * Never pass input.value, textarea.value, password values, or
 * contenteditable contents into this function.
 */
export function normalizeText(
  value: string | null | undefined,
  maxLength = DEFAULT_MAX_TEXT_LENGTH,
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return null;
  }

  const safeMaxLength = Math.max(0, maxLength);

  if (safeMaxLength === 0) {
    return null;
  }

  if (normalized.length <= safeMaxLength) {
    return normalized;
  }

  return normalized.slice(0, safeMaxLength).trimEnd();
}

/**
 * Normalize a text fragment without truncating it.
 *
 * Useful when another module applies its own output limit.
 */
export function normalizeWhitespace(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return normalized || null;
}

// ============================================================
// 3. URL SANITIZATION
// ============================================================

export interface NormalizeUrlOptions {
  /**
   * Base URL used to resolve relative URLs.
   */
  baseUrl?: string;

  /**
   * Whether to preserve non-sensitive query parameters.
   *
   * Defaults to true.
   */
  preserveQuery?: boolean;

  /**
   * Whether to preserve URL fragments.
   *
   * Defaults to false.
   */
  preserveHash?: boolean;

  /**
   * Whether non-HTTP protocols such as mailto: and tel: are allowed.
   *
   * Defaults to false.
   */
  allowNonHttpProtocols?: boolean;
}

/**
 * Normalize and sanitize a URL.
 *
 * Security behavior:
 * - Reject malformed URLs.
 * - Reject javascript: URLs.
 * - Reject data: URLs.
 * - Reject file: URLs.
 * - Reject URLs containing credentials.
 * - Remove sensitive query parameters.
 * - Remove fragments by default.
 * - Resolve relative URLs against the supplied base URL.
 *
 * By default, only HTTP and HTTPS URLs are accepted.
 *
 * mailto: and tel: can be enabled for navigation extraction.
 */
export function normalizeUrl(
  input: string | null | undefined,
  options: NormalizeUrlOptions = {},
): string | null {
  if (typeof input !== "string") {
    return null;
  }

  const raw = input.trim();

  if (!raw) {
    return null;
  }

  // Reject control characters and embedded whitespace.
  if (/[\u0000-\u001F\u007F]/.test(raw)) {
    return null;
  }

  // Reject dangerous schemes before URL parsing.
  if (/^\s*(javascript|data|vbscript|file):/i.test(raw)) {
    return null;
  }

  const {
    baseUrl,
    preserveQuery = true,
    preserveHash = false,
    allowNonHttpProtocols = false,
  } = options;

  let url: URL;

  try {
    url = baseUrl
      ? new URL(raw, baseUrl)
      : new URL(raw);
  } catch {
    return null;
  }

  // URLs containing credentials should never be stored.
  if (url.username || url.password) {
    return null;
  }

  const protocol = url.protocol.toLowerCase();

  if (protocol !== "http:" && protocol !== "https:") {
    if (!allowNonHttpProtocols) {
      return null;
    }

    if (
      protocol !== "mailto:" &&
      protocol !== "tel:"
    ) {
      return null;
    }

    return url.href;
  }

  // Remove sensitive query parameters.
  for (const parameter of Array.from(url.searchParams.keys())) {
    if (isSensitiveQueryParameter(parameter)) {
      url.searchParams.delete(parameter);
    }
  }

  if (!preserveQuery) {
    url.search = "";
  }

  if (!preserveHash) {
    url.hash = "";
  }

  return url.href;
}

/**
 * Normalize the main page URL.
 *
 * Page metadata intentionally excludes query parameters and fragments.
 * This avoids persisting session identifiers, tracking parameters,
 * and transient client-side navigation state.
 */
export function normalizePageUrl(
  input: string | null | undefined,
): string | null {
  return normalizeUrl(input, {
    preserveQuery: false,
    preserveHash: false,
  });
}

/**
 * Normalize a navigation destination.
 *
 * Unlike page metadata, navigation destinations retain safe query
 * parameters because they may be necessary to understand navigation.
 */
export function normalizeDestinationUrl(
  input: string | null | undefined,
  baseUrl: string,
): string | null {
  return normalizeUrl(input, {
    baseUrl,
    preserveQuery: true,
    preserveHash: true,
    allowNonHttpProtocols: true,
  });
}

/**
 * Check whether a query parameter name is sensitive.
 */
export function isSensitiveQueryParameter(
  parameter: string,
): boolean {
  const normalized = parameter
    .trim()
    .toLowerCase()
    .replace(/[-\s]/g, "_");

  if (SENSITIVE_QUERY_PARAMETERS.has(normalized)) {
    return true;
  }

  // Also catch common variations such as:
  // user_token, auth_token, accessToken, session-token.
  return (
    /(^|_)(token|secret|password|passwd|credential|authorization|session)(_|$)/i
      .test(normalized)
  );
}

// ============================================================
// 4. ATTRIBUTE NORMALIZATION
// ============================================================

/**
 * Normalize an attribute value.
 *
 * Values are converted into safe strings and length-limited.
 * URL-related attributes receive URL sanitization.
 */
export function normalizeAttributeValue(
  name: string,
  value: string | null | undefined,
  baseUrl?: string,
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const normalizedName = name.toLowerCase();

  if (normalizedName === "value") {
    return null;
  }

  if (
    normalizedName.startsWith("on") ||
    normalizedName === "srcdoc" ||
    normalizedName === "style"
  ) {
    return null;
  }

  if (URL_ATTRIBUTES.has(normalizedName)) {
    return normalizeUrl(value, {
      baseUrl,
      preserveQuery: true,
      preserveHash: true,
      allowNonHttpProtocols:
        normalizedName === "href" || normalizedName === "action",
    });
  }

  return normalizeText(value, MAX_ATTRIBUTE_LENGTH);
}

/**
 * Extract safe DOM attributes from an element.
 *
 * This is intentionally allowlist-based rather than collecting
 * every attribute from the DOM.
 *
 * The returned structure matches DOMAttributes in types.ts.
 *
 * IMPORTANT:
 * This function never reads element.value.
 */
export function extractSafeAttributes(
  element: Element,
  baseUrl?: string,
): DOMAttributes {
  const result: DOMAttributes = {};

  const dataAttributes: Record<string, string> = {};
  const ariaAttributes: Record<string, string> = {};

  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name.toLowerCase();

    // Explicitly reject sensitive or executable attributes.
    if (
      name === "value" ||
      name === "srcdoc" ||
      name === "style" ||
      name.startsWith("on")
    ) {
      continue;
    }

    const normalizedValue = normalizeAttributeValue(
      name,
      attribute.value,
      baseUrl,
    );

    if (normalizedValue === null) {
      continue;
    }

    // Standard allowlisted attributes.
    if (SAFE_STANDARD_ATTRIBUTES.has(name)) {
      assignStandardAttribute(result, name, normalizedValue);
      continue;
    }

    // Selected ARIA attributes.
    if (SAFE_ARIA_ATTRIBUTES.has(name)) {
      ariaAttributes[name] = normalizedValue;
      continue;
    }

    // Selected testing and automation attributes.
    if (SAFE_DATA_ATTRIBUTES.has(name)) {
      dataAttributes[name] = normalizedValue;
    }
  }

  if (Object.keys(dataAttributes).length > 0) {
    result.dataAttributes = dataAttributes;
  }

  if (Object.keys(ariaAttributes).length > 0) {
    result.ariaAttributes = ariaAttributes;
  }

  return result;
}

/**
 * Map normalized HTML attribute names to the DOMAttributes interface.
 *
 * DOMAttributes uses camelCase for some property names.
 */
function assignStandardAttribute(
  result: DOMAttributes,
  name: string,
  value: string,
): void {
  switch (name) {
    case "id":
      result.id = value;
      break;

    case "class":
      result.className = value;
      break;

    case "name":
      result.name = value;
      break;

    case "type":
      result.type = value;
      break;

    case "href":
      result.href = value;
      break;

    case "src":
      result.src = value;
      break;

    case "alt":
      result.alt = value;
      break;

    case "title":
      result.title = value;
      break;

    case "role":
      result.role = value;
      break;

    case "tabindex": {
      const tabIndex = Number(value);

      if (Number.isInteger(tabIndex)) {
        result.tabIndex = tabIndex;
      }

      break;
    }

    default:
      // Additional allowlisted attributes are intentionally not
      // copied into DOMAttributes unless the central schema supports
      // a dedicated field for them.
      break;
  }
}

// ============================================================
// 5. SAFE ELEMENT TEXT EXTRACTION
// ============================================================

/**
 * Elements whose contents should not be read as ordinary page text.
 *
 * These elements can contain user-entered data or private content.
 */
const SENSITIVE_TEXT_TAGS = new Set([
  "input",
  "textarea",
  "select",
  "option",
  "script",
  "style",
  "noscript",
]);

/**
 * Return whether an element should be excluded from ordinary
 * text extraction.
 */
export function shouldExcludeElementText(
  element: Element,
): boolean {
  const tagName = element.tagName.toLowerCase();

  if (SENSITIVE_TEXT_TAGS.has(tagName)) {
    return true;
  }

  if (element.hasAttribute("contenteditable")) {
    const editable = element.getAttribute("contenteditable");

    if (
      editable === "" ||
      editable === "true" ||
      editable === "plaintext-only"
    ) {
      return true;
    }
  }

  // Form controls and editable descendants should not contribute
  // their contents to a parent's extracted text.
  if (
    element.closest(
      "input, textarea, select, [contenteditable='true'], [contenteditable=''], [contenteditable='plaintext-only']",
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Extract safe text from an element.
 *
 * This function uses DOM textContent, but excludes sensitive
 * controls and editable content.
 *
 * It is intended for labels, headings, buttons, links, and
 * ordinary non-editable content.
 */
export function extractSafeText(
  element: Element,
  maxLength = DEFAULT_MAX_TEXT_LENGTH,
): string | null {
  if (shouldExcludeElementText(element)) {
    return null;
  }

  // Clone to avoid changing the live page.
  const clone = element.cloneNode(true) as Element;

  // Remove content that must never enter the snapshot.
  for (const node of Array.from(
    clone.querySelectorAll(
      [
        "input",
        "textarea",
        "select",
        "option",
        "script",
        "style",
        "noscript",
        "[contenteditable='true']",
        "[contenteditable='']",
        "[contenteditable='plaintext-only']",
      ].join(","),
    ),
  )) {
    node.remove();
  }

  return normalizeText(clone.textContent, maxLength);
}

// ============================================================
// 6. SAFE IDENTIFIER EXTRACTION
// ============================================================

/**
 * Extract a stable testing identifier from an element.
 *
 * The priority order is intentionally deterministic.
 */
export function extractTestId(
  element: Element,
): string | null {
  const candidates = [
    "data-testid",
    "data-test",
    "data-test-id",
    "data-cy",
    "data-qa",
    "data-automation-id",
  ];

  for (const attribute of candidates) {
    const value = normalizeText(
      element.getAttribute(attribute),
      150,
    );

    if (value) {
      return value;
    }
  }

  return null;
}

/**
 * Extract a safe DOM ID.
 */
export function extractDOMId(
  element: Element,
): string | null {
  return normalizeText(element.id, 150);
}

// ============================================================
// 7. URL CLASSIFICATION HELPERS
// ============================================================

/**
 * Check whether a URL is an HTTP or HTTPS URL.
 */
export function isHttpUrl(
  value: string | null | undefined,
): boolean {
  if (!value) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "http:" ||
      url.protocol === "https:"
    );
  } catch {
    return false;
  }
}

/**
 * Check whether two URLs share the same origin.
 *
 * Returns null if either URL cannot be parsed.
 */
export function isSameOrigin(
  first: string | null | undefined,
  second: string | null | undefined,
): boolean | null {
  if (!first || !second) {
    return null;
  }

  try {
    return new URL(first).origin === new URL(second).origin;
  } catch {
    return null;
  }
}

/**
 * Extract the hostname from a URL.
 */
export function extractHostname(
  input: string | null | undefined,
): string | null {
  const normalized = normalizePageUrl(input);

  if (!normalized) {
    return null;
  }

  try {
    return new URL(normalized).hostname;
  } catch {
    return null;
  }
}

/**
 * Resolve a relative URL against a page URL.
 */
export function resolveUrl(
  input: string | null | undefined,
  baseUrl: string,
): string | null {
  return normalizeUrl(input, {
    baseUrl,
    preserveQuery: true,
    preserveHash: true,
    allowNonHttpProtocols: true,
  });
}

// ============================================================
// 8. SNAPSHOT-SAFE VALUE HELPERS
// ============================================================

/**
 * Normalize a DOM string attribute into a boolean.
 *
 * Useful for boolean HTML attributes and ARIA state attributes.
 */
export function normalizeBooleanAttribute(
  value: string | null | undefined,
): boolean {
  if (value === null || value === undefined) {
    return false;
  }

  const normalized = value.trim().toLowerCase();

  return (
    normalized === "" ||
    normalized === "true" ||
    normalized === "1"
  );
}

/**
 * Normalize an integer attribute.
 */
export function normalizeInteger(
  value: string | null | undefined,
): number | null {
  if (!value) {
    return null;
  }

  const parsed = Number.parseInt(value, 10);

  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Normalize a finite numeric value.
 */
export function normalizeNumber(
  value: string | number | null | undefined,
): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
}

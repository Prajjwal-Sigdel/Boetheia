/**
 * DATA NORMALIZATION (privacy) — redaction applied at the boundary where text
 * leaves the device (AI context). Raw captures stay local and unmodified.
 *
 * Automatic patterns catch emails and phone-like numbers. Names of people cannot
 * be detected reliably, so users list their own terms (their name, employer,
 * account id) and every occurrence is masked.
 */
export interface RedactionConfig {
  maskEmails: boolean;
  maskPhoneNumbers: boolean;
  /** Literal terms to mask, case-insensitive. */
  terms: string[];
}

export const DEFAULT_REDACTION: RedactionConfig = {
  maskEmails: true,
  maskPhoneNumbers: true,
  terms: [],
};

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// 8+ digits (ASCII or Devanagari) optionally separated by spaces, dots, dashes, brackets.
const PHONE = /(?<![\w])\+?[0-9\u0966-\u096F][0-9\u0966-\u096F\s().-]{6,}[0-9\u0966-\u096F](?![\w])/g;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function createRedactor(config: RedactionConfig): (text: string) => string {
  const terms = config.terms.map((t) => t.trim()).filter((t) => t.length >= 2);
  const termPattern = terms.length > 0 ? new RegExp(terms.map(escapeRegExp).join('|'), 'gi') : null;

  return (text: string): string => {
    let out = text;
    if (termPattern) out = out.replace(termPattern, '[redacted]');
    if (config.maskEmails) out = out.replace(EMAIL, '[email]');
    if (config.maskPhoneNumbers) out = out.replace(PHONE, '[phone]');
    return out;
  };
}

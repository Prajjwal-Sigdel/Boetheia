/**
 * URL HANDLING — one place that decides what a URL may look like in a snapshot.
 *
 *  - credentials are always removed
 *  - protocols other than http(s), mailto and tel are dropped
 *  - query parameters are kept (pagination, filters and ids are navigation
 *    information) but values of secret-looking parameters are replaced by REDACTED
 *  - fragments are kept only when they look like an in-page anchor or a hash
 *    route, never when they carry key=value pairs (OAuth-style tokens)
 */
import type { LinkDestination } from '../schema/raw.js';

const SENSITIVE_WORDS = new Set([
  'token', 'auth', 'authorization', 'key', 'secret', 'session', 'sid', 'password', 'passwd',
  'pwd', 'code', 'sig', 'signature', 'jwt', 'bearer', 'otp', 'email', 'phone', 'ssn',
]);

const FILE_TYPES = new Set([
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'txt', 'rtf', 'zip', 'rar', '7z',
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'mp3', 'mp4', 'mov', 'epub',
]);

const isSensitiveKey = (key: string): boolean =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((word) => SENSITIVE_WORDS.has(word));

const looksLikeSecret = (value: string): boolean =>
  value.length > 64 ||
  /^eyJ[\w-]+\./.test(value) ||
  /^(?=.*\d)(?=.*[A-Za-z])[A-Za-z0-9_-]{32,}$/.test(value);

export interface UrlDescription {
  href: string | null;
  destination: LinkDestination;
  fileType: string | null;
}

export interface UrlPolicy {
  describe(raw: string | null): UrlDescription;
  sanitize(url: URL): string;
  redactedCount(): number;
}

export function createUrlPolicy(keepQueryParams: boolean): UrlPolicy {
  let redacted = 0;

  const sanitize = (source: URL): string => {
    const url = new URL(source.href);
    url.username = '';
    url.password = '';

    if (!keepQueryParams) {
      url.search = '';
    } else if (url.search) {
      const kept = new URLSearchParams();
      url.searchParams.forEach((value, key) => {
        if (isSensitiveKey(key) || looksLikeSecret(value)) {
          kept.append(key, 'REDACTED');
          redacted++;
        } else {
          kept.append(key, value);
        }
      });
      url.search = kept.toString();
    }

    const fragment = url.hash.slice(1);
    if (fragment && (/[=&]/.test(fragment) || fragment.length > 80)) url.hash = '';
    return url.href;
  };

  const unsupported: UrlDescription = { href: null, destination: 'unsupported', fileType: null };

  const describe = (raw: string | null): UrlDescription => {
    if (!raw || !raw.trim()) return { href: null, destination: 'none', fileType: null };

    let abs: URL;
    try {
      abs = new URL(raw.trim(), document.baseURI);
    } catch {
      return unsupported;
    }

    switch (abs.protocol) {
      case 'javascript:':
        return { href: null, destination: 'script', fileType: null };
      case 'mailto:':
        return abs.pathname ? { href: sanitize(abs), destination: 'mailto', fileType: null } : unsupported;
      case 'tel:': {
        if (!abs.pathname) return unsupported;
        let number = abs.pathname;
        try {
          number = decodeURIComponent(number);
        } catch {
          /* keep encoded */
        }
        return { href: 'tel:' + number, destination: 'tel', fileType: null };
      }
      case 'http:':
      case 'https:':
        break;
      default:
        return unsupported;
    }

    const samePage =
      abs.origin === location.origin && abs.pathname === location.pathname && abs.search === location.search;
    const destination: LinkDestination = samePage
      ? 'same-page'
      : abs.origin === location.origin
        ? 'internal'
        : 'external';

    const extension = /\.([a-z0-9]{2,5})$/i.exec(abs.pathname)?.[1]?.toLowerCase() ?? null;
    return {
      href: sanitize(abs),
      destination,
      fileType: extension && FILE_TYPES.has(extension) ? extension : null,
    };
  };

  return { describe, sanitize, redactedCount: () => redacted };
}

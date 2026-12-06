/**
 * MESSAGING — the typed contract between extension pages (popup) and the
 * content script. Pure types plus one runtime guard: no chrome.* calls here, so
 * both sides can import it.
 */
import type { ObservedInteraction } from '../schema/behavior.js';
import type { CaptureOptions } from '../schema/options.js';
import type { ElementRef, RawSnapshot, ResolveMethod } from '../schema/raw.js';

export const PROTOCOL_VERSION = 1 as const;

export interface ContentProtocol {
  PING: {
    payload: unknown;
    response: { documentId: string; extractorVersion: string; recording: boolean };
  };
  CAPTURE: { payload: { options?: Partial<CaptureOptions> }; response: RawSnapshot };
  RECORDING_START: { payload: unknown; response: { recording: boolean } };
  RECORDING_STOP: { payload: unknown; response: { recording: boolean } };
  RECORDING_READ: { payload: unknown; response: ObservedInteraction[] };
  HIGHLIGHT: {
    payload: { ref: ElementRef };
    response: { found: boolean; method: ResolveMethod | null; ambiguous: boolean };
  };
  HIGHLIGHT_CLEAR: { payload: unknown; response: { cleared: true } };
}

export type ContentRequestType = keyof ContentProtocol;

export type ContentRequest = {
  [K in ContentRequestType]: { boetheia: typeof PROTOCOL_VERSION; type: K } & ContentProtocol[K]['payload'];
}[ContentRequestType];

export type ContentResponse<T> = { ok: true; data: T } | { ok: false; error: string };

const REQUEST_TYPES: ReadonlySet<string> = new Set<ContentRequestType>([
  'PING',
  'CAPTURE',
  'RECORDING_START',
  'RECORDING_STOP',
  'RECORDING_READ',
  'HIGHLIGHT',
  'HIGHLIGHT_CLEAR',
]);

export function isContentRequest(message: unknown): message is ContentRequest {
  if (typeof message !== 'object' || message === null) return false;
  const candidate = message as { boetheia?: unknown; type?: unknown };
  return (
    candidate.boetheia === PROTOCOL_VERSION &&
    typeof candidate.type === 'string' &&
    REQUEST_TYPES.has(candidate.type)
  );
}

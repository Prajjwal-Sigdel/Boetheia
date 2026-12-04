/**
 * STORAGE — where captured documents and settings live.
 *
 *  documents  chrome.storage.session: in memory only, cleared when the browser
 *             closes, never synced. Page structure is not kept longer than a
 *             browsing session.
 *  settings   chrome.storage.local: preferences only, never page content.
 */
import { DEFAULT_REDACTION, type RedactionConfig } from '../normalize/redact.js';
import type { BoetheiaDocument } from '../schema/document.js';
import type { CaptureOptions } from '../schema/options.js';
import { SCHEMA_VERSION } from '../schema/raw.js';

const docKey = (tabId: number): string => `boetheia:doc:${tabId}`;
const SETTINGS_KEY = 'boetheia:settings';

function isDocument(value: unknown): value is BoetheiaDocument {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<BoetheiaDocument>;
  return candidate.schemaVersion === SCHEMA_VERSION && candidate.raw?.layer === 'raw' && candidate.structure?.layer === 'structure';
}

export async function saveDocument(tabId: number, doc: BoetheiaDocument): Promise<void> {
  await chrome.storage.session.set({ [docKey(tabId)]: doc });
}

/** Returns null for missing documents and for ones written by an older schema. */
export async function loadDocument(tabId: number): Promise<BoetheiaDocument | null> {
  const stored = await chrome.storage.session.get(docKey(tabId));
  const value: unknown = stored[docKey(tabId)];
  return isDocument(value) ? value : null;
}

export async function clearDocument(tabId: number): Promise<void> {
  await chrome.storage.session.remove(docKey(tabId));
}

export interface Settings {
  capture: Partial<CaptureOptions>;
  redaction: RedactionConfig;
  /** Element budget for AI context text. */
  maxContextElements: number;
}

export const DEFAULT_SETTINGS: Settings = {
  capture: {},
  redaction: DEFAULT_REDACTION,
  maxContextElements: 250,
};

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  const value = stored[SETTINGS_KEY] as Partial<Settings> | undefined;
  return {
    capture: { ...DEFAULT_SETTINGS.capture, ...(value?.capture ?? {}) },
    redaction: { ...DEFAULT_REDACTION, ...(value?.redaction ?? {}) },
    maxContextElements: value?.maxContextElements ?? DEFAULT_SETTINGS.maxContextElements,
  };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await loadSettings()), ...patch };
  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}

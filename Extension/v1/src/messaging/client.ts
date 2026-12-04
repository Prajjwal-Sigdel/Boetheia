/**
 * MESSAGING (extension side) — injects the content script on demand and sends
 * typed requests to it. The only file that calls chrome.tabs / chrome.scripting.
 */
import { PROTOCOL_VERSION, type ContentProtocol, type ContentRequestType, type ContentResponse } from './protocol.js';

const CONTENT_FILE = 'dist/content.js';

type PayloadArgs<K extends ContentRequestType> = unknown extends ContentProtocol[K]['payload']
  ? []
  : [ContentProtocol[K]['payload']];

export async function request<K extends ContentRequestType>(
  tabId: number,
  type: K,
  ...payload: PayloadArgs<K>
): Promise<ContentProtocol[K]['response']> {
  const message = { boetheia: PROTOCOL_VERSION, type, ...((payload[0] as object | undefined) ?? {}) };
  const response = (await chrome.tabs.sendMessage(tabId, message)) as
    | ContentResponse<ContentProtocol[K]['response']>
    | undefined;
  if (!response) throw new Error('The page did not answer.');
  if (!response.ok) throw new Error(response.error);
  return response.data;
}

/** Make sure the content script is running in the tab (idempotent). */
export async function ensureContentScript(tabId: number): Promise<ContentProtocol['PING']['response']> {
  try {
    return await request(tabId, 'PING');
  } catch {
    // No listener yet: inject. Fails on browser-internal pages (chrome://, Web Store, PDF viewer).
    await chrome.scripting.executeScript({ target: { tabId }, files: [CONTENT_FILE] });
    return await request(tabId, 'PING');
  }
}

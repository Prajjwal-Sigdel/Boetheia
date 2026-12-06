/**
 * Content-script entry. Bundled to dist/content.js and injected on demand by
 * the popup (activeTab + scripting), so the extension has no standing access
 * to any site. Answers typed requests; does nothing else.
 */
import { EXTRACTOR_VERSION } from '../schema/raw.js';
import {
  isContentRequest,
  type ContentProtocol,
  type ContentRequest,
  type ContentResponse,
} from '../messaging/protocol.js';
import { readObservations, isRecording, startRecording, stopRecording } from './behavior-recorder.js';
import { captureSnapshot } from './capture.js';
import { clearHighlight, highlight } from './highlight.js';
import { currentDocumentId } from './identity.js';

type Handler = {
  [K in keyof ContentProtocol]: (
    request: Extract<ContentRequest, { type: K }>,
  ) => Promise<ContentProtocol[K]['response']> | ContentProtocol[K]['response'];
};

const handlers: Handler = {
  PING: () => ({
    documentId: currentDocumentId(),
    extractorVersion: EXTRACTOR_VERSION,
    recording: isRecording(),
  }),
  CAPTURE: (request) => captureSnapshot(request.options),
  RECORDING_START: () => ({ recording: startRecording() }),
  RECORDING_STOP: () => ({ recording: stopRecording() }),
  RECORDING_READ: () => readObservations(),
  HIGHLIGHT: (request) => highlight(request.ref),
  HIGHLIGHT_CLEAR: () => {
    clearHighlight();
    return { cleared: true };
  },
};

const marker = globalThis as typeof globalThis & { __boetheiaContentLoaded?: boolean };

// The popup injects this file whenever a ping fails; never register twice.
if (!marker.__boetheiaContentLoaded) {
  marker.__boetheiaContentLoaded = true;

  chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !isContentRequest(message)) return false;

    const run = handlers[message.type] as (request: ContentRequest) => unknown;
    Promise.resolve()
      .then(() => run(message))
      .then(
        (data) => sendResponse({ ok: true, data } satisfies ContentResponse<unknown>),
        (error: unknown) =>
          sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          } satisfies ContentResponse<never>),
      );
    return true; // keep the channel open for the async response
  });
}

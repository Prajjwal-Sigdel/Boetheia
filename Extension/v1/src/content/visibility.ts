/**
 * VISIBILITY — decides what is rendered, what is clipped, and what is in the
 * viewport. Clipping is delegated to the browser: two IntersectionObservers
 * (viewport as root, and the viewport inflated by 100000px) tell us, with the
 * engine's own overflow/clip maths, whether any part of an element can be seen
 * and whether it is merely scrolled out of view or hidden by an ancestor.
 */
import type { DocumentBox, ViewportInfo } from '../schema/raw.js';

export interface RenderedEntry {
  el: Element;
  rect: DOMRect;
}

export interface Measurement {
  /** Visible part intersects the viewport. */
  inView: Set<Element>;
  /** Not wholly clipped by an overflow ancestor (may still be off-screen). */
  unclipped: Set<Element>;
  /** False if IntersectionObserver was unavailable or timed out and rect maths was used. */
  reliable: boolean;
}

type CheckVisibility = (options?: { checkOpacity?: boolean; checkVisibilityCSS?: boolean }) => boolean;

/** The element's rect if it is rendered at all, else null. */
export function renderedRect(el: Element): DOMRect | null {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;

  const check = (el as Element & { checkVisibility?: CheckVisibility }).checkVisibility;
  if (typeof check === 'function') {
    if (!check.call(el, { checkOpacity: true, checkVisibilityCSS: true })) return null;
  } else {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return null;
  }
  return rect;
}

/**
 * An element whose visible part is a zero-area sliver (e.g. the first item of a
 * collapsed `max-height: 0` menu touching the clip edge) still reports
 * isIntersecting=true. Require real area, unless the element itself has none.
 */
function reallyVisible(record: IntersectionObserverEntry): boolean {
  if (!record.isIntersecting) return false;
  const own = record.boundingClientRect;
  if (own.width === 0 || own.height === 0) return true;
  return record.intersectionRect.width > 0 && record.intersectionRect.height > 0;
}

export function measureVisibility(entries: RenderedEntry[], timeoutMs: number): Promise<Measurement> {
  const inView = new Set<Element>();
  const unclipped = new Set<Element>();

  const rectFallback = (): Measurement => {
    for (const { el, rect } of entries) {
      unclipped.add(el);
      if (rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth) {
        inView.add(el);
      }
    }
    return { inView, unclipped, reliable: false };
  };

  if (entries.length === 0) return Promise.resolve({ inView, unclipped, reliable: true });
  if (typeof IntersectionObserver === 'undefined') return Promise.resolve(rectFallback());

  return new Promise<Measurement>((resolve) => {
    const total = entries.length;
    const reportedView = new Set<Element>();
    const reportedWide = new Set<Element>();
    let finished = false;

    const finish = (reliable: boolean): void => {
      if (finished) return;
      finished = true;
      viewObserver.disconnect();
      wideObserver.disconnect();
      clearTimeout(timer);
      if (reliable) resolve({ inView, unclipped, reliable: true });
      else {
        inView.clear();
        unclipped.clear();
        resolve(rectFallback());
      }
    };

    const viewObserver = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          reportedView.add(record.target);
          if (reallyVisible(record)) inView.add(record.target);
        }
        if (reportedView.size >= total && reportedWide.size >= total) finish(true);
      },
      { threshold: 0 },
    );

    const wideObserver = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          reportedWide.add(record.target);
          if (reallyVisible(record)) unclipped.add(record.target);
        }
        if (reportedView.size >= total && reportedWide.size >= total) finish(true);
      },
      { rootMargin: '100000px', threshold: 0 },
    );

    const timer = setTimeout(() => finish(false), timeoutMs);

    for (const { el } of entries) {
      viewObserver.observe(el);
      wideObserver.observe(el);
    }
  });
}

export function boxOf(rect: DOMRect, scrollX: number, scrollY: number): DocumentBox {
  return {
    x: Math.round(rect.left + scrollX),
    y: Math.round(rect.top + scrollY),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}

export function readViewport(): ViewportInfo {
  const doc = document.documentElement;
  const body = document.body;
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    scrollX: Math.round(window.scrollX),
    scrollY: Math.round(window.scrollY),
    documentWidth: Math.max(doc.scrollWidth, body?.scrollWidth ?? 0),
    documentHeight: Math.max(doc.scrollHeight, body?.scrollHeight ?? 0),
    devicePixelRatio: window.devicePixelRatio,
  };
}

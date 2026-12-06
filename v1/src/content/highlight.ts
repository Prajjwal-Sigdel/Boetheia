/**
 * HIGHLIGHT — shows a person where an element is. It outlines; it never clicks.
 * The overlay lives in a closed shadow root, ignores pointer events, and is
 * tagged so the inspector and recorder skip it.
 */
import type { ElementRef, ResolveMethod } from '../schema/raw.js';
import { OVERLAY_ATTR } from './dom-walker.js';
import { resolveElement } from './identity.js';

const AUTO_CLEAR_MS = 8000;

let host: HTMLElement | null = null;
let teardown: (() => void) | null = null;

export function clearHighlight(): void {
  teardown?.();
  teardown = null;
  host?.remove();
  host = null;
}

export function highlight(ref: ElementRef): { found: boolean; method: ResolveMethod | null; ambiguous: boolean } {
  clearHighlight();
  const resolution = resolveElement(ref);
  const target = resolution.element;
  if (!target) return { found: false, method: null, ambiguous: resolution.ambiguous };

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });

  host = document.createElement('div');
  host.setAttribute(OVERLAY_ATTR, '');
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
  const shadow = host.attachShadow({ mode: 'closed' });
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;box-sizing:border-box;border:3px solid #ff5a1f;border-radius:6px;' +
    'box-shadow:0 0 0 4px rgba(255,90,31,.25);transition:all .12s ease-out;';
  shadow.append(box);
  document.documentElement.append(host);

  let frame = 0;
  const place = (): void => {
    frame = 0;
    const rect = target.getBoundingClientRect();
    box.style.left = `${rect.left - 4}px`;
    box.style.top = `${rect.top - 4}px`;
    box.style.width = `${rect.width + 8}px`;
    box.style.height = `${rect.height + 8}px`;
  };
  const schedule = (): void => {
    if (!frame) frame = requestAnimationFrame(place);
  };

  place();
  window.addEventListener('scroll', schedule, true);
  window.addEventListener('resize', schedule);
  const timer = window.setTimeout(clearHighlight, AUTO_CLEAR_MS);

  teardown = () => {
    window.removeEventListener('scroll', schedule, true);
    window.removeEventListener('resize', schedule);
    clearTimeout(timer);
    if (frame) cancelAnimationFrame(frame);
  };

  return { found: true, method: resolution.method, ambiguous: false };
}

import type { ElementKind } from './raw.js';

/**
 * Knobs for the raw capture. Everything here controls HOW MUCH is observed,
 * never WHAT it means. Defaults are the privacy-minimal choice.
 */
export interface CaptureOptions {
  /**
   * Record checked state of checkboxes / radios / switches.
   * Off by default: that state is something the user entered.
   */
  includeControlState: boolean;
  /** Keep (sanitised) query parameters on URLs. Secrets are redacted either way. */
  keepQueryParams: boolean;
  /** Per-kind item caps. In-viewport items may exceed the cap by `viewportExtra`. */
  limits: Record<ElementKind, number>;
  viewportExtra: number;
  maxNameLength: number;
  maxDescriptionLength: number;
  /** Soft deadline for the whole capture. */
  timeBudgetMs: number;
  /** How long to wait for IntersectionObserver before falling back to rect maths. */
  observerTimeoutMs: number;
}

export const DEFAULT_CAPTURE_OPTIONS: CaptureOptions = {
  includeControlState: false,
  keepQueryParams: true,
  limits: {
    landmark: 100,
    heading: 300,
    link: 400,
    button: 150,
    'form-control': 120,
    form: 30,
    widget: 150,
    dialog: 20,
    container: 150,
    frame: 30,
  },
  viewportExtra: 100,
  maxNameLength: 200,
  maxDescriptionLength: 200,
  timeBudgetMs: 2500,
  observerTimeoutMs: 800,
};

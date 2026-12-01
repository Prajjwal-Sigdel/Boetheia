/**
 * Shape of the data the page inspector returns.
 *
 * Everything here is plain JSON so it can cross the boundary between the web
 * page and the extension (and later be sent to the context engine or an AI).
 */

/** Where an accessible name came from (helps debugging and element matching). */
export type NameSource =
  | 'aria-labelledby'
  | 'aria-label'
  | 'label'
  | 'alt'
  | 'value'
  | 'content'
  | 'title'
  | 'placeholder'
  | 'none';

export interface HeadingInfo {
  level: number;
  name: string;
}

export interface LandmarkInfo {
  /** ARIA landmark role: navigation, main, banner, contentinfo, region, ... */
  role: string;
  /** Accessible name, if the landmark has one (e.g. "Primary menu"). */
  name: string;
}

export interface LinkInfo {
  role: 'link';
  name: string;
  nameSource: NameSource;
  /** Absolute URL with query string and credentials removed; null if none. */
  href: string | null;
  external: boolean;
  /** Role of the nearest enclosing landmark, e.g. "navigation" or "footer". */
  landmark: string | null;
  inViewport: boolean;
}

export interface ButtonInfo {
  role: 'button';
  name: string;
  nameSource: NameSource;
  tag: string;
  /** "submit", "button", "reset" ... when known. */
  type: string | null;
  disabled: boolean;
  /** aria-expanded state, or null if the button does not expose one. */
  expanded: boolean | null;
  landmark: string | null;
  inViewport: boolean;
}

/** A form control. Deliberately has NO field for the entered value. */
export interface FormControlInfo {
  role: string;
  tag: string;
  inputType: string | null;
  name: string;
  nameSource: NameSource;
  required: boolean;
  disabled: boolean;
  readOnly: boolean;
  placeholder: string | null;
  autocomplete: string | null;
  landmark: string | null;
  inViewport: boolean;
}

export interface PageSnapshot {
  capturedAt: string;
  page: {
    title: string;
    /** Page URL without query string or fragment. */
    url: string;
    lang: string | null;
  };
  headings: HeadingInfo[];
  landmarks: LandmarkInfo[];
  links: LinkInfo[];
  buttons: ButtonInfo[];
  formControls: FormControlInfo[];
  /** Lists that hit the item cap, e.g. { links: true }. */
  truncated: Record<string, boolean>;
}

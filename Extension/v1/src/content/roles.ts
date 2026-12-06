/**
 * ACCESSIBILITY (roles) — explicit and implicit ARIA roles, and which kind of
 * raw element each role becomes. Purely structural; says nothing about purpose.
 */
import type { ContainerRole, ElementKind } from '../schema/raw.js';

export interface RoleInfo {
  role: string;
  source: 'explicit' | 'implicit';
}

export const FORM_ROLES: ReadonlySet<string> = new Set([
  'textbox',
  'searchbox',
  'combobox',
  'listbox',
  'checkbox',
  'radio',
  'switch',
  'slider',
  'spinbutton',
]);

export const WIDGET_ROLES: ReadonlySet<string> = new Set([
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
]);

export const DIALOG_ROLES: ReadonlySet<string> = new Set(['dialog', 'alertdialog']);

/** `form` is included for non-<form> elements that declare role="form". */
export const LANDMARK_ROLES: ReadonlySet<string> = new Set([
  'banner',
  'complementary',
  'contentinfo',
  'main',
  'navigation',
  'region',
  'search',
  'form',
]);

const CONTAINER_ROLE_LIST: ContainerRole[] = [
  'list',
  'table',
  'grid',
  'group',
  'radiogroup',
  'tablist',
  'tabpanel',
  'menu',
  'menubar',
  'toolbar',
  'tree',
  'article',
  'figure',
  'alert',
  'status',
  'log',
];
export const CONTAINER_ROLES: ReadonlySet<string> = new Set<string>(CONTAINER_ROLE_LIST);

const INPUT_ROLES: Record<string, string> = {
  button: 'button',
  submit: 'button',
  reset: 'button',
  image: 'button',
  file: 'button',
  checkbox: 'checkbox',
  radio: 'radio',
  range: 'slider',
  number: 'spinbutton',
  search: 'searchbox',
  email: 'textbox',
  tel: 'textbox',
  text: 'textbox',
  url: 'textbox',
  password: 'textbox',
  date: 'textbox',
  'datetime-local': 'textbox',
  month: 'textbox',
  time: 'textbox',
  week: 'textbox',
};

export function isNativeControl(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'select' || tag === 'textarea';
}

export function getRoleInfo(el: Element): RoleInfo | null {
  const explicit = el.getAttribute('role')?.trim().split(/\s+/)[0]?.toLowerCase();
  if (explicit) return { role: explicit, source: 'explicit' };

  const implicit = implicitRole(el);
  return implicit ? { role: implicit, source: 'implicit' } : null;
}

function implicitRole(el: Element): string | null {
  const tag = el.tagName.toLowerCase();
  if (/^h[1-6]$/.test(tag)) return 'heading';

  switch (tag) {
    case 'a':
    case 'area':
      return el.hasAttribute('href') ? 'link' : null;
    case 'button':
      return 'button';
    case 'summary':
      return el.parentElement?.tagName === 'DETAILS' ? 'button' : null;
    case 'textarea':
      return 'textbox';
    case 'select': {
      const select = el as HTMLSelectElement;
      return select.multiple || select.size > 1 ? 'listbox' : 'combobox';
    }
    case 'input': {
      const input = el as HTMLInputElement;
      const role = INPUT_ROLES[input.type] ?? null;
      if (role === 'textbox' && input.hasAttribute('list')) return 'combobox';
      return role;
    }
    case 'nav':
      return 'navigation';
    case 'main':
      return 'main';
    case 'aside':
      return 'complementary';
    case 'search':
      return 'search';
    case 'form':
      return 'form';
    case 'section':
      return 'region';
    case 'header':
      return el.closest('article, aside, main, nav, section') ? null : 'banner';
    case 'footer':
      return el.closest('article, aside, main, nav, section') ? null : 'contentinfo';
    case 'dialog':
      return 'dialog';
    case 'ul':
    case 'ol':
    case 'menu':
      return 'list';
    case 'table':
      return 'table';
    case 'fieldset':
      return 'group';
    case 'article':
      return 'article';
    case 'figure':
      return 'figure';
    case 'iframe':
    case 'frame':
      return 'iframe';
    default:
      break;
  }

  if (el instanceof HTMLElement && el.hasAttribute('contenteditable') && el.isContentEditable) {
    return 'textbox';
  }
  return null;
}

/** Which raw element kind a (tag, role) pair becomes, or null if it is not captured. */
export function kindOf(el: Element, role: string): ElementKind | null {
  const tag = el.tagName.toLowerCase();
  if (tag === 'iframe' || tag === 'frame') return 'frame';
  if (tag === 'form') return 'form';
  if (role === 'heading') return 'heading';
  if (role === 'link') return 'link';
  if (role === 'button') return 'button';
  if (FORM_ROLES.has(role)) return 'form-control';
  if (WIDGET_ROLES.has(role)) return 'widget';
  if (DIALOG_ROLES.has(role)) return 'dialog';
  if (LANDMARK_ROLES.has(role)) return 'landmark';
  if (CONTAINER_ROLES.has(role)) return 'container';
  return null;
}

/**
 * CONTAINERS — lists, tables, groups and live regions. Captured for hierarchy
 * and counts only. Cell contents and alert text are never read.
 */
import type { RawContainer } from '../schema/raw.js';
import { clean, clipText, contentText } from './accessibility.js';

export interface ContainerDetails {
  itemCount: number | null;
  table: RawContainer['table'];
  live: RawContainer['live'];
}

const LIST_LIKE = new Set(['list', 'menu', 'menubar', 'tablist', 'toolbar', 'tree', 'radiogroup']);

/** Returns null when the container is empty and not worth capturing. */
export function containerDetails(el: Element, role: string): ContainerDetails | null {
  const tag = el.tagName.toLowerCase();
  let itemCount: number | null = null;
  let table: RawContainer['table'] = null;

  if (LIST_LIKE.has(role)) {
    itemCount =
      tag === 'ul' || tag === 'ol' || tag === 'menu'
        ? Array.from(el.children).filter((child) => child.tagName === 'LI').length
        : el.children.length;
    if (itemCount === 0) return null;
  }

  if (role === 'table' || role === 'grid') {
    if (el instanceof HTMLTableElement) {
      const rowCount = el.rows.length;
      if (rowCount === 0) return null;
      const headerRow = el.tHead?.rows[0] ?? el.rows[0];
      const headerCells = headerRow ? Array.from(headerRow.cells) : [];
      const columnHeaders = headerCells
        .filter((cell) => cell.tagName === 'TH')
        .slice(0, 20)
        .map((cell) => clipText(clean(contentText(cell)), 60).text)
        .filter((text) => text.length > 0);
      let columnCount = 0;
      for (const row of Array.from(el.rows).slice(0, 3)) columnCount = Math.max(columnCount, row.cells.length);
      table = { rowCount, columnCount, columnHeaders };
    } else {
      const rows = Number(el.getAttribute('aria-rowcount'));
      const cols = Number(el.getAttribute('aria-colcount'));
      if (rows > 0 || cols > 0) table = { rowCount: rows > 0 ? rows : 0, columnCount: cols > 0 ? cols : 0, columnHeaders: [] };
    }
  }

  const ariaLive = el.getAttribute('aria-live');
  const live: RawContainer['live'] =
    role === 'alert'
      ? 'assertive'
      : role === 'status' || role === 'log'
        ? 'polite'
        : ariaLive === 'assertive' || ariaLive === 'polite'
          ? ariaLive
          : null;

  return { itemCount, table, live };
}

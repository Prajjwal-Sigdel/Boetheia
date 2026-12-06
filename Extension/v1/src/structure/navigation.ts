/**
 * NAVIGATION — derives link groupings and destinations from raw facts.
 * "Navigation region" means the SITE declared a navigation landmark; "link
 * list" means a list made mostly of links. Neither claims to know that a
 * cluster of links is "the main menu": that is an AI-layer judgement.
 */
import type { RawElement, RawLink, RawSnapshot } from '../schema/raw.js';
import type {
  Breadcrumb,
  ElementContext,
  LinkList,
  LinkTarget,
  NavigationModel,
  NavigationRegion,
} from '../schema/structure.js';

const BREADCRUMB_NAME = /breadcrumb/i;
const EARLY_ELEMENT_WINDOW = 12;
const MAX_TARGETS = 300;

export function buildNavigation(raw: RawSnapshot, context: Record<string, ElementContext>): NavigationModel {
  const links = raw.elements.filter((element): element is RawLink => element.kind === 'link');

  // Declared navigation landmarks
  const navigationRegions: NavigationRegion[] = [];
  let breadcrumb: Breadcrumb | null = null;
  for (const element of raw.elements) {
    if (element.kind !== 'landmark' || element.role !== 'navigation') continue;
    const inside = links.filter((link) => context[link.id]?.landmarkId === element.id);
    navigationRegions.push({ landmarkId: element.id, name: element.name.text, linkIds: inside.map((l) => l.id) });
    if (!breadcrumb && BREADCRUMB_NAME.test(element.name.text)) {
      breadcrumb = {
        landmarkId: element.id,
        linkIds: inside.map((l) => l.id),
        currentLinkId: inside.find((l) => l.states.current !== null)?.id ?? null,
      };
    }
  }

  // Lists that are mostly links
  const linkLists: LinkList[] = [];
  const linksByContainer = new Map<string, RawLink[]>();
  for (const link of links) {
    const containerId = context[link.id]?.containerId;
    if (!containerId) continue;
    const group = linksByContainer.get(containerId);
    if (group) group.push(link);
    else linksByContainer.set(containerId, [link]);
  }
  const elementById = new Map<string, RawElement>(raw.elements.map((e) => [e.id, e]));
  for (const [containerId, inside] of linksByContainer) {
    const container = elementById.get(containerId);
    if (!container || container.kind !== 'container' || container.role !== 'list') continue;
    const itemCount = container.itemCount ?? 0;
    if (inside.length >= 3 && itemCount > 0 && inside.length / itemCount >= 0.6) {
      linkLists.push({ containerId, linkIds: inside.map((l) => l.id), itemCount });
    }
  }

  // Early same-page anchors (skip links and the like)
  const earlyAnchorLinkIds = links
    .filter((link) => link.destination === 'same-page' && link.order < EARLY_ELEMENT_WINDOW)
    .map((link) => link.id);

  // Unique destinations
  const targets = new Map<string, LinkTarget>();
  for (const link of links) {
    if (!link.href) continue;
    const existing = targets.get(link.href);
    if (existing) {
      existing.linkIds.push(link.id);
      if (link.name.text && !existing.labels.includes(link.name.text) && existing.labels.length < 3) {
        existing.labels.push(link.name.text);
      }
    } else if (targets.size < MAX_TARGETS) {
      targets.set(link.href, {
        href: link.href,
        destination: link.destination,
        fileType: link.fileType,
        linkIds: [link.id],
        labels: link.name.text ? [link.name.text] : [],
      });
    }
  }

  return {
    currentUrl: raw.page.url,
    navigationRegions,
    linkLists,
    breadcrumb,
    earlyAnchorLinkIds,
    targets: [...targets.values()],
    relLinks: raw.page.relLinks,
  };
}

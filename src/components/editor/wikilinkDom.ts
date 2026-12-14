export type AnchorAction =
  | { kind: "wikilink"; target: string; section?: string }
  | { kind: "broken"; target: string; label: string }
  | { kind: "external"; href: string }
  | { kind: "ignore" };

export interface AnchorLike {
  classList: { contains(token: string): boolean };
  getAttribute(name: string): string | null;
  textContent: string | null;
}

export interface HeadingLike {
  textContent: string | null;
  scrollIntoView?: (options?: ScrollIntoViewOptions) => void;
}

export interface HeadingContainerLike {
  querySelectorAll(selectors: string): ArrayLike<HeadingLike>;
}

/**
 * Classifies an `<a>` click according to the `003-markdown-and-links` HTML contract:
 * - Valid wikilink: `a.wikilink` without `wikilink-broken` or `data-broken="true"`
 * - Broken wikilink: `a.wikilink-broken` or `data-broken="true"`
 * - External link: non-wikilink `<a>` with `href`
 */
export function classifyAnchorClick(anchor: AnchorLike): AnchorAction {
  const isWikilink = anchor.classList.contains("wikilink");
  const isBroken =
    anchor.classList.contains("wikilink-broken") ||
    anchor.getAttribute("data-broken") === "true";

  if (isWikilink || isBroken) {
    const target = anchor.getAttribute("data-target")?.trim() ?? "";
    const label = anchor.textContent?.trim() ?? target;
    if (isBroken) {
      return { kind: "broken", target: target || label, label };
    }
    if (target.length === 0) {
      return { kind: "ignore" };
    }
    const section = anchor.getAttribute("data-section")?.trim();
    return section && section.length > 0
      ? { kind: "wikilink", target, section }
      : { kind: "wikilink", target };
  }

  const href = anchor.getAttribute("href")?.trim() ?? "";
  if (href.length === 0 || href === "#") {
    return { kind: "ignore" };
  }
  return { kind: "external", href };
}

/**
 * Normalizes heading text and `#section` fragments for matching without `id` attributes
 * (case-insensitive, diacritics stripped, punctuation/hyphens/spaces collapsed).
 */
export function normalizeSectionText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_]+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function findHeadingElement<T extends HeadingLike>(
  container: { querySelectorAll(selectors: string): ArrayLike<T> },
  section: string,
): T | null {
  const wanted = normalizeSectionText(section);
  if (wanted.length === 0) return null;

  const headings = container.querySelectorAll("h1, h2, h3, h4, h5, h6");
  for (let i = 0; i < headings.length; i += 1) {
    const heading = headings[i];
    const text = normalizeSectionText(heading.textContent ?? "");
    if (text === wanted) {
      return heading;
    }
  }
  return null;
}

export interface ScrollableHeadingLike extends HeadingLike {
  scrollIntoView?: (options?: ScrollIntoViewOptions) => void;
}

/**
 * Scrolls to `pendingSection` and invokes `onSectionScrolled` only once the note
 * has finished loading and rendered HTML is non-empty.
 */
export function scrollToPendingSection<T extends ScrollableHeadingLike>(
  container: { querySelectorAll(selectors: string): ArrayLike<T> } | null,
  pendingSection: string | null | undefined,
  isLoading: boolean,
  html: string,
  onSectionScrolled?: () => void,
): boolean {
  if (!pendingSection || !container || isLoading || html.length === 0) {
    return false;
  }
  const heading = findHeadingElement(container, pendingSection);
  if (heading && typeof heading.scrollIntoView === "function") {
    heading.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  onSectionScrolled?.();
  return true;
}

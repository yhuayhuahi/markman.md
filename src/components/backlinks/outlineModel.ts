export interface OutlineHeadingItem {
  id: string;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  text: string;
  line: number;
}

function slugifyHeading(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-") || "seccion"
  );
}

/**
 * Extracts Markdown headings (H1-H6) from `markdown`, skipping YAML frontmatter
 * and ``` / ~~~ fenced code blocks.
 */
export function extractOutlineHeadings(markdown: string): OutlineHeadingItem[] {
  const lines = markdown.split(/\r?\n/);
  const headings: OutlineHeadingItem[] = [];
  const seenIds = new Map<string, number>();

  let index = 0;
  // Skip YAML frontmatter if present at line 1
  if (lines.length >= 2 && lines[0].trim() === "---") {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === "---") {
        index = i + 1;
        break;
      }
    }
  }

  let activeFence: string | null = null;

  for (let i = index; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    const fenceMatch = trimmed.match(/^(```+|~~~+)/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (activeFence === null) {
        activeFence = marker;
      } else if (activeFence === marker) {
        activeFence = null;
      }
      continue;
    }

    if (activeFence !== null) continue;

    const headingMatch = raw.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!headingMatch) continue;

    const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
    const text = headingMatch[2].trim();
    if (!text) continue;

    const baseId = slugifyHeading(text);
    const count = seenIds.get(baseId) ?? 0;
    seenIds.set(baseId, count + 1);
    const id = count === 0 ? baseId : `${baseId}-${count + 1}`;

    headings.push({
      id,
      level,
      text,
      line: i + 1,
    });
  }

  return headings;
}

import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyAnchorClick,
  findHeadingElement,
  normalizeSectionText,
  scrollToPendingSection,
  type AnchorLike,
} from "./wikilinkDom.ts";

function makeAnchor(
  classes: string[],
  attrs: Record<string, string>,
  textContent: string,
): AnchorLike {
  const classSet = new Set(classes);
  return {
    classList: {
      contains: (token: string) => classSet.has(token),
    },
    getAttribute: (name: string) => attrs[name] ?? null,
    textContent,
  };
}

test("US3: classifyAnchorClick handles valid 003 wikilinks with optional data-section", () => {
  const simple = makeAnchor(
    ["wikilink"],
    { href: "#", "data-target": "projects/alpha.md" },
    "Alpha",
  );
  assert.deepEqual(classifyAnchorClick(simple), {
    kind: "wikilink",
    target: "projects/alpha.md",
  });

  const withSection = makeAnchor(
    ["wikilink"],
    { href: "#", "data-target": "projects/alpha.md", "data-section": "Introducción" },
    "Ir a intro",
  );
  assert.deepEqual(classifyAnchorClick(withSection), {
    kind: "wikilink",
    target: "projects/alpha.md",
    section: "Introducción",
  });
});

test("US3: classifyAnchorClick detects broken wikilinks via wikilink-broken or data-broken=true", () => {
  const broken = makeAnchor(
    ["wikilink", "wikilink-broken"],
    { href: "#", "data-target": "nota-inexistente", "data-broken": "true" },
    "nota-inexistente",
  );
  assert.deepEqual(classifyAnchorClick(broken), {
    kind: "broken",
    target: "nota-inexistente",
    label: "nota-inexistente",
  });
});

test("US3: classifyAnchorClick identifies external links so WebView navigation is prevented", () => {
  const ext = makeAnchor([], { href: "https://example.com" }, "Example");
  assert.deepEqual(classifyAnchorClick(ext), {
    kind: "external",
    href: "https://example.com",
  });

  const mail = makeAnchor([], { href: "mailto:dev@example.com" }, "Email");
  assert.deepEqual(classifyAnchorClick(mail), {
    kind: "external",
    href: "mailto:dev@example.com",
  });
});

test("US3: findHeadingElement matches h1-h6 by normalized text without requiring id attributes", () => {
  assert.equal(normalizeSectionText("Introducción — Fase 1"), "introduccion fase 1");

  const headings = [
    { textContent: "Resumen General" },
    { textContent: "Introducción — Fase 1" },
    { textContent: "Conclusión" },
  ];
  const container = {
    querySelectorAll: () => headings,
  };

  const matched = findHeadingElement(container, "introduccion-fase-1");
  assert.equal(matched, headings[1]);
  assert.equal(findHeadingElement(container, "no-existe"), null);
});

test("FR-010 / US3: scrollToPendingSection waits until loading finishes and HTML is non-empty", () => {
  let scrolledCount = 0;
  let clearedCount = 0;
  const headings = [
    {
      textContent: "Sección Objetivo",
      scrollIntoView: () => {
        scrolledCount += 1;
      },
    },
  ];
  const container = { querySelectorAll: () => headings };

  // Still loading with empty HTML -> must NOT scroll or clear pendingSection
  assert.equal(
    scrollToPendingSection(container, "Sección Objetivo", true, "", () => {
      clearedCount += 1;
    }),
    false,
  );
  assert.equal(scrolledCount, 0);
  assert.equal(clearedCount, 0);

  // Loading finished but HTML still empty -> must NOT clear pendingSection
  assert.equal(
    scrollToPendingSection(container, "Sección Objetivo", false, "", () => {
      clearedCount += 1;
    }),
    false,
  );
  assert.equal(scrolledCount, 0);
  assert.equal(clearedCount, 0);

  // Rendered HTML arrives -> scrolls to heading and clears pendingSection
  assert.equal(
    scrollToPendingSection(
      container,
      "Sección Objetivo",
      false,
      "<h2>Sección Objetivo</h2>",
      () => {
        clearedCount += 1;
      },
    ),
    true,
  );
  assert.equal(scrolledCount, 1);
  assert.equal(clearedCount, 1);
});

import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mapBacklinksToDisplay, toBacklinkDisplayItem } from "./backlinksModel.ts";

register(new URL("../editor/tsxTestLoader.mjs", import.meta.url).href);

const { BacklinksPanel } = await import("./BacklinksPanel.tsx");
const { computeVisualEdgeWidth, computeVisualNodeRadius } = await import("./GraphView.tsx");

test("US3: mapBacklinksToDisplay extracts title without .md and folder prefix", () => {
  assert.deepEqual(toBacklinkDisplayItem("index.md"), {
    path: "index.md",
    title: "index",
    folder: "",
  });

  assert.deepEqual(mapBacklinksToDisplay(["projects/alpha.md", "notes/2026/plan.md"]), [
    { path: "projects/alpha.md", title: "alpha", folder: "projects" },
    { path: "notes/2026/plan.md", title: "plan", folder: "notes/2026" },
  ]);
});

test("US3: BacklinksPanel renders global empty state when activePath is null", () => {
  const html = renderToStaticMarkup(
    createElement(BacklinksPanel, {
      activePath: null,
      backlinks: [],
      brokenLinks: [],
      onSelectNote: () => {},
    }),
  );
  assert.match(html, /data-testid="backlinks-empty-global"/);
  assert.match(html, /Selecciona una nota/);
});

test("US3: BacklinksPanel renders differentiated incoming backlinks and broken links with counts", () => {
  const html = renderToStaticMarkup(
    createElement(BacklinksPanel, {
      activePath: "projects/alpha.md",
      backlinks: ["index.md", "journal/today.md"],
      brokenLinks: ["nota-pendiente"],
      onSelectNote: () => {},
    }),
  );

  assert.match(html, /Backlinks entrantes/);
  assert.match(html, />2</);
  assert.match(html, /index/);
  assert.match(html, /today/);
  assert.match(html, /journal/);

  assert.match(html, /Enlaces rotos/);
  assert.match(html, />1</);
  assert.match(html, /\[\[nota-pendiente\]\]/);
  assert.match(html, /Sin crear/);
});

test("US3: BacklinksPanel renders clean empty messages for empty sections", () => {
  const html = renderToStaticMarkup(
    createElement(BacklinksPanel, {
      activePath: "index.md",
      backlinks: [],
      brokenLinks: [],
      onSelectNote: () => {},
    }),
  );

  assert.match(html, /Ninguna otra nota enlaza hacia esta nota todavía/);
  assert.match(html, /No se detectaron enlaces rotos en esta nota/);
});

test("FR-012: BacklinksPanel renders topbar with collapse button when onCollapse is provided", () => {
  const html = renderToStaticMarkup(
    createElement(BacklinksPanel, {
      activePath: "index.md",
      backlinks: [],
      brokenLinks: [],
      onSelectNote: () => {},
      onCollapse: () => {},
    }),
  );

  assert.match(html, /mm-backlinks-topbar/);
  assert.match(html, /Ocultar panel de relaciones/);
  assert.match(html, /Backlinks/);
  assert.match(html, /Outline/);
  assert.match(html, /Grafo/);
});

const { extractOutlineHeadings } = await import("./outlineModel.ts");
const { computeDeterministicGraphLayout, buildAdjacencyLookup } = await import(
  "./graphLayout.ts"
);
const { GraphView } = await import("./GraphView.tsx");

test("US5: extractOutlineHeadings skips YAML frontmatter and fenced code blocks", () => {
  const md = [
    "---",
    "title: Test",
    "# Not a heading in frontmatter",
    "---",
    "# Main Title",
    "```markdown",
    "# Heading inside code",
    "```",
    "~~~",
    "## Also inside fence",
    "~~~",
    "## Sub Section",
    "### Detail",
    "## Sub Section",
  ].join("\n");

  const headings = extractOutlineHeadings(md);
  assert.equal(headings.length, 4);
  assert.deepEqual(
    headings.map((h) => ({ level: h.level, text: h.text, id: h.id })),
    [
      { level: 1, text: "Main Title", id: "main-title" },
      { level: 2, text: "Sub Section", id: "sub-section" },
      { level: 3, text: "Detail", id: "detail" },
      { level: 2, text: "Sub Section", id: "sub-section-2" },
    ],
  );
});

test("US5: BacklinksPanel renders Outline H1-H6 when defaultTab='outline'", () => {
  const html = renderToStaticMarkup(
    createElement(BacklinksPanel, {
      activePath: "index.md",
      backlinks: [],
      brokenLinks: [],
      markdownContent: "# Inicio\n## Detalles",
      defaultTab: "outline",
      onSelectNote: () => {},
    }),
  );
  assert.match(html, /data-testid="outline-panel"/);
  assert.match(html, /mm-outline-level-1/);
  assert.match(html, /mm-outline-level-2/);
  assert.match(html, /Inicio/);
  assert.match(html, /Detalles/);
});

test("FR-015: BacklinksPanel renders dedicated Search tab with tooltip titles even when activePath is null", () => {
  const html = renderToStaticMarkup(
    createElement(BacklinksPanel, {
      activePath: null,
      backlinks: [],
      brokenLinks: [],
      defaultTab: "search",
      onSelectNote: () => {},
    }),
  );
  assert.match(html, /data-testid="right-search-panel"/);
  assert.match(html, /title="Buscar en la bóveda"/);
  assert.match(html, /aria-label="Buscar notas"/);
});

test("US5: graphLayout computes deterministic coordinates and adjacency for tag highlighting", () => {
  const nodes = [
    { id: "index.md", label: "index", kind: "note" as const, degree: 2 },
    { id: "projects/alpha.md", label: "alpha", kind: "note" as const, degree: 1 },
    { id: "tag:rust", label: "#rust", kind: "tag" as const, degree: 2 },
  ];
  const edges = [
    { source: "index.md", target: "projects/alpha.md", kind: "wikilink" as const },
    { source: "index.md", target: "tag:rust", kind: "tag" as const },
    { source: "projects/alpha.md", target: "tag:rust", kind: "tag" as const },
  ];

  const layout1 = computeDeterministicGraphLayout(nodes, edges, { centerNodeId: "index.md" });
  const layout2 = computeDeterministicGraphLayout(nodes, edges, { centerNodeId: "index.md" });
  assert.deepEqual(layout1.nodes, layout2.nodes);
  assert.equal(layout1.nodeById.get("index.md")?.x, 320);

  const adj = buildAdjacencyLookup(edges);
  assert.equal(adj.get("tag:rust")?.has("index.md"), true);
  assert.equal(adj.get("tag:rust")?.has("projects/alpha.md"), true);
});

test("US5: GraphView renders local and global containers with tag toggle and zoom controls", () => {
  const html = renderToStaticMarkup(
    createElement(GraphView, {
      mode: "global",
      onSelectNote: () => {},
    }),
  );
  assert.match(html, /data-testid="graph-view-global"/);
  assert.match(html, /Etiquetas/);
  assert.match(html, /Acercar grafo/);
  assert.match(html, /Restablecer vista/);
});

test("FR-020: global graph layout separates nodes deterministically with finite coordinates", () => {
  const nodes = Array.from({ length: 16 }, (_, idx) => ({
    id: `note-${idx}.md`,
    label: `Note ${idx}`,
    kind: "note" as const,
    degree: idx % 4,
  }));
  const edges = [
    { source: "note-0.md", target: "note-1.md", kind: "wikilink" as const },
    { source: "note-1.md", target: "note-2.md", kind: "wikilink" as const },
    { source: "note-3.md", target: "note-4.md", kind: "wikilink" as const },
  ];

  const layoutA = computeDeterministicGraphLayout(nodes, edges, { centerNodeId: null });
  const layoutB = computeDeterministicGraphLayout(nodes, edges, { centerNodeId: null });
  assert.deepEqual(layoutA.nodes, layoutB.nodes);

  for (let i = 0; i < layoutA.nodes.length; i++) {
    const a = layoutA.nodes[i];
    assert.equal(Number.isFinite(a.x), true);
    assert.equal(Number.isFinite(a.y), true);
    for (let j = i + 1; j < layoutA.nodes.length; j++) {
      const b = layoutA.nodes[j];
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      assert.equal(dist >= 40, true, `Expected nodes ${a.id} and ${b.id} separated, got ${dist}`);
    }
  }
});

test("FR-020: computeVisualNodeRadius shrinks rendered circle size as zoom increases", () => {
  assert.equal(computeVisualNodeRadius(6, 1), 6);
  assert.equal(computeVisualNodeRadius(6, 0.5), 6);

  let prevProjected = 6;
  for (const zoom of [1.5, 2.5, 4, 6]) {
    const r = computeVisualNodeRadius(6, zoom);
    const projected = r * zoom;
    assert.equal(projected >= 2.19, true);
    assert.equal(projected < prevProjected, true, `Expected projected radius at ${zoom}x (${projected}) < ${prevProjected}`);
    prevProjected = projected;
  }
});

test("FR-020: computeVisualEdgeWidth shrinks rendered edge thickness as zoom increases", () => {
  assert.equal(computeVisualEdgeWidth(1.2, 1), 1.2);
  assert.equal(computeVisualEdgeWidth(1.2, 0.5), 1.2);

  let prevProjected = 1.2;
  for (const zoom of [1.5, 2.5, 4, 6]) {
    const w = computeVisualEdgeWidth(1.2, zoom);
    const projected = w * zoom;
    assert.equal(projected >= 0.44, true);
    assert.equal(
      projected < prevProjected,
      true,
      `Expected projected edge width at ${zoom}x (${projected}) < ${prevProjected}`,
    );
    prevProjected = projected;
  }
});

import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mapBacklinksToDisplay, toBacklinkDisplayItem } from "./backlinksModel.ts";

register(new URL("../editor/tsxTestLoader.mjs", import.meta.url).href);

const { BacklinksPanel } = await import("./BacklinksPanel.tsx");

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
  assert.match(html, /Relaciones/);
});

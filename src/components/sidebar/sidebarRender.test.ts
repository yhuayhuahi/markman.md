/// <reference types="node" />
import assert from "node:assert/strict";
import { register } from "node:module";
import { it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

register("../editor/tsxTestLoader.mjs", import.meta.url);

it("renders the empty sidebar and a nested tree", async () => {
  const { Sidebar } = await import("./Sidebar.tsx");
  const { FileTree } = await import("./FileTree.tsx");

  const empty = renderToStaticMarkup(
    createElement(Sidebar, { activePath: null, onSelectNote: () => {} }),
  );
  assert.match(empty, /Abrir bóveda/);

  const note = { name: "alfa.md", path: "p/alfa.md", is_dir: false, children: [] };
  const html = renderToStaticMarkup(
    createElement(FileTree, {
      nodes: [{ name: "p", path: "p", is_dir: true, children: [note] }],
      expanded: new Set(["p"]),
      activePath: "p/alfa.md",
      selectedFolder: "",
      onToggleFolder: () => {},
      onSelectNote: () => {},
      onRename: () => {},
      onDelete: () => {},
    }),
  );
  assert.match(html, /is-current/);
  assert.match(html, />alfa</);
  assert.match(html, /title="Eliminar"/);
});

/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { VaultNode } from "../../types/contracts.ts";
import {
  applyChange,
  collectNotePaths,
  createLatest,
  errorMessage,
  extractDailyNoteDates,
  listDirectFiles,
  listTemplates,
  pruneExpandedFolders,
  renderTemplateContent,
  toDailyNotePath,
  toNotePath,
} from "./sidebarModel.ts";

const empty: VaultNode = { name: "v", path: "", is_dir: true, children: [] };

function paths(node: VaultNode): string[] {
  return node.children.flatMap((child) => [child.path, ...paths(child)]);
}

describe("sidebar model", () => {
  it("completes .md and joins the folder", () => {
    assert.equal(toNotePath("", " ideas "), "ideas.md");
    assert.equal(toNotePath("a/b", "Nota.MD"), "a/b/Nota.MD");
    assert.equal(toNotePath("a", "  "), "");
  });

  it("applies changes keeping folders first and ignoring case", () => {
    let tree = applyChange(empty, { kind: "Created", path: "zeta.md" });
    tree = applyChange(tree, { kind: "Created", path: "Beta/x.md" });
    tree = applyChange(tree, { kind: "Created", path: "alfa.md" });
    assert.deepEqual(paths(tree), ["Beta", "Beta/x.md", "alfa.md", "zeta.md"]);

    tree = applyChange(tree, { kind: "Renamed", old_path: "Beta", new_path: "c/d" });
    assert.deepEqual(paths(tree), ["c", "c/d", "c/d/x.md", "alfa.md", "zeta.md"]);

    tree = applyChange(tree, { kind: "Deleted", path: "c" });
    assert.deepEqual(paths(tree), ["alfa.md", "zeta.md"]);
    assert.equal(applyChange(tree, { kind: "Modified", path: "alfa.md" }), tree);
  });

  it("discards stale tickets", () => {
    const next = createLatest();
    const first = next();
    const second = next();
    assert.equal(first(), false);
    assert.equal(second(), true);
  });

  it("explains vault errors", () => {
    const codes = [
      "NotFound",
      "AlreadyExists",
      "PathTraversal",
      "InvalidName",
      "VaultNotOpen",
      "IoError",
      "Conflict",
    ] as const;
    for (const code of codes) {
      const msg = errorMessage({ code, message: "detalle" });
      assert.ok(msg.length > 0 && msg.includes("detalle"));
    }
    assert.match(errorMessage({ code: "AlreadyExists", message: "a.md" }), /Ya existe.*a\.md/);
    assert.match(errorMessage(new Error("x")), /inesperado/);
  });

  it("preserves expanded folders, lists direct files, resolves templates and daily dates", () => {
    let tree = applyChange(empty, { kind: "Created", path: "inicio.md" });
    tree = applyChange(tree, { kind: "Created", path: "proyectos/a.md" });
    tree = applyChange(tree, { kind: "Created", path: "proyectos/sub/b.md" });
    tree = applyChange(tree, { kind: "Created", path: "templates/diaria.md" });
    tree = applyChange(tree, { kind: "Created", path: "daily/2026-12-15.md" });

    const kept = pruneExpandedFolders(tree, new Set(["proyectos", "inexistente", "proyectos/sub"]));
    assert.deepEqual([...kept].sort(), ["proyectos", "proyectos/sub"]);

    assert.deepEqual(
      listDirectFiles(tree, "").map((n) => n.path),
      ["inicio.md"],
    );
    assert.deepEqual(
      listDirectFiles(tree, "proyectos").map((n) => n.path),
      ["proyectos/a.md"],
    );

    assert.deepEqual(
      listTemplates(tree, "templates/").map((n) => n.path),
      ["templates/diaria.md"],
    );
    assert.deepEqual(listTemplates(tree, "no-existe"), []);

    const rendered = renderTemplateContent(
      "# {{title}}\nFecha: {{date}}",
      "proyectos/Mi Nota.md",
      "2026-12-15",
    );
    assert.equal(rendered, "# Mi Nota\nFecha: 2026-12-15");

    assert.deepEqual([...extractDailyNoteDates(tree, "daily")], ["2026-12-15"]);
    assert.equal(toDailyNotePath("daily/", "2026-12-16"), "daily/2026-12-16.md");
  });

  it("handles 1,000-note synthetic vault partition and path extraction in < 1000ms (SC-002)", () => {
    const folders: VaultNode[] = Array.from({ length: 20 }, (_, f) => ({
      name: `folder-${f}`,
      path: `folder-${f}`,
      is_dir: true,
      children: Array.from({ length: 50 }, (_, n) => ({
        name: `note-${n}.md`,
        path: `folder-${f}/note-${n}.md`,
        is_dir: false,
        children: [],
      })),
    }));
    const bigTree: VaultNode = { name: "big", path: "", is_dir: true, children: folders };

    const t0 = performance.now();
    const allPaths = collectNotePaths(bigTree);
    const direct = listDirectFiles(bigTree, "folder-10");
    const elapsedMs = performance.now() - t0;

    assert.equal(allPaths.length, 1000);
    assert.equal(direct.length, 50);
    assert.ok(elapsedMs < 1000, `Expected < 1000ms, got ${elapsedMs}ms`);
  });
});

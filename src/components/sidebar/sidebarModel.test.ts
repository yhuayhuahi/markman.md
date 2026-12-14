/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { VaultNode } from "../../types/contracts.ts";
import { applyChange, createLatest, errorMessage, toNotePath } from "./sidebarModel.ts";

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
    assert.match(errorMessage({ code: "AlreadyExists", message: "a.md" }), /Ya existe.*a\.md/);
    assert.match(errorMessage(new Error("x")), /inesperado/);
  });
});

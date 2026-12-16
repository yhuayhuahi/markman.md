/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildExportHtmlDocument,
  clampLayoutWidths,
  closeTabInPane,
  createEmptyPaneState,
  deleteFolderInPane,
  deleteNoteInPane,
  openNoteInPane,
  renameFolderInPane,
  renameNoteInPane,
  resizeLeftDivider,
  resizeRightDivider,
} from "./shellLayoutModel.ts";

describe("shellLayoutModel", () => {
  it("clamps sidebars to 15%..40% and keeps center >= 25%", () => {
    assert.deepEqual(clampLayoutWidths({ left: 5, center: 90, right: 5 }), {
      left: 15,
      center: 70,
      right: 15,
    });
    const clamped = clampLayoutWidths({ left: 40, center: 20, right: 40 });
    assert.deepEqual(clamped, {
      left: 38,
      center: 25,
      right: 37,
    });
    assert.equal(clamped.left + clamped.center + clamped.right, 100);
    assert.equal(Number.isInteger(clamped.left), true);
    assert.equal(Number.isInteger(clamped.center), true);
    assert.equal(Number.isInteger(clamped.right), true);

    const fractional = resizeLeftDivider({ left: 25, center: 50, right: 25 }, 55.5);
    assert.equal(Number.isInteger(fractional.left), true);
    assert.equal(Number.isInteger(fractional.center), true);
    assert.equal(Number.isInteger(fractional.right), true);
    assert.equal(fractional.left + fractional.center + fractional.right, 100);
    assert.deepEqual(resizeLeftDivider({ left: 25, center: 50, right: 35 }, 45), {
      left: 40,
      center: 25,
      right: 35,
    });
    assert.deepEqual(resizeRightDivider({ left: 38, center: 37, right: 25 }, 40), {
      left: 38,
      center: 25,
      right: 37,
    });
  });

  it("manages pane tabs, selection, rename, and delete cleanly", () => {
    let pane = createEmptyPaneState();
    pane = openNoteInPane(pane, "index.md", "Resumen");
    pane = openNoteInPane(pane, "projects/alpha.md");
    assert.deepEqual(pane.tabs, ["index.md", "projects/alpha.md"]);
    assert.deepEqual(pane.selection, { path: "projects/alpha.md", section: undefined });

    pane = renameNoteInPane(pane, "projects/alpha.md", "projects/beta.md");
    assert.deepEqual(pane.tabs, ["index.md", "projects/beta.md"]);
    assert.equal(pane.selection?.path, "projects/beta.md");

    pane = deleteNoteInPane(pane, "projects/beta.md");
    assert.deepEqual(pane.tabs, ["index.md"]);
    assert.equal(pane.selection?.path, "index.md");

    pane = closeTabInPane(pane, "index.md");
    assert.deepEqual(pane.tabs, []);
    assert.equal(pane.selection, null);
  });

  it("builds self-contained HTML export escaping title", () => {
    const html = buildExportHtmlDocument('Nota <1> & "Test"', "<h1>Hola</h1>");
    assert.match(html, /<!DOCTYPE html>/);
    assert.match(html, /<title>Nota &lt;1&gt; &amp; &quot;Test&quot;<\/title>/);
    assert.match(html, /<h1>Hola<\/h1>/);
  });
});

describe("folder changes in panes", () => {
  const pane = () => {
    let state = createEmptyPaneState();
    for (const path of ["a/x.md", "a/sub/y.md", "ab/z.md", "root.md"]) {
      state = openNoteInPane(state, path);
    }
    return openNoteInPane(state, "a/sub/y.md");
  };

  it("moves tabs and selection with a renamed folder", () => {
    const next = renameFolderInPane(pane(), "a", "b/c");
    assert.deepEqual(next.tabs, ["b/c/x.md", "b/c/sub/y.md", "ab/z.md", "root.md"]);
    assert.equal(next.selection?.path, "b/c/sub/y.md");
  });

  it("closes only the tabs inside a deleted folder", () => {
    const next = deleteFolderInPane(pane(), "a");
    assert.deepEqual(next.tabs, ["ab/z.md", "root.md"]);
    assert.equal(next.selection?.path, "root.md");
  });
});

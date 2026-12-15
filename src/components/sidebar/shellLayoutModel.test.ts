/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildExportHtmlDocument,
  clampLayoutWidths,
  closeTabInPane,
  createEmptyPaneState,
  deleteNoteInPane,
  openNoteInPane,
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
    assert.deepEqual(clampLayoutWidths({ left: 40, center: 20, right: 40 }), {
      left: 37.5,
      center: 25,
      right: 37.5,
    });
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

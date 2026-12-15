/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterCommands, fuzzyMatchPaths, type ShellCommand } from "./commandModel.ts";

describe("commandModel", () => {
  it("fuzzy matches paths prioritizing filename and consecutive chars", () => {
    const paths = ["ideas/roadmap.md", "projects/alpha.md", "diario/2026-12-15.md", "index.md"];
    const all = fuzzyMatchPaths("", paths);
    assert.deepEqual(
      all.map((r) => r.path),
      ["diario/2026-12-15.md", "ideas/roadmap.md", "index.md", "projects/alpha.md"],
    );

    const alpha = fuzzyMatchPaths("alp", paths);
    assert.equal(alpha[0]?.path, "projects/alpha.md");

    const none = fuzzyMatchPaths("zzz", paths);
    assert.deepEqual(none, []);
  });

  it("filters shell commands by label or id", () => {
    const cmds: ShellCommand[] = [
      { id: "new-note", label: "Nueva nota", shortcut: "Ctrl+N", run: () => {} },
      { id: "export-html", label: "Exportar nota como HTML", run: () => {} },
      { id: "open-graph", label: "Abrir grafo", run: () => {} },
    ];
    assert.deepEqual(
      filterCommands("html", cmds).map((c) => c.id),
      ["export-html"],
    );
    assert.deepEqual(
      filterCommands("grafo", cmds).map((c) => c.id),
      ["open-graph"],
    );
  });
});

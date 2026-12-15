/// <reference types="node" />
import assert from "node:assert/strict";
import { register } from "node:module";
import { it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { resetMockSession, ipcClient } from "../../services/ipc.ts";
import type { VaultNode } from "../../types/contracts.ts";

register("../editor/tsxTestLoader.mjs", import.meta.url);

it("renders the empty sidebar and legacy FileTree cleanly", async () => {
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

it("renders split explorer (FolderTree + FileList), DailyCalendar, QuickSwitcher, CommandPalette, and SearchPanel", async () => {
  const { Sidebar } = await import("./Sidebar.tsx");
  const { DailyCalendar } = await import("./DailyCalendar.tsx");
  const { QuickSwitcher } = await import("./QuickSwitcher.tsx");
  const { CommandPalette } = await import("./CommandPalette.tsx");
  const { SearchPanel } = await import("./SearchPanel.tsx");

  const tree: VaultNode = {
    name: "mi-boveda",
    path: "",
    is_dir: true,
    children: [
      {
        name: "diario",
        path: "diario",
        is_dir: true,
        children: [
          { name: "2026-12-15.md", path: "diario/2026-12-15.md", is_dir: false, children: [] },
        ],
      },
      { name: "inicio.md", path: "inicio.md", is_dir: false, children: [] },
    ],
  };

  const sidebarHtml = renderToStaticMarkup(
    createElement(Sidebar, {
      activePath: "inicio.md",
      vaultTree: tree,
      templatesFolder: "templates",
      onSelectNote: () => {},
      onOpenSettings: () => {},
      onOpenGraph: () => {},
      onCollapse: () => {},
    }),
  );
  assert.match(sidebarHtml, /Carpetas/);
  assert.match(sidebarHtml, /Notas en Raíz/);
  assert.match(sidebarHtml, /inicio\.md/);
  assert.match(sidebarHtml, /Abrir grafo/);
  assert.match(sidebarHtml, /Abrir ajustes/);

  const calHtml = renderToStaticMarkup(
    createElement(DailyCalendar, {
      vaultTree: tree,
      dailyNotesFolder: "diario",
      activePath: "diario/2026-12-15.md",
      onOpenOrCreateDailyNote: () => {},
    }),
  );
  assert.match(calHtml, /Calendario de notas diarias/);
  assert.match(calHtml, /Nota diaria/);

  const qsHtml = renderToStaticMarkup(
    createElement(QuickSwitcher, {
      open: true,
      notePaths: ["inicio.md", "diario/2026-12-15.md"],
      onSelectNote: () => {},
      onClose: () => {},
    }),
  );
  assert.match(qsHtml, /Quick Switcher/);
  assert.match(qsHtml, /inicio\.md/);

  const cpHtml = renderToStaticMarkup(
    createElement(CommandPalette, {
      open: true,
      commands: [
        { id: "new-note", label: "Crear nota", run: () => {} },
        { id: "export-html", label: "Exportar HTML", shortcut: "Ctrl+P", run: () => {} },
      ],
      onClose: () => {},
    }),
  );
  assert.match(cpHtml, /Paleta de comandos/);
  assert.match(cpHtml, /Crear nota/);
  assert.match(cpHtml, /Exportar HTML/);

  resetMockSession();
  const searchHtml = renderToStaticMarkup(
    createElement(SearchPanel, {
      ipc: ipcClient,
      vaultKey: 1,
      onSelectNote: () => {},
    }),
  );
  assert.match(searchHtml, /Buscar notas/);
});

it("renders Sidebar with createNoteSignal and applies vault-changed cleanly", async () => {
  const { Sidebar } = await import("./Sidebar.tsx");
  const { applyChange, pruneExpandedFolders } = await import("./sidebarModel.ts");

  const tree: VaultNode = {
    name: "mi-boveda",
    path: "",
    is_dir: true,
    children: [
      {
        name: "proyectos",
        path: "proyectos",
        is_dir: true,
        children: [{ name: "idea.md", path: "proyectos/idea.md", is_dir: false, children: [] }],
      },
    ],
  };

  const sidebarHtml = renderToStaticMarkup(
    createElement(Sidebar, {
      activePath: null,
      vaultTree: tree,
      createNoteSignal: 1,
      onSelectNote: () => {},
    }),
  );
  assert.match(sidebarHtml, /Carpetas/);

  const afterCreate = applyChange(tree, { kind: "Created", path: "notas/nueva.md" });
  const expanded = pruneExpandedFolders(afterCreate, new Set(["proyectos", "fantasma"]));
  assert.deepEqual([...expanded], ["proyectos"]);
});

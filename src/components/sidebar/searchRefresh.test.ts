import assert from "node:assert/strict";
import { register } from "node:module";
import { it } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement, Fragment, useState } from "react";
import { emitMockVaultChange, ipcClient, resetMockSession, type VaultIpcClient } from "../../services/ipc.ts";
import type { SearchHit, VaultNode } from "../../types/contracts.ts";

register("../editor/tsxTestLoader.mjs", import.meta.url);

it("refreshes a live query on rename and deletion, and ignores older responses", async (t) => {
  const dom = new JSDOM("<main></main>", { url: "http://localhost" });
  const { window } = dom;
  Object.assign(globalThis, {
    window,
    document: window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { createRoot } = await import("react-dom/client");
  const { Sidebar } = await import("./Sidebar.tsx");
  const { BacklinksPanel } = await import("../backlinks/BacklinksPanel.tsx");
  resetMockSession();

  const container = window.document.querySelector("main")!;
  const root = createRoot(container);
  let finishOldSearch: (() => void) | undefined;
  const ipc: Pick<VaultIpcClient, "abrir_boveda" | "renombrar_nota" | "eliminar_nota" | "subscribeVaultChanged" | "buscar_notas"> = {
    abrir_boveda: ipcClient.abrir_boveda.bind(ipcClient),
    renombrar_nota: ipcClient.renombrar_nota.bind(ipcClient),
    eliminar_nota: ipcClient.eliminar_nota.bind(ipcClient),
    subscribeVaultChanged: ipcClient.subscribeVaultChanged.bind(ipcClient),
    async buscar_notas(query: string): Promise<SearchHit[]> {
      const hits = await ipcClient.buscar_notas(query);
      if (finishOldSearch === undefined) {
        return new Promise((resolve) => { finishOldSearch = () => resolve(hits); });
      }
      return hits;
    },
  };
  const click = async (selector: string) => {
    const button = container.querySelector<HTMLButtonElement>(selector);
    assert.ok(button, selector);
    await act(async () => button.click());
  };
  const clickNoteAction = async (note: string, action: string) => {
    const row = Array.from(container.querySelectorAll(".mm-tree-row")).find(
      (item) => item.querySelector(".mm-tree-label")?.getAttribute("title") === note + ".md",
    );
    const button = row?.querySelector<HTMLButtonElement>(`button[title="${action} ${note}.md"]`);
    assert.ok(button, `${action}: ${note}`);
    await act(async () => button.click());
  };
  const type = async (selector: string, value: string) => {
    const field = container.querySelector<HTMLInputElement>(selector);
    assert.ok(field, selector);
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!.call(field, value);
      field.dispatchEvent(new window.Event("input", { bubbles: true }));
    });
  };
  const advanceSearch = async () => {
    await act(async () => t.mock.timers.tick(200));
  };
  const resultPaths = () => Array.from(
    container.querySelectorAll(".mm-search-results small"),
    (item) => item.textContent,
  );

  try {
    function Workspace() {
      const [tree, setTree] = useState<VaultNode | null>(null);
      return createElement(Fragment, null,
        createElement(Sidebar, {
          activePath: null,
          ipc: ipc as VaultIpcClient,
          onSelectNote() {},
          onVaultOpened: setTree,
          onTreeChange: setTree,
          pickFolder: async () => "/mock/search-regression",
        }),
        createElement(BacklinksPanel, {
          activePath: null,
          backlinks: [],
          brokenLinks: [],
          defaultTab: "search",
          ipc: ipc as VaultIpcClient,
          vaultTree: tree,
          onSelectNote() {},
        }),
      );
    }
    await act(async () => root.render(createElement(Workspace)));
    await click(".mm-sidebar header button");
    await type('input[type="search"]', "Bienvenido");
    await advanceSearch();
    assert.ok(finishOldSearch, "The initial query is in flight");

    await clickNoteAction("index", "Renombrar");
    await type(".mm-sidebar-dialog input", "inicio");
    await click(".mm-sidebar-dialog button[type=submit]");
    await advanceSearch();
    assert.deepEqual(resultPaths(), ["inicio.md"]);

    await act(async () => finishOldSearch?.());
    assert.deepEqual(resultPaths(), ["inicio.md"], "The old query result must be ignored");

    await act(async () => {
      await ipcClient.renombrar_nota("inicio.md", "portada.md");
      emitMockVaultChange({ kind: "Renamed", old_path: "inicio.md", new_path: "portada.md" });
    });
    assert.deepEqual(resultPaths(), [], "Hide the previous path while refreshing");
    await advanceSearch();
    assert.deepEqual(resultPaths(), ["portada.md"]);

    await clickNoteAction("portada", "Eliminar");
    await click(".mm-sidebar-dialog button[type=submit]");
    await advanceSearch();
    assert.deepEqual(resultPaths(), []);
    assert.match(container.textContent ?? "", /Sin resultados/);
    assert.equal(container.querySelector<HTMLInputElement>('input[type="search"]')?.value, "Bienvenido");
  } finally {
    await act(async () => root.unmount());
    window.close();
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    resetMockSession();
  }
});

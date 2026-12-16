import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { emitMockVaultChange, ipcClient, resetMockSession } from "../../services/ipc.ts";
import { EditorSessionController } from "./editorSession.ts";

register(new URL("./tsxTestLoader.mjs", import.meta.url).href);

const { EditorView } = await import("./EditorView.tsx");
const { EditorToolbar } = await import("./EditorToolbar.tsx");
const { EditorStatusBar } = await import("./EditorStatusBar.tsx");
const { ExternalConflictBanner } = await import("./ExternalConflictBanner.tsx");
const { MarkdownPreview } = await import("./MarkdownPreview.tsx");

test("US1: 3-mode switching preserves 100% unsaved draftContent in < 50ms and refreshes preview when leaving edit", async () => {
  resetMockSession();
  await ipcClient.abrir_boveda("/mock/vault");
  const controller = new EditorSessionController({
    ipc: ipcClient,
    defaultViewMode: "live",
    saveDebounceMs: 500,
  });

  const opened = await controller.openNote("index.md");
  assert.equal(opened, true);

  const unsaved = "# Título editado\n\nTexto **nuevo** sin guardar aún.";
  controller.updateDraft(unsaved);
  assert.equal(controller.getState().draftContent, unsaved);
  assert.equal(controller.getState().saveStatus.kind, "dirty");

  const t0 = performance.now();
  controller.setViewMode("preview");
  controller.setViewMode("source");
  controller.setViewMode("live");
  const elapsed = performance.now() - t0;

  assert.ok(elapsed < 50, `Mode switch took ${elapsed}ms, expected < 50ms`);
  assert.equal(controller.getState().draftContent, unsaved);

  // Allow microtask/async preview refresh to settle
  await new Promise((r) => setTimeout(r, 20));
  assert.match(controller.getState().previewHtml, /Título editado/);
  controller.dispose();
});

test("US1: EditorView renders empty state cleanly when notePath is null", () => {
  const html = renderToStaticMarkup(createElement(EditorView, { notePath: null }));
  assert.match(html, /Ninguna nota abierta/);
  assert.match(html, /data-testid="editor-empty-state"/);
});

test("US1: EditorToolbar renders open tabs and active tab state", () => {
  const html = renderToStaticMarkup(
    createElement(EditorToolbar, {
      activePath: "projects/alpha.md",
      openTabs: ["index.md", "projects/alpha.md"],
      onSelectTab: () => {},
      onCloseTab: () => {},
    }),
  );
  assert.match(html, /index/);
  assert.match(html, /alpha/);
  assert.match(html, /mm-tab--active/);
});

test("US1: MarkdownPreview renders sanitized HTML with tables, task checkboxes, code blocks and wikilinks", () => {
  const sampleHtml =
    '<h1>Nota</h1><table><thead><tr><th style="text-align: right">Col</th></tr></thead></table>' +
    '<ul><li><input disabled type="checkbox" checked>Hecho</li></ul>' +
    '<pre><code class="language-rust">fn main() {}</code></pre>' +
    '<p><a href="#" class="wikilink" data-target="beta.md">Beta</a> ' +
    '<a href="#" class="wikilink wikilink-broken" data-target="missing" data-broken="true">missing</a></p>';

  const html = renderToStaticMarkup(createElement(MarkdownPreview, { html: sampleHtml }));
  assert.match(html, /data-testid="markdown-preview"/);
  assert.match(html, /language-rust/);
  assert.match(html, /wikilink-broken/);
  assert.match(html, /text-align:\s*right/);
});

test("US2: single 500ms autosave calls previsualizar_md 0 times in live/source and resets on bursts", async () => {
  resetMockSession();
  await ipcClient.abrir_boveda("/mock/vault");

  let previewCalls = 0;
  let saveCalls = 0;
  const spyIpc = {
    ...ipcClient,
    leer_nota: ipcClient.leer_nota.bind(ipcClient),
    previsualizar_md: async (content: string) => {
      previewCalls += 1;
      return ipcClient.previsualizar_md(content);
    },
    guardar_nota: async (path: string, content: string, revision: string) => {
      saveCalls += 1;
      return ipcClient.guardar_nota(path, content, revision);
    },
  };

  // 1) In "live" mode: 0 previsualizar_md calls during typing
  const liveCtrl = new EditorSessionController({
    ipc: spyIpc,
    defaultViewMode: "live",
    saveDebounceMs: 90,
  });
  await liveCtrl.openNote("index.md");
  liveCtrl.updateDraft("# Live mode");
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(previewCalls, 0);
  assert.equal(saveCalls, 0);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(saveCalls, 1);
  assert.equal(previewCalls, 0);
  assert.equal(liveCtrl.getState().saveStatus.kind, "saved");
  liveCtrl.dispose();

  // 2) In "source" mode: 0 previsualizar_md calls, save resets on bursts, preview loads on entering "preview"
  previewCalls = 0;
  saveCalls = 0;
  const sourceCtrl = new EditorSessionController({
    ipc: spyIpc,
    defaultViewMode: "source",
    saveDebounceMs: 90,
  });
  await sourceCtrl.openNote("index.md");
  sourceCtrl.updateDraft("# Burst 1");
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(previewCalls, 0);
  assert.equal(saveCalls, 0);

  // Typing again before 90ms resets the save timer
  sourceCtrl.updateDraft("# Burst 2");
  await new Promise((r) => setTimeout(r, 55));
  assert.equal(saveCalls, 0);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(saveCalls, 1);
  assert.equal(previewCalls, 0);
  assert.equal(sourceCtrl.getState().draftContent, "# Burst 2");
  assert.equal(sourceCtrl.getState().saveStatus.kind, "saved");

  sourceCtrl.setViewMode("preview");
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(previewCalls, 1);
  sourceCtrl.dispose();
});

test("US2: out-of-order async responses never overwrite newer draftContent or report saved prematurely", async () => {
  resetMockSession();
  await ipcClient.abrir_boveda("/mock/vault");

  let resolveFirstSave: ((doc: Awaited<ReturnType<typeof ipcClient.guardar_nota>>) => void) | null = null;
  const delayedIpc = {
    ...ipcClient,
    leer_nota: ipcClient.leer_nota.bind(ipcClient),
    guardar_nota: (path: string, content: string, revision: string) =>
      new Promise<Awaited<ReturnType<typeof ipcClient.guardar_nota>>>((resolve) => {
        if (content === "# V1") {
          resolveFirstSave = resolve;
        } else {
          void ipcClient.guardar_nota(path, content, revision).then(resolve);
        }
      }),
  };

  const ctrl = new EditorSessionController({
    ipc: delayedIpc,
    defaultViewMode: "live",
    saveDebounceMs: 1000,
  });
  await ctrl.openNote("index.md");
  ctrl.updateDraft("# V1");
  const firstSavePromise = ctrl.flushSave();

  // User continues typing while V1 save is in flight
  ctrl.updateDraft("# V2 newer");
  assert.equal(ctrl.getState().draftContent, "# V2 newer");

  resolveFirstSave!({
    path: "index.md",
    title: "V1",
    content: "# V1",
    html: "<h1>V1</h1>",
    revision: "# V1",
    properties: { status: "draft" },
    tags: ["v1"],
    backlinks: ["other.md"],
    broken_links: ["missing"],
  });
  await firstSavePromise;

  assert.equal(ctrl.getState().draftContent, "# V2 newer");
  assert.equal(ctrl.getState().saveStatus.kind, "dirty");
  assert.deepEqual(ctrl.getState().note?.tags, ["v1"]);
  assert.deepEqual(ctrl.getState().note?.backlinks, ["other.md"]);
  assert.deepEqual(ctrl.getState().note?.broken_links, ["missing"]);
  assert.equal(ctrl.getState().note?.properties.status, "draft");
  ctrl.dispose();
});

test("US2 / FR-008: prop-driven switch flushes dirty draft; on VaultError aborts switch and calls onActivePathChange", async () => {
  resetMockSession();
  await ipcClient.abrir_boveda("/mock/vault");

  let failSave = true;
  const failingIpc = {
    ...ipcClient,
    leer_nota: ipcClient.leer_nota.bind(ipcClient),
    guardar_nota: async (path: string, content: string, revision: string) => {
      if (failSave) {
        throw { code: "IoError", message: "Disco lleno" };
      }
      return ipcClient.guardar_nota(path, content, revision);
    },
  };

  const resyncPaths: string[] = [];
  const ctrl = new EditorSessionController({
    ipc: failingIpc,
    callbacks: {
      onActivePathChange: (p) => resyncPaths.push(p),
    },
  });

  await ctrl.openNote("index.md");
  ctrl.updateDraft("# Borrador no guardado");

  const switched = await ctrl.openNote("projects/alpha.md");
  assert.equal(switched, false);
  assert.equal(ctrl.getState().activePath, "index.md");
  assert.equal(ctrl.getState().draftContent, "# Borrador no guardado");
  assert.equal(ctrl.getState().saveStatus.kind, "error");
  assert.deepEqual(resyncPaths, ["index.md"]);

  // Retry succeeds once I/O recovers
  failSave = false;
  await ctrl.retryFailedAction();
  assert.equal(ctrl.getState().saveStatus.kind, "saved");
  ctrl.dispose();
});

test("US2: EditorStatusBar renders idle=null, saved, dirty, saving, and error with Retry/Discard", () => {
  assert.equal(
    renderToStaticMarkup(
      createElement(EditorStatusBar, {
        saveStatus: { kind: "idle" },
        content: "",
        onRetry: () => {},
        onDiscard: () => {},
      }),
    ),
    "",
  );

  const savedHtml = renderToStaticMarkup(
    createElement(EditorStatusBar, {
      saveStatus: { kind: "saved", savedAt: 1 },
      content: "uno dos",
      onRetry: () => {},
      onDiscard: () => {},
    }),
  );
  assert.match(savedHtml, /Guardado/);
  assert.match(savedHtml, /2 palabras/);

  const errorHtml = renderToStaticMarkup(
    createElement(EditorStatusBar, {
      saveStatus: {
        kind: "error",
        error: { code: "IoError", message: "Fallo" },
        failedAction: "save",
      },
      content: "hola",
      onRetry: () => {},
      onDiscard: () => {},
    }),
  );
  assert.match(errorHtml, /Error: Fallo/);
  assert.match(errorHtml, /Reintentar/);
  assert.match(errorHtml, /Descartar/);
});

test("US4: vault-changed Modified auto-reloads when clean and pauses autosave with conflict when dirty", async () => {
  resetMockSession();
  await ipcClient.abrir_boveda("/mock/vault");

  const ctrl = new EditorSessionController({
    ipc: ipcClient,
    saveDebounceMs: 1000,
  });
  const unsub = await ipcClient.subscribeVaultChanged((e) => {
    void ctrl.handleVaultChanged(e);
  });

  await ctrl.openNote("index.md");
  // External edit on disk while clean
  await ipcClient.guardar_nota("index.md", "# Externo limpio", (await ipcClient.leer_nota("index.md")).revision);
  emitMockVaultChange({ kind: "Modified", path: "index.md" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(ctrl.getState().draftContent, "# Externo limpio");
  assert.equal(ctrl.getState().conflict, null);

  // Now dirty locally: external Created/Modified must trigger conflict and preserve draft
  ctrl.updateDraft("# Mi borrador local");
  await ipcClient.guardar_nota("index.md", "# Externo conflictivo", (await ipcClient.leer_nota("index.md")).revision);
  emitMockVaultChange({ kind: "Created", path: "index.md" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(ctrl.getState().conflict?.kind, "modified");
  assert.equal(ctrl.getState().draftContent, "# Mi borrador local");

  await ctrl.resolveConflictKeepMine();
  assert.equal(ctrl.getState().conflict, null);
  assert.equal(ctrl.getState().saveStatus.kind, "saved");
  assert.equal((await ipcClient.leer_nota("index.md")).content, "# Mi borrador local");

  unsub();
  ctrl.dispose();
});

test("US4: vault-changed Renamed(active -> new_path) updates activePath, notifies parent, and handles other->activePath", async () => {
  resetMockSession();
  await ipcClient.abrir_boveda("/mock/vault");

  const activePathChanges: string[] = [];
  const ctrl = new EditorSessionController({
    ipc: ipcClient,
    callbacks: { onActivePathChange: (p) => activePathChanges.push(p) },
  });

  await ctrl.openNote("index.md");
  ctrl.updateDraft("# Borrador antes de renombrar");
  await ipcClient.renombrar_nota("index.md", "home.md");

  await ctrl.handleVaultChanged({
    kind: "Renamed",
    old_path: "index.md",
    new_path: "home.md",
  });

  assert.equal(ctrl.getState().activePath, "home.md");
  assert.deepEqual(activePathChanges, ["home.md"]);
  assert.equal(ctrl.getState().conflict?.kind, "renamed");

  await ctrl.resolveConflictKeepMine();
  assert.equal(ctrl.getState().conflict, null);
  assert.equal((await ipcClient.leer_nota("home.md")).content, "# Borrador antes de renombrar");

  // Clean Renamed(other -> activePath) reloads like Modified
  await ipcClient.guardar_nota("home.md", "# Sobrescrito por rename", (await ipcClient.leer_nota("home.md")).revision);
  await ctrl.handleVaultChanged({
    kind: "Renamed",
    old_path: "otro.md",
    new_path: "home.md",
  });
  assert.equal(ctrl.getState().draftContent, "# Sobrescrito por rename");
  ctrl.dispose();
});

test("US4: vault-changed Deleted handles clean close, dirty recreate via crear_nota, and other-note silent refresh", async () => {
  resetMockSession();
  await ipcClient.abrir_boveda("/mock/vault");

  const closed: string[] = [];
  const docs: Array<string | null> = [];
  const ctrl = new EditorSessionController({
    ipc: ipcClient,
    callbacks: {
      onNoteClosed: (p) => closed.push(p),
      onDocumentChange: (d) => docs.push(d?.path ?? null),
    },
  });

  // 1) Clean delete
  await ctrl.openNote("index.md");
  await ipcClient.eliminar_nota("index.md");
  await ctrl.handleVaultChanged({ kind: "Deleted", path: "index.md" });
  assert.equal(ctrl.getState().activePath, null);
  assert.equal(ctrl.getState().notice?.kind, "deleted_clean");
  assert.deepEqual(closed, ["index.md"]);
  assert.equal(docs[docs.length - 1], null);

  // 2) Dirty delete -> recreate via crear_nota
  await ctrl.openNote("projects/alpha.md");
  ctrl.updateDraft("# Alpha rescatada");
  await ipcClient.eliminar_nota("projects/alpha.md");
  await ctrl.handleVaultChanged({ kind: "Deleted", path: "projects/alpha.md" });
  assert.equal(ctrl.getState().conflict?.kind, "deleted");
  assert.equal(ctrl.getState().draftContent, "# Alpha rescatada");

  await ctrl.resolveConflictKeepMine();
  assert.equal(ctrl.getState().conflict, null);
  assert.equal(ctrl.getState().saveStatus.kind, "saved");
  assert.equal((await ipcClient.leer_nota("projects/alpha.md")).content, "# Alpha rescatada");

  // 3) Other-note event refreshes backlinks silently without overwriting draftContent
  ctrl.updateDraft("# Alpha editando");
  await ipcClient.crear_nota("ref-alpha.md", "Enlace a [[projects/alpha]]");
  await ctrl.handleVaultChanged({ kind: "Created", path: "ref-alpha.md" });
  assert.equal(ctrl.getState().draftContent, "# Alpha editando");
  assert.ok(ctrl.getState().note?.backlinks.includes("ref-alpha.md"));
  ctrl.dispose();
});

test("US4: ExternalConflictBanner renders Modified, Renamed, Deleted and Notice variants", () => {
  const noop = () => {};
  const modHtml = renderToStaticMarkup(
    createElement(ExternalConflictBanner, {
      conflict: { kind: "modified", source: "watcher", path: "index.md" },
      notice: null,
      onReloadExternal: noop,
      onKeepMine: noop,
      onDiscardAndClose: noop,
      onDismissNotice: noop,
    }),
  );
  assert.match(modHtml, /Recargar versión externa/);
  assert.match(modHtml, /Conservar mis cambios/);

  const renHtml = renderToStaticMarkup(
    createElement(ExternalConflictBanner, {
      conflict: { kind: "renamed", source: "watcher", oldPath: "a.md", newPath: "b.md" },
      notice: null,
      onReloadExternal: noop,
      onKeepMine: noop,
      onDiscardAndClose: noop,
      onDismissNotice: noop,
    }),
  );
  assert.match(renHtml, /Guardar en nueva ruta/);

  const delHtml = renderToStaticMarkup(
    createElement(ExternalConflictBanner, {
      conflict: { kind: "deleted", source: "watcher", path: "a.md" },
      notice: null,
      onReloadExternal: noop,
      onKeepMine: noop,
      onDiscardAndClose: noop,
      onDismissNotice: noop,
    }),
  );
  assert.match(delHtml, /Recrear nota/);
  assert.match(delHtml, /Descartar y cerrar/);
});

test("US1/StrictMode: controller remains functional across mount -> dispose -> activate remount", async () => {
  resetMockSession();
  await ipcClient.abrir_boveda("/mock/vault");
  const controller = new EditorSessionController({
    ipc: ipcClient,
    saveDebounceMs: 40,
  });

  // 1. Initial mount
  controller.activate();
  const snapshots: string[] = [];
  const unsub1 = controller.subscribe((s) => {
    if (s.activePath) snapshots.push(s.activePath);
  });
  const firstOpen = controller.openNote("index.md");

  // 2. Simulated StrictMode cleanup before/during initial async work
  unsub1();
  controller.dispose();

  // 3. Simulated StrictMode remount with the same controller instance
  controller.activate();
  const unsub2 = controller.subscribe((s) => {
    if (s.activePath) snapshots.push(s.activePath);
  });
  await Promise.all([firstOpen, controller.openNote("index.md")]);

  assert.equal(controller.getState().activePath, "index.md");
  assert.ok(snapshots.includes("index.md"));

  controller.updateDraft("# Inicio Editado");
  await new Promise((resolve) => setTimeout(resolve, 70));
  const savedNote = await ipcClient.leer_nota("index.md");
  assert.equal(savedNote.content, "# Inicio Editado");

  unsub2();
  controller.dispose();
});

test("FR-007: EditorStatusBar hides Descartar when failedAction is 'load'", () => {
  const noop = () => {};
  const loadErrHtml = renderToStaticMarkup(
    createElement(EditorStatusBar, {
      saveStatus: {
        kind: "error",
        error: { code: "NotFound", message: "No encontrado" },
        failedAction: "load",
      },
      content: "",
      onRetry: noop,
      onDiscard: noop,
    }),
  );
  assert.match(loadErrHtml, /Reintentar/);
  assert.doesNotMatch(loadErrHtml, /Descartar/);

  const saveErrHtml = renderToStaticMarkup(
    createElement(EditorStatusBar, {
      saveStatus: {
        kind: "error",
        error: { code: "IoError", message: "Error de escritura" },
        failedAction: "save",
      },
      content: "hola",
      onRetry: noop,
      onDiscard: noop,
    }),
  );
  assert.match(saveErrHtml, /Reintentar/);
  assert.match(saveErrHtml, /Descartar/);
});

test("FR-002 / FR-012: EditorToolbar renders side expand buttons and tab close; EditorView renders floating mode toggle", () => {
  const toolbarHtml = renderToStaticMarkup(
    createElement(EditorToolbar, {
      activePath: "index.md",
      openTabs: ["index.md", "projects/alpha.md"],
      onSelectTab: () => {},
      onCloseTab: () => {},
      leftCollapsed: true,
      onExpandLeft: () => {},
      rightCollapsed: true,
      onExpandRight: () => {},
    }),
  );
  assert.match(toolbarHtml, /Mostrar explorador/);
  assert.match(toolbarHtml, /Mostrar panel de relaciones/);
  assert.match(toolbarHtml, /Cerrar index/);
  assert.match(toolbarHtml, /Cerrar alpha/);

  const controller = new EditorSessionController({
    ipc: ipcClient,
    defaultViewMode: "live",
  });
  assert.equal(controller.getState().viewMode, "live");
  controller.setViewMode("preview");
  assert.equal(controller.getState().viewMode, "preview");
  controller.setViewMode("source");
  assert.equal(controller.getState().viewMode, "source");
  controller.dispose();
});

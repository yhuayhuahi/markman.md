import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { CompletionContext } from "@codemirror/autocomplete";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildLivePreviewDecorations, wikilinkCompletionSource } from "./cmExtensions.ts";
import { EditorSessionController } from "./editorSession.ts";
import { applyThemeAndConfig } from "./themeRuntime.ts";
import { GRAPH_TAB_ID, SETTINGS_TAB_ID, isSpecialTab } from "./specialTabs.ts";
import { ipcClient, resetMockSession } from "../../services/ipc.ts";

register(new URL("./tsxTestLoader.mjs", import.meta.url).href);

const { EditorToolbar } = await import("./EditorToolbar.tsx");
const { MarkdownPreview, extractMathInput } = await import("./MarkdownPreview.tsx");
const { PropertiesHeader, mapPropertiesToDisplay } = await import(
  "./PropertiesHeader.tsx"
);
const { SettingsTab, clampFontSize } = await import("./SettingsTab.tsx");
const { buildExportHtmlDocument } = await import("./noteExport.ts");

test("US1: CodeMirror Live Preview hides markers on inactive lines and keeps markers on active line", () => {
  const docText = "# Heading\nTexto **negrita** y [[nota]]\n- [ ] Tarea pendiente";
  const state = EditorState.create({
    doc: docText,
    selection: { anchor: 0 }, // Line 1 is active
  });

  const liveDecos = buildLivePreviewDecorations(
    {
      state,
      visibleRanges: [{ from: 0, to: docText.length }],
    },
    "live",
  );
  assert.ok(liveDecos.size > 0, "Live Preview should produce decorations");

  const sourceDecos = buildLivePreviewDecorations(
    {
      state,
      visibleRanges: [{ from: 0, to: docText.length }],
    },
    "source",
  );
  assert.equal(sourceDecos.size, 0, "Source mode should not hide markers via Live Preview");
});

test("US1: [[wikilink]] autocompletion suggests matching vaultNotePaths", () => {
  const state = EditorState.create({
    doc: "Ver [[proj",
    selection: { anchor: 10 },
  });
  const ctx = new CompletionContext(state, 10, false);
  const source = wikilinkCompletionSource(() => [
    "index.md",
    "projects/alpha.md",
    "projects/beta.md",
  ]);
  const result = source(ctx);
  assert.ok(result !== null);
  assert.equal(result.options.length, 2);
  assert.equal(result.options[0].apply, "projects/alpha]]");
});

test("US1: EditorToolbar renders special tabs with friendly Spanish labels", () => {
  const html = renderToStaticMarkup(
    createElement(EditorToolbar, {
      activePath: SETTINGS_TAB_ID,
      openTabs: ["index.md", SETTINGS_TAB_ID, GRAPH_TAB_ID],
    }),
  );
  assert.match(html, /Configuración/);
  assert.match(html, /Grafo global/);
  assert.equal(isSpecialTab(SETTINGS_TAB_ID), true);
  assert.equal(isSpecialTab(GRAPH_TAB_ID), true);
  assert.equal(isSpecialTab("index.md"), false);
});

test("US1: SpecialTabId bypasses leer_nota and flushes dirty note first", async () => {
  resetMockSession();
  await ipcClient.abrir_boveda("/mock/vault");
  const ctrl = new EditorSessionController({ ipc: ipcClient });
  await ctrl.openNote("index.md");
  ctrl.updateDraft("# Modificado antes de Settings");
  const ok = await ctrl.openNote(SETTINGS_TAB_ID);
  assert.equal(ok, true);
  assert.equal(ctrl.getState().activePath, SETTINGS_TAB_ID);
  assert.equal(ctrl.getState().note, null);
  assert.equal(ctrl.getState().isLoading, false);
  ctrl.dispose();
});

test("US1: MarkdownPreview renders callouts, details, kbd, mark, mermaid & math containers", () => {
  const html = renderToStaticMarkup(
    createElement(MarkdownPreview, {
      html:
        '<div class="mm-callout" data-callout="tip"><p>Consejo</p></div>' +
        "<details><summary>Ver más</summary><p><kbd>Ctrl</kbd> <mark>clave</mark></p></details>" +
        '<pre data-diagram="mermaid">graph TD; A-->B;</pre>' +
        '<span class="mm-math mm-math-inline" data-math="inline">E=mc^2</span>' +
        '<div class="mm-math mm-math-block" data-math="block">\\int_0^1 x\\,dx</div>',
    }),
  );
  assert.match(html, /mm-callout/);
  assert.match(html, /data-callout="tip"/);
  assert.match(html, /<details>/);
  assert.match(html, /data-diagram="mermaid"/);
  assert.match(html, /data-math="inline"/);
  assert.match(html, /data-math="block"/);

  assert.deepEqual(
    extractMathInput({
      tagName: "SPAN",
      textContent: "E=mc^2",
      getAttribute: (name) => (name === "data-math" ? "inline" : null),
    }),
    { expr: "E=mc^2", displayMode: false },
  );
  assert.deepEqual(
    extractMathInput({
      tagName: "DIV",
      textContent: "\\int_0^1 x\\,dx",
      getAttribute: (name) => (name === "data-math" ? "block" : null),
    }),
    { expr: "\\int_0^1 x\\,dx", displayMode: true },
  );
});

test("Foundational: applyThemeAndConfig sets typography and preserves neutral bold/italic inherit", () => {
  const props = new Map<string, string>();
  const mockTarget = {
    style: {
      setProperty: (k: string, v: string) => {
        props.set(k, v);
      },
      removeProperty: (k: string) => {
        props.delete(k);
        return "";
      },
    },
  };
  applyThemeAndConfig(
    {
      font_family: "JetBrains Mono",
      font_size: 18,
      theme_id: "gemini-dark",
      layout_widths: { left: 260, center: 600, right: 260 },
      collapsed_panels: { left: false, right: false },
      daily_notes_folder: "daily",
      templates_folder: "templates",
    },
    [
      {
        id: "gemini-dark",
        name: "Gemini Dark",
        mode: "dark",
        tokens: { "--mm-bg-editor": "#1e1f24" },
      },
    ],
    mockTarget,
  );
  assert.equal(props.get("--mm-font-family"), "JetBrains Mono");
  assert.equal(props.get("--mm-font-size"), "18px");
  assert.equal(props.get("--mm-bg-editor"), "#1e1f24");
  assert.equal(props.get("--mm-md-strong-color"), "inherit");
  assert.equal(props.get("--mm-md-em-color"), "inherit");
});

test("US5: PropertiesHeader renders YAML property kinds and clickable #tag chips", () => {
  const mapped = mapPropertiesToDisplay({
    published: true,
    order: 3,
    author: "Mark",
    aliases: ["A", "B"],
  });
  assert.deepEqual(mapped, [
    { key: "published", value: "true", kind: "boolean" },
    { key: "order", value: "3", kind: "number" },
    { key: "author", value: "Mark", kind: "string" },
    { key: "aliases", value: "A, B", kind: "list" },
  ]);

  const html = renderToStaticMarkup(
    createElement(PropertiesHeader, {
      properties: { status: "active" },
      tags: ["rust", "notes"],
      defaultExpanded: true,
    }),
  );
  assert.match(html, /data-testid="properties-header"/);
  assert.match(html, /status/);
  assert.match(html, /#rust/);
  assert.match(html, /#notes/);
});

test("US5: SettingsTab clamps font_size to 12..24 and builds self-contained HTML export", () => {
  assert.equal(clampFontSize(8), 12);
  assert.equal(clampFontSize(18), 18);
  assert.equal(clampFontSize(40), 24);

  const settingsHtml = renderToStaticMarkup(createElement(SettingsTab, { ipc: ipcClient }));
  assert.match(settingsHtml, /data-testid="settings-tab"/);

  const exported = buildExportHtmlDocument("Mi Nota", "<h1>Hola</h1><p>Mundo</p>");
  assert.match(exported, /<!DOCTYPE html>/);
  assert.match(exported, /<title>Mi Nota<\/title>/);
  assert.match(exported, /<h1>Hola<\/h1>/);
});

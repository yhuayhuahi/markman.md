import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";
import { EditorState } from "@codemirror/state";
import { CompletionContext } from "@codemirror/autocomplete";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildLivePreviewBlockDecorations,
  buildLivePreviewDecorations,
  findLivePreviewBlocks,
  wikilinkCompletionSource,
} from "./cmExtensions.ts";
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

test("FR-013/FR-017: applyThemeAndConfig maps semantic preset tokens for paper-light", () => {
  const props = new Map<string, string>();
  const dataset: Record<string, string | undefined> = {};
  const mockTarget = {
    dataset,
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
      font_family: "Inter",
      font_size: 15,
      theme_id: "paper-light",
      layout_widths: { left: 25, center: 50, right: 25 },
      collapsed_panels: { left: false, right: false },
      daily_notes_folder: "daily",
      templates_folder: "templates",
    },
    [
      {
        id: "paper-light",
        name: "Neutral Light",
        mode: "light",
        tokens: {
          "--bg-primary": "#ffffff",
          "--bg-secondary": "#f8f9fa",
          "--bg-tertiary": "#f0f4f9",
          "--text-primary": "#1f1f1f",
          "--border": "#dadce0",
          "--accent": "#1a73e8",
        },
      },
    ],
    mockTarget,
  );
  assert.equal(dataset.themeMode, "light");
  assert.equal(props.get("--mm-bg-base"), "#ffffff");
  assert.equal(props.get("--mm-bg-editor"), "#ffffff");
  assert.equal(props.get("--mm-bg-panel"), "#f8f9fa");
  assert.equal(props.get("--mm-bg-elevated"), "#f0f4f9");
  assert.equal(props.get("--mm-text-primary"), "#1f1f1f");
  assert.equal(props.get("--mm-border"), "#dadce0");
  assert.equal(props.get("--mm-accent"), "#1a73e8");
});

test("FR-016: Live Preview renders code, mermaid, and tables outside focus and reveals source inside", () => {
  const md = [
    "Intro line",
    "",
    "```ts",
    "const x = 1;",
    "```",
    "",
    "~~~mermaid",
    "graph TD;",
    "  A-->B;",
    "~~~",
    "",
    "| Col A | Col B |",
    "| --- | --- |",
    "| 1 | 2 |",
  ].join("\n");

  const stateOutside = EditorState.create({
    doc: md,
    selection: { anchor: 0 },
  });
  const blocks = findLivePreviewBlocks(stateOutside.doc);
  assert.equal(blocks.length, 3);
  assert.deepEqual(
    blocks.map((b) => b.kind),
    ["code", "mermaid", "table"],
  );

  const countReplaced = (state: EditorState): number => {
    const decos = buildLivePreviewBlockDecorations(state);
    let count = 0;
    const iter = decos.iter();
    while (iter.value) {
      count += 1;
      iter.next();
    }
    return count;
  };

  // Cursor on line 1 ("Intro line"): all 3 blocks are rendered as widgets
  assert.equal(countReplaced(stateOutside), 3);

  // Cursor inside the ts code block: code block reveals raw Markdown, other 2 stay widgets
  const codeLinePos = stateOutside.doc.line(4).from;
  const stateInCode = EditorState.create({ doc: md, selection: { anchor: codeLinePos } });
  assert.equal(countReplaced(stateInCode), 2);

  // Cursor inside the table: table reveals raw Markdown, other 2 stay widgets
  const tableLinePos = stateOutside.doc.line(13).from;
  const stateInTable = EditorState.create({ doc: md, selection: { anchor: tableLinePos } });
  assert.equal(countReplaced(stateInTable), 2);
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

test("FR-019: parseUnorderedListLine handles nested bullets and EditorStatusBar stays compact by default", async () => {
  const { parseUnorderedListLine, findLivePreviewBlocks } = await import("./cmExtensions.ts");
  const { EditorStatusBar } = await import("./EditorStatusBar.tsx");
  const { Text } = await import("@codemirror/state");

  assert.deepEqual(parseUnorderedListLine("- nivel 1"), { level: 0, prefixLength: 2 });
  assert.deepEqual(parseUnorderedListLine("  * nivel 2"), { level: 1, prefixLength: 4 });
  assert.deepEqual(parseUnorderedListLine("    + nivel 3"), { level: 2, prefixLength: 6 });
  assert.equal(parseUnorderedListLine("- [ ] tarea"), null);
  assert.equal(parseUnorderedListLine("---"), null);

  const doc = Text.of(["---", "title: Demo", "---", "", "| A | B |", "| --- | --- |", "| 1 | 2 |"]);
  const blocks = findLivePreviewBlocks(doc);
  assert.equal(blocks[0]?.kind, "frontmatter");
  assert.equal(blocks[1]?.kind, "table");

  const statusHtml = renderToStaticMarkup(
    createElement(EditorStatusBar, {
      saveStatus: { kind: "saved", savedAt: Date.now() },
      content: "uno dos",
      onRetry: () => {},
      onDiscard: () => {},
      propertiesCount: 3,
      tagsCount: 2,
    }),
  );
  assert.doesNotMatch(statusHtml, /3 propiedades/);
  assert.match(statusHtml, /mm-status-extras-toggle/);

  const hiddenPropsHtml = renderToStaticMarkup(
    createElement(PropertiesHeader, {
      properties: { status: "draft" },
      tags: ["#dev"],
      hideToggle: true,
      expanded: false,
    }),
  );
  assert.equal(hiddenPropsHtml, "");

  const visiblePropsHtml = renderToStaticMarkup(
    createElement(PropertiesHeader, {
      properties: { status: "draft" },
      tags: ["#dev"],
      hideToggle: true,
      expanded: true,
    }),
  );
  assert.match(visiblePropsHtml, /draft/);
  assert.doesNotMatch(visiblePropsHtml, /mm-props-toggle/);
});

test("FR-019: detectListContinuation aligns indented continuation lines under list items", async () => {
  const { detectListContinuation } = await import("./cmExtensions.ts");
  const { Text } = await import("@codemirror/state");

  const doc = Text.of([
    "- **Escenario 1**: Despacho.",
    "  *DADO QUE* hay stock,",
    "  *CUANDO* confirma,",
    "",
    "  Párrafo fuera de lista",
  ]);
  assert.equal(detectListContinuation(doc, 1), null);
  assert.deepEqual(detectListContinuation(doc, 2), { level: 0, indentLength: 2 });
  assert.deepEqual(detectListContinuation(doc, 3), { level: 0, indentLength: 2 });
  assert.equal(detectListContinuation(doc, 5), null);
});

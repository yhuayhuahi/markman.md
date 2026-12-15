import { RangeSetBuilder, type Extension } from "@codemirror/state";
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  keymap,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { markdown } from "@codemirror/lang-markdown";
import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { search, searchKeymap } from "@codemirror/search";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { tags } from "@lezer/highlight";
import type { EditorViewMode } from "./editorSession.ts";

class TaskCheckboxWidget extends WidgetType {
  readonly checked: boolean;
  readonly pos: number;

  constructor(checked: boolean, pos: number) {
    super();
    this.checked = checked;
    this.pos = pos;
  }

  eq(other: TaskCheckboxWidget): boolean {
    return other.checked === this.checked && other.pos === this.pos;
  }

  toDOM(view: EditorView): HTMLElement {
    const span = document.createElement("span");
    span.className = `mm-cm-task-box${this.checked ? " mm-cm-task-box--checked" : ""}`;
    span.textContent = this.checked ? "✓" : "";
    span.setAttribute("role", "checkbox");
    span.setAttribute("aria-checked", String(this.checked));
    span.addEventListener("mousedown", (event) => {
      event.preventDefault();
      const nextChar = this.checked ? " " : "x";
      view.dispatch({
        changes: { from: this.pos, to: this.pos + 1, insert: nextChar },
      });
    });
    return span;
  }
}

class HrWidget extends WidgetType {
  toDOM(): HTMLElement {
    const hr = document.createElement("span");
    hr.className = "mm-cm-hr-widget";
    hr.setAttribute("aria-hidden", "true");
    return hr;
  }
}

interface PendingDeco {
  from: number;
  to: number;
  deco: Decoration;
}

/**
 * Pure decoration builder for pragmatic Live Preview.
 * Styles Markdown constructs and hides syntax markers on inactive lines.
 */
export function buildLivePreviewDecorations(
  view: Pick<EditorView, "state" | "visibleRanges">,
  mode: "live" | "source",
): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  if (mode !== "live") {
    return builder.finish();
  }

  const decos: PendingDeco[] = [];
  const doc = view.state.doc;
  const activeLines = new Set<number>();
  for (const range of view.state.selection.ranges) {
    const startLine = doc.lineAt(range.from).number;
    const endLine = doc.lineAt(range.to).number;
    for (let l = startLine; l <= endLine; l++) activeLines.add(l);
  }

  // Detect optional YAML frontmatter at top of document
  let frontmatterEndLine = 0;
  if (doc.lines >= 2 && doc.line(1).text.trim() === "---") {
    for (let l = 2; l <= doc.lines; l++) {
      if (doc.line(l).text.trim() === "---") {
        frontmatterEndLine = l;
        break;
      }
    }
  }

  const processedLines = new Set<number>();
  for (const { from, to } of view.visibleRanges) {
    let pos = from;
    while (pos <= to) {
      const line = doc.lineAt(pos);
      if (!processedLines.has(line.number)) {
        processedLines.add(line.number);
        const isActive = activeLines.has(line.number);
        const text = line.text;

        if (frontmatterEndLine > 0 && line.number <= frontmatterEndLine) {
          decos.push({
            from: line.from,
            to: line.from,
            deco: Decoration.line({ class: "mm-cm-frontmatter" }),
          });
        } else {
          // Headings
          const headingMatch = text.match(/^(#{1,6})\s+/);
          if (headingMatch) {
            const level = headingMatch[1].length;
            decos.push({
              from: line.from,
              to: line.from,
              deco: Decoration.line({ class: `mm-cm-h${level}` }),
            });
            if (!isActive) {
              decos.push({
                from: line.from,
                to: line.from + headingMatch[0].length,
                deco: Decoration.replace({}),
              });
            }
          }

          // Blockquotes
          const quoteMatch = text.match(/^(>\s*)/);
          if (quoteMatch) {
            decos.push({
              from: line.from,
              to: line.from,
              deco: Decoration.line({ class: "mm-cm-blockquote" }),
            });
            if (!isActive) {
              decos.push({
                from: line.from,
                to: line.from + quoteMatch[1].length,
                deco: Decoration.replace({}),
              });
            }
          }

          // Horizontal rule
          if (!isActive && /^\s*(?:---|___|\*\*\*)\s*$/.test(text)) {
            decos.push({
              from: line.from,
              to: line.to,
              deco: Decoration.replace({ widget: new HrWidget() }),
            });
          }

          // Task lists (- [ ] / - [x])
          const taskMatch = text.match(/^(\s*[-*+]\s+)(\[([ xX])\])(\s+)/);
          if (taskMatch && !isActive) {
            const boxStart = line.from + taskMatch[1].length;
            const boxEnd = boxStart + taskMatch[2].length;
            const checkCharPos = boxStart + 1;
            const checked = taskMatch[3].toLowerCase() === "x";
            decos.push({
              from: boxStart,
              to: boxEnd,
              deco: Decoration.replace({
                widget: new TaskCheckboxWidget(checked, checkCharPos),
              }),
            });
          }

          // Inline bold **text**
          for (const m of text.matchAll(/\*\*([^*\n]+)\*\*/g)) {
            if (m.index === undefined) continue;
            const start = line.from + m.index;
            const end = start + m[0].length;
            decos.push({
              from: start,
              to: end,
              deco: Decoration.mark({ class: "mm-cm-strong" }),
            });
            if (!isActive) {
              decos.push({ from: start, to: start + 2, deco: Decoration.replace({}) });
              decos.push({ from: end - 2, to: end, deco: Decoration.replace({}) });
            }
          }

          // Inline italic *text* (avoiding **)
          for (const m of text.matchAll(/(?<!\*)\*([^*\n]+)\*(?!\*)/g)) {
            if (m.index === undefined) continue;
            const start = line.from + m.index;
            const end = start + m[0].length;
            decos.push({
              from: start,
              to: end,
              deco: Decoration.mark({ class: "mm-cm-em" }),
            });
            if (!isActive) {
              decos.push({ from: start, to: start + 1, deco: Decoration.replace({}) });
              decos.push({ from: end - 1, to: end, deco: Decoration.replace({}) });
            }
          }

          // Inline strikethrough ~~text~~
          for (const m of text.matchAll(/~~([^~\n]+)~~/g)) {
            if (m.index === undefined) continue;
            const start = line.from + m.index;
            const end = start + m[0].length;
            decos.push({
              from: start,
              to: end,
              deco: Decoration.mark({ class: "mm-cm-strike" }),
            });
            if (!isActive) {
              decos.push({ from: start, to: start + 2, deco: Decoration.replace({}) });
              decos.push({ from: end - 2, to: end, deco: Decoration.replace({}) });
            }
          }

          // Inline code `code`
          for (const m of text.matchAll(/`([^`\n]+)`/g)) {
            if (m.index === undefined) continue;
            const start = line.from + m.index;
            const end = start + m[0].length;
            decos.push({
              from: start,
              to: end,
              deco: Decoration.mark({ class: "mm-cm-code" }),
            });
            if (!isActive) {
              decos.push({ from: start, to: start + 1, deco: Decoration.replace({}) });
              decos.push({ from: end - 1, to: end, deco: Decoration.replace({}) });
            }
          }

          // Wikilinks [[target]] or [[target|alias]]
          for (const m of text.matchAll(/\[\[([^\]]+)\]\]/g)) {
            if (m.index === undefined) continue;
            const start = line.from + m.index;
            const end = start + m[0].length;
            decos.push({
              from: start,
              to: end,
              deco: Decoration.mark({ class: "mm-cm-wikilink" }),
            });
            if (!isActive) {
              const inner = m[1];
              const pipeIdx = inner.indexOf("|");
              if (pipeIdx !== -1) {
                decos.push({
                  from: start,
                  to: start + 2 + pipeIdx + 1,
                  deco: Decoration.replace({}),
                });
                decos.push({ from: end - 2, to: end, deco: Decoration.replace({}) });
              } else {
                decos.push({ from: start, to: start + 2, deco: Decoration.replace({}) });
                decos.push({ from: end - 2, to: end, deco: Decoration.replace({}) });
              }
            }
          }

          // Standard markdown links [text](url)
          for (const m of text.matchAll(/(?<!!)\[([^\]\n]+)\]\(([^)\n]+)\)/g)) {
            if (m.index === undefined) continue;
            const start = line.from + m.index;
            const end = start + m[0].length;
            const labelLen = m[1].length;
            decos.push({
              from: start,
              to: end,
              deco: Decoration.mark({ class: "mm-cm-wikilink" }),
            });
            if (!isActive) {
              decos.push({ from: start, to: start + 1, deco: Decoration.replace({}) });
              decos.push({
                from: start + 1 + labelLen,
                to: end,
                deco: Decoration.replace({}),
              });
            }
          }
        }
      }
      if (line.to >= to) break;
      pos = line.to + 1;
    }
  }

  decos.sort((a, b) => {
    if (a.from !== b.from) return a.from - b.from;
    const aIsLine = a.from === a.to && a.deco.spec.attributes === undefined && !a.deco.spec.widget;
    const bIsLine = b.from === b.to && b.deco.spec.attributes === undefined && !b.deco.spec.widget;
    if (aIsLine !== bIsLine) return aIsLine ? -1 : 1;
    return a.to - b.to;
  });

  // Avoid overlapping replace decorations which CodeMirror rejects
  let lastReplaceEnd = -1;
  for (const item of decos) {
    const isReplace = item.deco.spec.widget !== undefined || (item.from !== item.to && item.deco.spec.class === undefined);
    if (isReplace) {
      if (item.from < lastReplaceEnd) continue;
      lastReplaceEnd = item.to;
    }
    builder.add(item.from, item.to, item.deco);
  }

  return builder.finish();
}

export function createLivePreviewPlugin(mode: "live" | "source"): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;

      constructor(view: EditorView) {
        this.decorations = buildLivePreviewDecorations(view, mode);
      }

      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = buildLivePreviewDecorations(update.view, mode);
        }
      }
    },
    {
      decorations: (v) => v.decorations,
    },
  );
}

/**
 * Autocompletion source for `[[wikilinks]]` using `vaultNotePaths`.
 */
export function wikilinkCompletionSource(
  getVaultNotePaths: () => readonly string[],
) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/\[\[[^\[\]\n]*/);
    if (!match) return null;
    const query = match.text.slice(2).toLowerCase();
    const paths = getVaultNotePaths();
    const options = paths
      .filter((notePath) => notePath.toLowerCase().includes(query))
      .slice(0, 50)
      .map((notePath) => {
        const clean = notePath.replace(/\.md$/i, "");
        const title = clean.split("/").pop() ?? clean;
        return {
          label: title,
          detail: notePath,
          apply: `${clean}]]`,
        };
      });

    return {
      from: match.from + 2,
      options,
      filter: false,
    };
  };
}

const MARKMAN_HIGHLIGHT_STYLE = HighlightStyle.define([
  { tag: tags.heading, color: "var(--mm-md-h1-color, var(--mm-accent-heading))", fontWeight: "700" },
  { tag: tags.strong, color: "var(--mm-md-strong-color, inherit)", fontWeight: "700" },
  { tag: tags.emphasis, color: "var(--mm-md-em-color, inherit)", fontStyle: "italic" },
  { tag: tags.link, color: "var(--mm-accent-link)" },
  { tag: tags.url, color: "var(--mm-text-secondary)" },
  { tag: tags.monospace, color: "var(--mm-tok-string)" },
  { tag: tags.quote, color: "var(--mm-text-secondary)", fontStyle: "italic" },
  { tag: tags.meta, color: "var(--mm-text-secondary)" },
]);

export function createBaseEditorExtensions(
  getVaultNotePaths: () => readonly string[],
): Extension[] {
  return [
    history(),
    markdown(),
    syntaxHighlighting(MARKMAN_HIGHLIGHT_STYLE),
    search({ top: true }),
    EditorView.lineWrapping,
    autocompletion({
      override: [wikilinkCompletionSource(getVaultNotePaths)],
    }),
    keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap]),
  ];
}

export function getModeExtension(mode: EditorViewMode): Extension {
  return createLivePreviewPlugin(mode === "source" ? "source" : "live");
}

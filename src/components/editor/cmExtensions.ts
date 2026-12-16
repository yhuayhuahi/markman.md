import { RangeSetBuilder, StateField, type Extension, type Text } from "@codemirror/state";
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

const LIST_BULLETS = ["•", "◦", "▪"] as const;

class ListBulletWidget extends WidgetType {
  readonly level: number;

  constructor(level: number) {
    super();
    this.level = level;
  }

  eq(other: ListBulletWidget): boolean {
    return other.level === this.level;
  }

  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "mm-cm-list-bullet";
    span.setAttribute("aria-hidden", "true");
    span.textContent = LIST_BULLETS[this.level % LIST_BULLETS.length];
    return span;
  }
}

export function parseUnorderedListLine(
  text: string,
): { level: number; prefixLength: number } | null {
  if (/^\s*(?:---|___|\*\*\*)\s*$/.test(text)) {
    return null;
  }
  if (/^(\s*[-*+]\s+)(\[([ xX])\])(\s+)/.test(text)) {
    return null;
  }
  const match = text.match(/^(\s*)([-*+])(\s+)/);
  if (!match) {
    return null;
  }
  const expandedIndent = match[1].replace(/\t/g, "  ").length;
  const level = Math.min(5, Math.floor(expandedIndent / 2));
  return {
    level,
    prefixLength: match[0].length,
  };
}

export function detectListContinuation(
  doc: Text,
  lineNumber: number,
): { level: number; indentLength: number } | null {
  const text = doc.line(lineNumber).text;
  const indentMatch = text.match(/^(\s+)\S/);
  if (!indentMatch) {
    return null;
  }
  if (
    parseUnorderedListLine(text) !== null ||
    /^\s*(?:```|~~~|\||>|#{1,6}\s)/.test(text) ||
    /^(\s*[-*+]\s+)(\[([ xX])\])(\s+)/.test(text)
  ) {
    return null;
  }
  const minLine = Math.max(1, lineNumber - 30);
  for (let l = lineNumber - 1; l >= minLine; l--) {
    const prev = doc.line(l).text;
    if (prev.trim() === "") {
      return null;
    }
    const prevList = parseUnorderedListLine(prev);
    if (prevList !== null) {
      return { level: prevList.level, indentLength: indentMatch[1].length };
    }
    if (/^\s+\S/.test(prev)) {
      continue;
    }
    return null;
  }
  return null;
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

          // Unordered nested lists (-, *, +)
          const listInfo = parseUnorderedListLine(text);
          const listMarkerEnd = taskMatch
            ? taskMatch[1].length
            : listInfo
              ? listInfo.prefixLength
              : 0;
          if (listInfo && !isActive) {
            decos.push({
              from: line.from,
              to: line.from,
              deco: Decoration.line({
                class: `mm-cm-list-line mm-cm-list-level-${listInfo.level}`,
              }),
            });
            decos.push({
              from: line.from,
              to: line.from + listInfo.prefixLength,
              deco: Decoration.replace({
                widget: new ListBulletWidget(listInfo.level),
              }),
            });
          } else if (!listInfo && !taskMatch && !isActive) {
            const continuation = detectListContinuation(doc, line.number);
            if (continuation) {
              decos.push({
                from: line.from,
                to: line.from,
                deco: Decoration.line({
                  class: `mm-cm-list-continuation mm-cm-list-level-${continuation.level}`,
                }),
              });
              decos.push({
                from: line.from,
                to: line.from + continuation.indentLength,
                deco: Decoration.replace({}),
              });
            }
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

          // Inline italic *text* (avoiding ** and leading list marker *)
          for (const m of text.matchAll(/(?<!\*)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)/g)) {
            if (m.index === undefined) continue;
            if (listMarkerEnd > 0 && m.index < listMarkerEnd) continue;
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

export interface LivePreviewBlock {
  kind: "code" | "mermaid" | "table" | "frontmatter";
  startLine: number;
  endLine: number;
  from: number;
  to: number;
  language: string;
  content: string;
}

const FENCE_OPEN_RE = /^\s*(`{3,}|~{3,})\s*([^\s`~]*)/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/;
const SINGLE_COL_TABLE_SEP_RE = /^\s*\|\s*:?-{3,}:?\s*\|\s*$/;

function detectFrontmatterEnd(doc: Pick<Text, "lines" | "line">): number {
  if (doc.lines >= 2 && doc.line(1).text.trim() === "---") {
    for (let l = 2; l <= doc.lines; l++) {
      if (doc.line(l).text.trim() === "---") return l;
    }
  }
  return 0;
}

/**
 * Pure scanner for multi-line blocks (fenced code, Mermaid, Markdown tables)
 * used by Live Preview to match Reading mode when the cursor is outside.
 */
export function findLivePreviewBlocks(
  doc: Pick<Text, "lines" | "line">,
): LivePreviewBlock[] {
  const blocks: LivePreviewBlock[] = [];
  const fmEnd = detectFrontmatterEnd(doc);
  if (fmEnd > 0) {
    const fmStartLine = doc.line(1);
    const fmEndLine = doc.line(fmEnd);
    const fmLines: string[] = [];
    for (let j = 2; j < fmEnd; j++) {
      fmLines.push(doc.line(j).text);
    }
    blocks.push({
      kind: "frontmatter",
      startLine: 1,
      endLine: fmEnd,
      from: fmStartLine.from,
      to: fmEndLine.to,
      language: "yaml",
      content: fmLines.join("\n"),
    });
  }
  let l = fmEnd + 1;

  while (l <= doc.lines) {
    const startLine = doc.line(l);
    const fenceMatch = startLine.text.match(FENCE_OPEN_RE);
    if (fenceMatch) {
      const fenceChar = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const language = (fenceMatch[2] ?? "").trim();
      const closeRe = new RegExp(`^\\s*${fenceChar === "`" ? "`" : "~"}{${fenceLen},}\\s*$`);
      let endLineNum = doc.lines;
      const innerLines: string[] = [];
      for (let j = l + 1; j <= doc.lines; j++) {
        const candidate = doc.line(j);
        if (closeRe.test(candidate.text)) {
          endLineNum = j;
          break;
        }
        innerLines.push(candidate.text);
      }
      const endLine = doc.line(endLineNum);
      blocks.push({
        kind: language.toLowerCase() === "mermaid" ? "mermaid" : "code",
        startLine: l,
        endLine: endLineNum,
        from: startLine.from,
        to: endLine.to,
        language,
        content: innerLines.join("\n"),
      });
      l = endLineNum + 1;
      continue;
    }

    if (
      l + 1 <= doc.lines &&
      startLine.text.includes("|") &&
      (TABLE_SEP_RE.test(doc.line(l + 1).text) || SINGLE_COL_TABLE_SEP_RE.test(doc.line(l + 1).text))
    ) {
      let endLineNum = l + 1;
      const tableLines = [startLine.text, doc.line(l + 1).text];
      for (let j = l + 2; j <= doc.lines; j++) {
        const rowText = doc.line(j).text;
        if (rowText.trim().length === 0 || !rowText.includes("|")) break;
        tableLines.push(rowText);
        endLineNum = j;
      }
      const endLine = doc.line(endLineNum);
      blocks.push({
        kind: "table",
        startLine: l,
        endLine: endLineNum,
        from: startLine.from,
        to: endLine.to,
        language: "table",
        content: tableLines.join("\n"),
      });
      l = endLineNum + 1;
      continue;
    }

    l += 1;
  }

  return blocks;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim();
  const stripped = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  return stripped.split("|").map((cell) => cell.trim());
}

function appendInlineFormatted(parent: HTMLElement, text: string): void {
  const tokenRe = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  for (const match of text.matchAll(tokenRe)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, idx)));
    }
    const token = match[0];
    if (token.startsWith("`")) {
      const el = document.createElement("code");
      el.textContent = token.slice(1, -1);
      parent.appendChild(el);
    } else if (token.startsWith("**")) {
      const el = document.createElement("strong");
      el.textContent = token.slice(2, -2);
      parent.appendChild(el);
    } else {
      const el = document.createElement("em");
      el.textContent = token.slice(1, -1);
      parent.appendChild(el);
    }
    lastIndex = idx + token.length;
  }
  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

class CodeBlockWidget extends WidgetType {
  readonly language: string;
  readonly code: string;
  readonly editPos: number;

  constructor(language: string, code: string, editPos: number) {
    super();
    this.language = language;
    this.code = code;
    this.editPos = editPos;
  }

  eq(other: CodeBlockWidget): boolean {
    return (
      other.language === this.language &&
      other.code === this.code &&
      other.editPos === this.editPos
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "mm-cm-block-widget mm-cm-code-widget";

    const header = document.createElement("div");
    header.className = "mm-code-header";
    const langLabel = document.createElement("span");
    langLabel.className = "mm-code-lang";
    langLabel.textContent = this.language || "code";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "mm-code-copy";
    copyBtn.textContent = "Copiar";
    copyBtn.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        void navigator.clipboard.writeText(this.code);
      }
      copyBtn.textContent = "Copiado";
      setTimeout(() => {
        copyBtn.textContent = "Copiar";
      }, 1200);
    });

    header.appendChild(langLabel);
    header.appendChild(copyBtn);

    const pre = document.createElement("pre");
    const codeEl = document.createElement("code");
    if (this.language) {
      codeEl.className = `language-${this.language}`;
    }
    codeEl.textContent = this.code;
    pre.appendChild(codeEl);

    wrapper.appendChild(header);
    wrapper.appendChild(pre);
    wrapper.addEventListener("mousedown", (event) => {
      if ((event.target as HTMLElement | null)?.closest(".mm-code-copy")) return;
      event.preventDefault();
      view.dispatch({ selection: { anchor: this.editPos }, scrollIntoView: true });
      view.focus();
    });
    return wrapper;
  }
}

let mermaidSeq = 0;

class MermaidBlockWidget extends WidgetType {
  readonly code: string;
  readonly editPos: number;

  constructor(code: string, editPos: number) {
    super();
    this.code = code;
    this.editPos = editPos;
  }

  eq(other: MermaidBlockWidget): boolean {
    return other.code === this.code && other.editPos === this.editPos;
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "mm-cm-block-widget mm-cm-mermaid-widget mm-mermaid-diagram";

    const pre = document.createElement("pre");
    const codeEl = document.createElement("code");
    codeEl.textContent = this.code;
    pre.appendChild(codeEl);
    wrapper.appendChild(pre);

    wrapper.addEventListener("mousedown", (event) => {
      event.preventDefault();
      view.dispatch({ selection: { anchor: this.editPos }, scrollIntoView: true });
      view.focus();
    });

    if (typeof document !== "undefined") {
      const renderId = `mm-cm-mermaid-${++mermaidSeq}`;
      const isLight = document.documentElement?.dataset?.themeMode === "light";
      void import("mermaid")
        .then(async (mod) => {
          const mermaid = mod.default;
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: isLight ? "default" : "dark",
          });
          const { svg } = await mermaid.render(renderId, this.code);
          if (wrapper.isConnected) {
            wrapper.innerHTML = svg;
          }
        })
        .catch(() => {
          // Keep plain-text fallback when syntax is invalid or offline render fails
        });
    }

    return wrapper;
  }
}

class TableBlockWidget extends WidgetType {
  readonly raw: string;
  readonly editPos: number;

  constructor(raw: string, editPos: number) {
    super();
    this.raw = raw;
    this.editPos = editPos;
  }

  eq(other: TableBlockWidget): boolean {
    return other.raw === this.raw && other.editPos === this.editPos;
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "mm-cm-block-widget mm-cm-table-widget";

    const lines = this.raw.split("\n");
    const headers = splitTableRow(lines[0] ?? "");
    const sepCells = splitTableRow(lines[1] ?? "");
    const alignments = sepCells.map((cell) => {
      const left = cell.startsWith(":");
      const right = cell.endsWith(":");
      if (left && right) return "center";
      if (right) return "right";
      return "left";
    });

    const table = document.createElement("table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    headers.forEach((cellText, idx) => {
      const th = document.createElement("th");
      th.style.textAlign = alignments[idx] ?? "left";
      appendInlineFormatted(th, cellText);
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    for (let i = 2; i < lines.length; i++) {
      const rowCells = splitTableRow(lines[i]);
      const tr = document.createElement("tr");
      for (let col = 0; col < headers.length; col++) {
        const td = document.createElement("td");
        td.style.textAlign = alignments[col] ?? "left";
        appendInlineFormatted(td, rowCells[col] ?? "");
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    const scrollBox = document.createElement("div");
    scrollBox.className = "mm-table-scroll";
    scrollBox.appendChild(table);
    wrapper.appendChild(scrollBox);

    wrapper.addEventListener("mousedown", (event) => {
      if (event.target === scrollBox && event.offsetY > scrollBox.clientHeight) {
        return;
      }
      event.preventDefault();
      view.dispatch({ selection: { anchor: this.editPos }, scrollIntoView: true });
      view.focus();
    });

    return wrapper;
  }
}

class FrontmatterCollapsedWidget extends WidgetType {
  readonly lineCount: number;
  readonly editPos: number;

  constructor(lineCount: number, editPos: number) {
    super();
    this.lineCount = lineCount;
    this.editPos = editPos;
  }

  eq(other: FrontmatterCollapsedWidget): boolean {
    return other.lineCount === this.lineCount && other.editPos === this.editPos;
  }

  toDOM(view: EditorView): HTMLElement {
    const pill = document.createElement("div");
    pill.className = "mm-cm-block-widget mm-cm-frontmatter-pill";
    pill.textContent =
      this.lineCount > 0
        ? `Propiedades YAML (${this.lineCount}) · clic para editar`
        : "Propiedades YAML · clic para editar";
    pill.addEventListener("mousedown", (event) => {
      event.preventDefault();
      view.dispatch({ selection: { anchor: this.editPos }, scrollIntoView: true });
      view.focus();
    });
    return pill;
  }
}

export function buildLivePreviewBlockDecorations(
  state: Pick<EditorView["state"], "doc" | "selection">,
): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const doc = state.doc;
  const blocks = findLivePreviewBlocks(doc);
  if (blocks.length === 0) return builder.finish();

  const ranges = state.selection.ranges;
  for (const block of blocks) {
    const focused = ranges.some((r) => {
      const rStart = doc.lineAt(r.from).number;
      const rEnd = doc.lineAt(r.to).number;
      return rStart <= block.endLine && rEnd >= block.startLine;
    });
    if (focused) continue;

    const widget =
      block.kind === "frontmatter"
        ? new FrontmatterCollapsedWidget(
            block.content.split("\n").filter((l) => l.trim().length > 0).length,
            block.from,
          )
        : block.kind === "mermaid"
          ? new MermaidBlockWidget(block.content, block.from)
          : block.kind === "table"
            ? new TableBlockWidget(block.content, block.from)
            : new CodeBlockWidget(block.language, block.content, block.from);

    builder.add(block.from, block.to, Decoration.replace({ block: true, widget }));
  }

  return builder.finish();
}

export function createLivePreviewBlockField(): Extension {
  return StateField.define<DecorationSet>({
    create(state) {
      return buildLivePreviewBlockDecorations(state);
    },
    update(decos, tr) {
      if (tr.docChanged || tr.selection) {
        return buildLivePreviewBlockDecorations(tr.state);
      }
      return decos;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
}

export function getModeExtension(mode: EditorViewMode): Extension {
  if (mode === "source") {
    return createLivePreviewPlugin("source");
  }
  return [createLivePreviewPlugin("live"), createLivePreviewBlockField()];
}

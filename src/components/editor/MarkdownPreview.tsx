import { useEffect, useRef, type MouseEvent } from "react";
import { scrollToPendingSection } from "./wikilinkDom.ts";

export interface MarkdownPreviewProps {
  html: string;
  isLoading?: boolean;
  pendingSection?: string | null;
  onSectionScrolled?: () => void;
  onAnchorClick?: (anchor: HTMLAnchorElement, event: MouseEvent<HTMLDivElement>) => void;
}

const KEYWORD_PATTERN =
  /\b(const|let|var|function|return|if|else|for|while|import|export|from|type|interface|async|await|fn|pub|struct|enum|impl|match|use|mod|def|class|SELECT|FROM|WHERE|INSERT|UPDATE)\b/g;

function highlightCodeText(text: string): DocumentFragment {
  const frag = document.createDocumentFragment();
  const lines = text.split("\n");
  lines.forEach((line, idx) => {
    if (idx > 0) frag.appendChild(document.createTextNode("\n"));
    const trimmed = line.trimStart();
    if (trimmed.startsWith("//") || trimmed.startsWith("# ")) {
      const span = document.createElement("span");
      span.className = "tok-comment";
      span.textContent = line;
      frag.appendChild(span);
      return;
    }
    let lastIndex = 0;
    for (const match of line.matchAll(KEYWORD_PATTERN)) {
      if (match.index === undefined) continue;
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(line.slice(lastIndex, match.index)));
      }
      const span = document.createElement("span");
      span.className = "tok-keyword";
      span.textContent = match[0];
      frag.appendChild(span);
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < line.length) {
      frag.appendChild(document.createTextNode(line.slice(lastIndex)));
    }
  });
  return frag;
}

function enhanceCodeBlocks(container: HTMLElement): void {
  const pres = container.querySelectorAll("pre");
  for (const pre of pres) {
    if (pre.closest(".mm-code-block-wrapper")) continue;
    if (pre.dataset.diagram === "mermaid") continue;
    const codeEl = pre.querySelector("code");
    const langFromAttr = pre.getAttribute("data-lang");
    const langFromClass = codeEl?.className.match(/language-([a-zA-Z0-9_-]+)/)?.[1];
    const lang = langFromAttr || langFromClass || "text";
    const rawCode = codeEl?.textContent ?? pre.textContent ?? "";

    if (codeEl && codeEl.children.length === 0 && rawCode.trim().length > 0) {
      codeEl.textContent = "";
      codeEl.appendChild(highlightCodeText(rawCode));
    }

    const wrapper = document.createElement("div");
    wrapper.className = "mm-code-block-wrapper";

    const header = document.createElement("div");
    header.className = "mm-code-header";

    const langLabel = document.createElement("span");
    langLabel.className = "mm-code-lang";
    langLabel.textContent = lang;

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "mm-code-copy-btn";
    copyBtn.textContent = "Copiar";
    copyBtn.addEventListener("click", () => {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(rawCode).then(() => {
          copyBtn.textContent = "Copiado";
          setTimeout(() => {
            copyBtn.textContent = "Copiar";
          }, 1500);
        });
      }
    });

    header.appendChild(langLabel);
    header.appendChild(copyBtn);

    pre.parentNode?.insertBefore(wrapper, pre);
    wrapper.appendChild(header);
    wrapper.appendChild(pre);
  }
}

function enhanceTables(container: HTMLElement): void {
  const tables = container.querySelectorAll("table");
  for (const table of tables) {
    if (table.closest(".mm-table-scroll")) continue;
    const scrollBox = document.createElement("div");
    scrollBox.className = "mm-table-scroll";
    table.parentNode?.insertBefore(scrollBox, table);
    scrollBox.appendChild(table);
  }
}

export interface MathNodeLike {
  getAttribute: (name: string) => string | null;
  textContent: string | null;
  tagName: string;
}

export function extractMathInput(node: MathNodeLike): { expr: string; displayMode: boolean } | null {
  const expr = (node.textContent ?? "").trim();
  if (!expr) return null;
  const dataMath = node.getAttribute("data-math");
  const displayMode =
    dataMath === "block" ||
    node.tagName.toLowerCase() === "div" ||
    node.getAttribute("data-display") === "block";
  return { expr, displayMode };
}

async function enhanceMermaidAndKatex(
  container: HTMLElement,
  isCancelled: () => boolean,
): Promise<void> {
  const mermaidNodes = container.querySelectorAll<HTMLElement>('[data-diagram="mermaid"]');
  if (mermaidNodes.length > 0) {
    try {
      const mermaidMod = await import("mermaid");
      if (isCancelled()) return;
      const mermaid = mermaidMod.default;
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "dark" });
      for (let i = 0; i < mermaidNodes.length; i++) {
        const node = mermaidNodes[i];
        const source = node.textContent ?? "";
        if (!source.trim()) continue;
        try {
          const { svg } = await mermaid.render(`mm-mermaid-${Date.now()}-${i}`, source);
          if (isCancelled()) return;
          const box = document.createElement("div");
          box.className = "mm-mermaid-diagram";
          box.innerHTML = svg;
          node.replaceWith(box);
        } catch {
          // Silent fallback: leave original plain text/code block intact.
        }
      }
    } catch {
      // Silent fallback if mermaid fails to load.
    }
  }

  const mathNodes = container.querySelectorAll<HTMLElement>("[data-math]");
  if (mathNodes.length > 0) {
    try {
      const [katexMod] = await Promise.all([
        import("katex"),
        import("katex/dist/katex.min.css"),
      ]);
      if (isCancelled()) return;
      const katex = katexMod.default;
      for (const node of mathNodes) {
        const input = extractMathInput(node);
        if (!input) continue;
        try {
          const rendered = katex.renderToString(input.expr, {
            displayMode: input.displayMode,
            throwOnError: true,
          });
          node.innerHTML = rendered;
          if (input.displayMode) node.classList.add("mm-katex-block");
        } catch {
          // Silent fallback: keep original text intact.
        }
      }
    } catch {
      // Silent fallback if katex fails to load.
    }
  }
}

export function MarkdownPreview({
  html,
  isLoading = false,
  pendingSection = null,
  onSectionScrolled,
  onAnchorClick,
}: MarkdownPreviewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    enhanceCodeBlocks(container);
    enhanceTables(container);
    void enhanceMermaidAndKatex(container, () => cancelled);

    scrollToPendingSection(
      container,
      pendingSection,
      isLoading,
      html,
      onSectionScrolled,
    );

    return () => {
      cancelled = true;
    };
  }, [html, isLoading, pendingSection, onSectionScrolled]);

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const rawTarget = event.target;
    if (!(rawTarget instanceof Element)) return;
    const anchor = rawTarget.closest("a");
    if (!anchor) return;

    event.preventDefault();
    onAnchorClick?.(anchor, event);
  };

  return (
    <div
      ref={containerRef}
      className="mm-preview mm-preview-pane"
      data-testid="markdown-preview"
      onClick={handleClick}
      // HTML is guaranteed sanitized by vault_core renderer (Constitution Principle IV)
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

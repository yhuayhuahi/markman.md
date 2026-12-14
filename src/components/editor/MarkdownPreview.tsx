import { useEffect, useRef, type MouseEvent } from "react";
import { scrollToPendingSection } from "./wikilinkDom.ts";

export interface MarkdownPreviewProps {
  html: string;
  isLoading?: boolean;
  pendingSection?: string | null;
  onSectionScrolled?: () => void;
  onAnchorClick?: (anchor: HTMLAnchorElement, event: MouseEvent<HTMLDivElement>) => void;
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
    scrollToPendingSection(
      containerRef.current,
      pendingSection,
      isLoading,
      html,
      onSectionScrolled,
    );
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
      className="mm-preview"
      data-testid="markdown-preview"
      onClick={handleClick}
      // HTML is guaranteed sanitized by vault_core renderer (Constitution Principle IV)
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

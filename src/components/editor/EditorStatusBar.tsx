import { useState } from "react";
import type { SaveStatus } from "./editorSession.ts";

export interface EditorStatusBarProps {
  saveStatus: SaveStatus;
  content: string;
  onRetry: () => void;
  onDiscard: () => void;
  onExportHtml?: () => void;
  onExportPdf?: () => void;
  propertiesCount?: number;
  tagsCount?: number;
  propertiesExpanded?: boolean;
  onTogglePropertiesPanel?: () => void;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return trimmed.split(/\s+/).length;
}

export function EditorStatusBar({
  saveStatus,
  content,
  onRetry,
  onDiscard,
  onExportHtml,
  onExportPdf,
  propertiesCount = 0,
  tagsCount = 0,
  propertiesExpanded = false,
  onTogglePropertiesPanel,
}: EditorStatusBarProps) {
  const [extrasExpanded, setExtrasExpanded] = useState(false);

  if (saveStatus.kind === "idle") {
    return null;
  }

  const words = countWords(content);
  const chars = content.length;

  let pillClass = "mm-status-pill";
  let label = "";

  switch (saveStatus.kind) {
    case "saved":
      pillClass += " mm-status-pill--saved";
      label = "Guardado";
      break;
    case "dirty":
      pillClass += " mm-status-pill--dirty";
      label = "Cambios pendientes";
      break;
    case "saving":
      pillClass += " mm-status-pill--saving";
      label = "Guardando…";
      break;
    case "error":
      pillClass += " mm-status-pill--error";
      label = `Error: ${saveStatus.error.message}`;
      break;
  }

  return (
    <aside
      className="mm-status-bar"
      data-testid="editor-status-bar"
      aria-live="polite"
    >
      <span className={pillClass} data-status-kind={saveStatus.kind}>
        <span className="mm-status-dot" aria-hidden="true" />
        <span>{label}</span>
      </span>

      {saveStatus.kind === "error" ? (
        <>
          <button
            type="button"
            className="mm-status-action"
            onClick={onRetry}
          >
            Reintentar
          </button>
          {saveStatus.failedAction !== "load" ? (
            <button
              type="button"
              className="mm-status-action mm-status-action--danger"
              onClick={onDiscard}
            >
              Descartar
            </button>
          ) : null}
        </>
      ) : null}

      <span className="mm-status-metrics">
        {words} {words === 1 ? "palabra" : "palabras"} · {chars} car.
      </span>

      <button
        type="button"
        className="mm-status-extras-toggle"
        aria-expanded={extrasExpanded}
        title={
          extrasExpanded
            ? "Ocultar contadores de propiedades y etiquetas"
            : "Mostrar contadores de propiedades y etiquetas"
        }
        onClick={() => setExtrasExpanded((prev) => !prev)}
      >
        {extrasExpanded ? "▾" : "▸"}
      </button>

      {extrasExpanded ? (
        <button
          type="button"
          className="mm-status-extras-btn"
          aria-pressed={propertiesExpanded}
          onClick={onTogglePropertiesPanel}
          title={
            propertiesExpanded
              ? "Ocultar panel de propiedades"
              : "Mostrar panel de propiedades"
          }
        >
          {propertiesCount} {propertiesCount === 1 ? "propiedad" : "propiedades"} ·{" "}
          {tagsCount} {tagsCount === 1 ? "etiqueta" : "etiquetas"}
        </button>
      ) : null}

      {onExportHtml ? (
        <button
          type="button"
          className="mm-status-action"
          onClick={onExportHtml}
        >
          Exportar HTML
        </button>
      ) : null}

      {onExportPdf ? (
        <button
          type="button"
          className="mm-status-action"
          onClick={onExportPdf}
        >
          Exportar PDF
        </button>
      ) : null}
    </aside>
  );
}

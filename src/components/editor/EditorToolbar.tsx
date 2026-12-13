import type { EditorViewMode } from "./editorSession.ts";

export interface EditorToolbarProps {
  activePath: string | null;
  viewMode: EditorViewMode;
  onChangeViewMode: (mode: EditorViewMode) => void;
}

const VIEW_MODE_OPTIONS: ReadonlyArray<{ mode: EditorViewMode; label: string }> = [
  { mode: "edit", label: "Edición" },
  { mode: "split", label: "Dividida" },
  { mode: "preview", label: "Lectura" },
];

export function EditorToolbar({
  activePath,
  viewMode,
  onChangeViewMode,
}: EditorToolbarProps) {
  const segments = activePath ? activePath.split("/").filter(Boolean) : [];

  return (
    <header className="mm-editor-toolbar">
      <nav className="mm-breadcrumbs" aria-label="Ruta de la nota">
        {segments.length === 0 ? (
          <span className="mm-breadcrumb-item">Sin nota seleccionada</span>
        ) : (
          segments.map((segment, index) => {
            const isLast = index === segments.length - 1;
            const display = isLast ? segment.replace(/\.md$/i, "") : segment;
            return (
              <span key={`${index}-${segment}`} className="mm-breadcrumb-item">
                {index > 0 ? <span className="mm-breadcrumb-sep"> / </span> : null}
                <span className={isLast ? "mm-breadcrumb-item--active" : undefined}>
                  {display}
                </span>
              </span>
            );
          })
        )}
      </nav>

      <div className="mm-mode-switcher" role="tablist" aria-label="Modo de vista del editor">
        {VIEW_MODE_OPTIONS.map(({ mode, label }) => {
          const isActive = viewMode === mode;
          return (
            <button
              key={mode}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-view-mode={mode}
              className={`mm-mode-btn${isActive ? " mm-mode-btn--active" : ""}`}
              onClick={() => onChangeViewMode(mode)}
            >
              {label}
            </button>
          );
        })}
      </div>
    </header>
  );
}

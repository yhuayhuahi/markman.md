export interface EditorToolbarProps {
  activePath: string | null;
  openTabs?: readonly string[];
  onSelectTab?: (path: string) => void;
  onCloseTab?: (path: string) => void;
  leftCollapsed?: boolean;
  onExpandLeft?: () => void;
  rightCollapsed?: boolean;
  onExpandRight?: () => void;
}

function getTabLabel(path: string): string {
  const parts = path.split("/").filter(Boolean);
  const file = parts[parts.length - 1] ?? path;
  return file.replace(/\.md$/i, "");
}

export function EditorToolbar({
  activePath,
  openTabs,
  onSelectTab,
  onCloseTab,
  leftCollapsed,
  onExpandLeft,
  rightCollapsed,
  onExpandRight,
}: EditorToolbarProps) {
  const tabs =
    openTabs && openTabs.length > 0
      ? openTabs
      : activePath
        ? [activePath]
        : [];

  return (
    <header className="mm-editor-toolbar">
      {leftCollapsed && onExpandLeft ? (
        <button
          type="button"
          className="mm-panel-icon-btn mm-panel-icon-btn--edge-left"
          title="Mostrar explorador"
          aria-label="Mostrar explorador"
          onClick={onExpandLeft}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="9" y1="3" x2="9" y2="21" />
          </svg>
        </button>
      ) : null}

      <div className="mm-tabs-strip" role="tablist" aria-label="Notas abiertas">
        {tabs.length === 0 ? (
          <span className="mm-tabs-empty">Sin pestañas abiertas</span>
        ) : (
          tabs.map((tabPath) => {
            const isActive = tabPath === activePath;
            const label = getTabLabel(tabPath);
            return (
              <div
                key={tabPath}
                role="tab"
                aria-selected={isActive}
                title={tabPath}
                className={`mm-tab${isActive ? " mm-tab--active" : ""}`}
                onClick={() => {
                  if (!isActive) onSelectTab?.(tabPath);
                }}
              >
                <span className="mm-tab-label">{label}</span>
                {onCloseTab ? (
                  <button
                    type="button"
                    className="mm-tab-close"
                    aria-label={`Cerrar ${label}`}
                    title={`Cerrar ${label}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onCloseTab(tabPath);
                    }}
                  >
                    ×
                  </button>
                ) : null}
              </div>
            );
          })
        )}
      </div>

      {rightCollapsed && onExpandRight ? (
        <button
          type="button"
          className="mm-panel-icon-btn mm-panel-icon-btn--edge-right"
          title="Mostrar panel de relaciones"
          aria-label="Mostrar panel de relaciones"
          onClick={onExpandRight}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <line x1="15" y1="3" x2="15" y2="21" />
          </svg>
        </button>
      ) : null}
    </header>
  );
}

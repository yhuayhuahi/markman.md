import { GRAPH_TAB_ID, SETTINGS_TAB_ID } from "./specialTabs.ts";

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
  if (path === SETTINGS_TAB_ID) return "Configuración";
  if (path === GRAPH_TAB_ID) return "Grafo global";
  const parts = path.split("/").filter(Boolean);
  const file = parts[parts.length - 1] ?? path;
  return file.replace(/\.md$/i, "");
}

function SpecialTabIcon({ path }: { path: string }) {
  if (path === SETTINGS_TAB_ID) {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    );
  }
  if (path === GRAPH_TAB_ID) {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="6" cy="6" r="2.5" />
        <circle cx="18" cy="7" r="2.5" />
        <circle cx="12" cy="18" r="2.5" />
        <line x1="8.2" y1="7.2" x2="15.5" y2="7" />
        <line x1="7.2" y1="8.2" x2="10.8" y2="15.8" />
        <line x1="16.8" y1="9.2" x2="13.2" y2="15.8" />
      </svg>
    );
  }
  return null;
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
                title={label}
                className={`mm-tab${isActive ? " mm-tab--active" : ""}`}
                onClick={() => {
                  if (!isActive) onSelectTab?.(tabPath);
                }}
              >
                <SpecialTabIcon path={tabPath} />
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

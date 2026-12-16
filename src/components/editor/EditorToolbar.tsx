import { UiIcon } from "../icons/UiIcon.tsx";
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
    return <UiIcon name="settings" size={13} />;
  }
  if (path === GRAPH_TAB_ID) {
    return <UiIcon name="graph" size={13} />;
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
          <UiIcon name="panel-left-open" size={15} />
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
          <UiIcon name="panel-right-open" size={15} />
        </button>
      ) : null}
    </header>
  );
}

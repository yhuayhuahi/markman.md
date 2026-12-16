import type { VaultNode } from "../../types/contracts.ts";
import { useMemo, useState } from "react";
import { ipcClient, type VaultIpcClient } from "../../services/ipc.ts";
import { UiIcon } from "../icons/UiIcon.tsx";
import { SearchPanel } from "../sidebar/SearchPanel.tsx";
import { mapBacklinksToDisplay } from "./backlinksModel.ts";
import { GraphView } from "./GraphView.tsx";
import { extractOutlineHeadings } from "./outlineModel.ts";
import "./backlinks.css";

export type RightPanelTab = "backlinks" | "outline" | "graph" | "search";

export interface BacklinksPanelProps {
  /** Ruta relativa de la nota activa, o null si no hay nota seleccionada. */
  activePath: string | null;
  /** Lista de rutas entrantes (`NoteDocument.backlinks`). */
  backlinks: readonly string[];
  /** Lista de enlaces rotos (`NoteDocument.broken_links`). */
  brokenLinks: readonly string[];
  /** Contenido Markdown actual (borrador en vivo) para extraer Outline H1–H6. */
  markdownContent?: string;
  /** Callback al hacer clic sobre un backlink entrante para abrir esa nota. */
  onSelectNote: (targetPath: string) => void;
  /** Callback al hacer clic sobre un encabezado en la pestaña Outline. */
  onSelectHeading?: (headingText: string, line: number) => void;
  /** Callback opcional al hacer clic sobre un enlace roto en el panel. */
  onBrokenLinkClick?: (target: string) => void;
  /** Callback opcional para contraer este panel lateral desde su cabecera superior. */
  onCollapse?: () => void;
  /** Pestaña inicial del panel derecho (default: "backlinks"). */
  defaultTab?: RightPanelTab;
  /** Cliente IPC opcional para GraphView local y búsqueda. */
  ipc?: VaultIpcClient;
  /** Clave de bóveda para reiniciar búsqueda al cambiar de bóveda. */
  vaultKey?: string | number | null;
  vaultTree?: VaultNode | null;
}

export function BacklinksPanel({
  activePath,
  backlinks,
  brokenLinks,
  markdownContent = "",
  onSelectNote,
  onSelectHeading,
  onBrokenLinkClick,
  onCollapse,
  defaultTab = "backlinks",
  ipc = ipcClient,
  vaultKey,
  vaultTree,
}: BacklinksPanelProps) {
  const [activeTab, setActiveTab] = useState<RightPanelTab>(defaultTab);
  const incomingItems = activePath !== null ? mapBacklinksToDisplay(backlinks) : [];
  const outlineItems = useMemo(
    () => (activePath !== null ? extractOutlineHeadings(markdownContent) : []),
    [activePath, markdownContent],
  );

  return (
    <aside className="mm-backlinks-panel" aria-label="Panel de relaciones">
      <header className="mm-backlinks-topbar">
        <div className="mm-backlinks-topbar-tools" style={{ flex: 1, minWidth: 0 }}>
          {onCollapse ? (
            <button
              type="button"
              className="mm-backlinks-icon-btn"
              title="Ocultar panel de relaciones"
              aria-label="Ocultar panel de relaciones"
              onClick={onCollapse}
            >
              <UiIcon name="panel-right-close" size={15} />
            </button>
          ) : null}

          <div className="mm-right-tabs" role="tablist" aria-label="Vistas del panel derecho">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "backlinks"}
              title="Backlinks y enlaces rotos"
              aria-label="Backlinks"
              className={`mm-right-tab-btn${activeTab === "backlinks" ? " mm-right-tab-btn--active" : ""}`}
              onClick={() => setActiveTab("backlinks")}
            >
              <UiIcon name="backlinks" size={14} />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "outline"}
              title="Outline (encabezados)"
              aria-label="Outline"
              className={`mm-right-tab-btn${activeTab === "outline" ? " mm-right-tab-btn--active" : ""}`}
              onClick={() => setActiveTab("outline")}
            >
              <UiIcon name="outline" size={14} />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "graph"}
              title="Grafo local"
              aria-label="Grafo"
              className={`mm-right-tab-btn${activeTab === "graph" ? " mm-right-tab-btn--active" : ""}`}
              onClick={() => setActiveTab("graph")}
            >
              <UiIcon name="graph" size={14} />
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "search"}
              title="Buscar en la bóveda"
              aria-label="Buscar"
              className={`mm-right-tab-btn${activeTab === "search" ? " mm-right-tab-btn--active" : ""}`}
              onClick={() => setActiveTab("search")}
            >
              <UiIcon name="search" size={14} />
            </button>
          </div>
        </div>
      </header>

      {activeTab === "search" ? (
        <div className="mm-search-tab-body" data-testid="right-search-panel">
          <SearchPanel ipc={ipc} vaultKey={vaultKey} tree={vaultTree} onSelectNote={onSelectNote} />
        </div>
      ) : activePath === null ? (
        <div className="mm-backlinks-empty-global" data-testid="backlinks-empty-global">
          <p>Selecciona una nota para explorar sus backlinks, esquema y grafo local.</p>
        </div>
      ) : activeTab === "backlinks" ? (
        <div className="mm-backlinks-body">
          <section className="mm-backlinks-section" aria-label="Backlinks entrantes">
            <header className="mm-backlinks-header">
              <h3 className="mm-backlinks-title">Backlinks entrantes</h3>
              <span className="mm-backlinks-badge">{incomingItems.length}</span>
            </header>

            {incomingItems.length === 0 ? (
              <p className="mm-backlinks-section-empty">
                Ninguna otra nota enlaza hacia esta nota todavía.
              </p>
            ) : (
              <ul className="mm-backlinks-list">
                {incomingItems.map((item) => (
                  <li key={item.path}>
                    <button
                      type="button"
                      className="mm-backlinks-item-btn"
                      title={item.path}
                      onClick={() => onSelectNote(item.path)}
                    >
                      <span className="mm-backlinks-item-title">{item.title}</span>
                      {item.folder.length > 0 ? (
                        <span className="mm-backlinks-item-folder">{item.folder}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mm-backlinks-section" aria-label="Enlaces rotos">
            <header className="mm-backlinks-header">
              <h3 className="mm-backlinks-title mm-backlinks-title--broken">
                Enlaces rotos
              </h3>
              <span className="mm-backlinks-badge mm-backlinks-badge--broken">
                {brokenLinks.length}
              </span>
            </header>

            {brokenLinks.length === 0 ? (
              <p className="mm-backlinks-section-empty">
                No se detectaron enlaces rotos en esta nota.
              </p>
            ) : (
              <ul className="mm-backlinks-list">
                {brokenLinks.map((target) => (
                  <li key={target}>
                    <button
                      type="button"
                      className="mm-broken-item-btn"
                      onClick={() => onBrokenLinkClick?.(target)}
                    >
                      <span>[[{target}]]</span>
                      <span>Sin crear</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : activeTab === "outline" ? (
        <div className="mm-backlinks-body" data-testid="outline-panel">
          {outlineItems.length === 0 ? (
            <p className="mm-backlinks-section-empty">
              Esta nota no contiene encabezados.
            </p>
          ) : (
            <ul className="mm-outline-list" aria-label="Esquema de encabezados">
              {outlineItems.map((heading) => (
                <li key={heading.id}>
                  <button
                    type="button"
                    className={`mm-outline-item-btn mm-outline-level-${heading.level}`}
                    title={`Línea ${heading.line}: ${heading.text}`}
                    onClick={() => onSelectHeading?.(heading.text, heading.line)}
                  >
                    {heading.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="mm-backlinks-body" style={{ padding: "8px" }}>
          <GraphView
            mode="local"
            centerPath={activePath}
            onSelectNote={onSelectNote}
            ipc={ipc}
          />
        </div>
      )}
    </aside>
  );
}

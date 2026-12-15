import { useMemo, useState } from "react";
import type { VaultIpcClient } from "../../services/ipc.ts";
import { mapBacklinksToDisplay } from "./backlinksModel.ts";
import { GraphView } from "./GraphView.tsx";
import { extractOutlineHeadings } from "./outlineModel.ts";
import "./backlinks.css";

export type RightPanelTab = "backlinks" | "outline" | "graph";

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
  /** Cliente IPC opcional para GraphView local. */
  ipc?: VaultIpcClient;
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
  ipc,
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
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <line x1="15" y1="3" x2="15" y2="21" />
              </svg>
            </button>
          ) : null}

          <div className="mm-right-tabs" role="tablist" aria-label="Vistas del panel derecho">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "backlinks"}
              className={`mm-right-tab-btn${activeTab === "backlinks" ? " mm-right-tab-btn--active" : ""}`}
              onClick={() => setActiveTab("backlinks")}
            >
              Backlinks
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "outline"}
              className={`mm-right-tab-btn${activeTab === "outline" ? " mm-right-tab-btn--active" : ""}`}
              onClick={() => setActiveTab("outline")}
            >
              Outline
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "graph"}
              className={`mm-right-tab-btn${activeTab === "graph" ? " mm-right-tab-btn--active" : ""}`}
              onClick={() => setActiveTab("graph")}
            >
              Grafo
            </button>
          </div>
        </div>
      </header>

      {activePath === null ? (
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

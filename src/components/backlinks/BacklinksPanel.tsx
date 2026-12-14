import { mapBacklinksToDisplay } from "./backlinksModel.ts";
import "./backlinks.css";

export interface BacklinksPanelProps {
  /** Ruta relativa de la nota activa, o null si no hay nota seleccionada. */
  activePath: string | null;
  /** Lista de rutas entrantes (`NoteDocument.backlinks`). */
  backlinks: readonly string[];
  /** Lista de enlaces rotos (`NoteDocument.broken_links`). */
  brokenLinks: readonly string[];
  /** Callback al hacer clic sobre un backlink entrante para abrir esa nota. */
  onSelectNote: (targetPath: string) => void;
  /** Callback opcional al hacer clic sobre un enlace roto en el panel. */
  onBrokenLinkClick?: (target: string) => void;
  /** Callback opcional para contraer este panel lateral desde su cabecera superior. */
  onCollapse?: () => void;
}

export function BacklinksPanel({
  activePath,
  backlinks,
  brokenLinks,
  onSelectNote,
  onBrokenLinkClick,
  onCollapse,
}: BacklinksPanelProps) {
  const incomingItems = activePath !== null ? mapBacklinksToDisplay(backlinks) : [];

  return (
    <aside className="mm-backlinks-panel" aria-label="Panel de relaciones">
      <header className="mm-backlinks-topbar">
        <div className="mm-backlinks-topbar-tools">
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
          <span className="mm-backlinks-topbar-label">Relaciones</span>
        </div>
      </header>

      {activePath === null ? (
        <div className="mm-backlinks-empty-global" data-testid="backlinks-empty-global">
          <p>Selecciona una nota para explorar sus backlinks y enlaces rotos.</p>
        </div>
      ) : (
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
                      data-broken-target={target}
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
      )}
    </aside>
  );
}

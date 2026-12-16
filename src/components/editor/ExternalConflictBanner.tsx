import type { ExternalConflict, ExternalNotice } from "./editorSession.ts";

export interface ExternalConflictBannerProps {
  conflict: ExternalConflict | null;
  notice: ExternalNotice | null;
  onReloadExternal: () => void;
  onKeepMine: () => void;
  onDiscardAndClose: () => void;
  onDismissNotice: () => void;
}

export function ExternalConflictBanner({
  conflict,
  notice,
  onReloadExternal,
  onKeepMine,
  onDiscardAndClose,
  onDismissNotice,
}: ExternalConflictBannerProps) {
  if (conflict !== null) {
    if (conflict.kind === "modified") {
      return (
        <div
          className="mm-banner mm-banner--warn"
          role="alert"
          data-testid="external-conflict-banner"
          data-conflict-source={conflict.source}
        >
          <span className="mm-banner-message">
            La nota <strong>{conflict.path}</strong> cambió externamente mientras tenías cambios sin guardar. El auto-guardado está pausado.
          </span>
          <div className="mm-banner-actions">
            <button type="button" className="mm-btn" onClick={onReloadExternal}>
              Recargar versión externa
            </button>
            <button
              type="button"
              className="mm-btn mm-btn--primary"
              onClick={onKeepMine}
            >
              Conservar mis cambios
            </button>
          </div>
        </div>
      );
    }

    if (conflict.kind === "renamed") {
      return (
        <div
          className="mm-banner mm-banner--warn"
          role="alert"
          data-testid="external-conflict-banner"
          data-conflict-source={conflict.source}
        >
          <span className="mm-banner-message">
            La nota <strong>{conflict.oldPath}</strong> se renombró externamente a{" "}
            <strong>{conflict.newPath}</strong>. El auto-guardado está pausado.
          </span>
          <div className="mm-banner-actions">
            <button
              type="button"
              className="mm-btn mm-btn--primary"
              onClick={onKeepMine}
            >
              Guardar en nueva ruta
            </button>
            <button type="button" className="mm-btn" onClick={onReloadExternal}>
              Recargar versión externa
            </button>
          </div>
        </div>
      );
    }

    return (
      <div
        className="mm-banner mm-banner--error"
        role="alert"
        data-testid="external-conflict-banner"
      >
        <span className="mm-banner-message">
          La nota <strong>{conflict.path}</strong> fue eliminada externamente, pero conservas cambios sin guardar.
        </span>
        <div className="mm-banner-actions">
          <button
            type="button"
            className="mm-btn mm-btn--primary"
            onClick={onKeepMine}
          >
            Recrear nota
          </button>
          <button
            type="button"
            className="mm-btn mm-btn--danger"
            onClick={onDiscardAndClose}
          >
            Descartar y cerrar
          </button>
        </div>
      </div>
    );
  }

  if (notice !== null) {
    const message =
      notice.kind === "deleted_clean"
        ? `La nota ${notice.path} fue eliminada externamente.`
        : `La nota destino [[${notice.target}]] aún no existe en la bóveda.`;

    return (
      <div
        className="mm-banner mm-banner--info"
        role="status"
        data-testid="external-notice-banner"
      >
        <span className="mm-banner-message">{message}</span>
        <div className="mm-banner-actions">
          <button type="button" className="mm-btn" onClick={onDismissNotice}>
            Cerrar
          </button>
        </div>
      </div>
    );
  }

  return null;
}

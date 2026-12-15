import { useImperativeHandle, type Ref } from "react";
import type { VaultIpcClient } from "../../services/ipc.ts";
import type { NoteDocument } from "../../types/contracts.ts";
import type { EditorViewMode } from "./editorSession.ts";
import { EditorStatusBar } from "./EditorStatusBar.tsx";
import { EditorToolbar } from "./EditorToolbar.tsx";
import { ExternalConflictBanner } from "./ExternalConflictBanner.tsx";
import { MarkdownPreview } from "./MarkdownPreview.tsx";
import { MarkdownTextarea } from "./MarkdownTextarea.tsx";
import { useEditorSession } from "./useEditorSession.ts";
import { classifyAnchorClick } from "./wikilinkDom.ts";
import "./editor.css";

const MODE_CYCLE_ORDER: readonly EditorViewMode[] = ["edit", "split", "preview"];

const MODE_META: Record<EditorViewMode, { label: string; nextLabel: string }> = {
  edit: { label: "Edición", nextLabel: "Dividida" },
  split: { label: "Dividida", nextLabel: "Lectura" },
  preview: { label: "Lectura", nextLabel: "Edición" },
};

function ModeIcon({ mode }: { mode: EditorViewMode }) {
  if (mode === "edit") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    );
  }
  if (mode === "split") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <line x1="12" y1="4" x2="12" y2="20" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export interface EditorViewHandle {
  prepareVaultMutation(path: string | null): Promise<boolean>;
}

export interface EditorViewProps {
  ref?: Ref<EditorViewHandle>;
  vaultMutationPending?: boolean;
  /** Ruta relativa de la nota abierta, o null si no hay nota seleccionada. */
  notePath: string | null;
  /** Lista de rutas abiertas como pestañas (solo rutas, sin caché HTML en RAM). */
  openTabs?: readonly string[];
  /** Callback al seleccionar otra pestaña (ejecutado tras flush saliente exitoso). */
  onSelectTab?: (path: string) => void;
  /** Callback al cerrar una pestaña (ejecutado tras flush saliente exitoso si es la activa). */
  onCloseTab?: (path: string) => void;
  /** Estado de colapso del panel izquierdo para mostrar botón de expansión en la barra superior. */
  leftCollapsed?: boolean;
  onExpandLeft?: () => void;
  /** Estado de colapso del panel derecho para mostrar botón de expansión en la barra superior. */
  rightCollapsed?: boolean;
  onExpandRight?: () => void;
  /** Sección opcional (#seccion) a la que desplazar al abrir/renderizar la nota. */
  targetSection?: string | null;
  /** Modo de vista inicial si el padre no controla el estado (default: "split"). */
  defaultViewMode?: EditorViewMode;
  /** Callback cuando el usuario hace clic en un [[wikilink]] válido (emitido tras flush saliente exitoso si estaba sucia). */
  onNavigate?: (targetPath: string, section?: string) => void;
  /** Callback cuando la nota activa cambia de ruta (`Renamed`) o se revierte a la ruta vigente tras fallo de flush (`FR-008`). */
  onActivePathChange?: (newPath: string) => void;
  /** Callback cuando la nota activa se cierra (tanto tras `Deleted` limpio como tras `Deleted` sucio + "Descartar y cerrar"). */
  onNoteClosed?: (closedPath: string) => void;
  /** Callback informativo cuando el usuario hace clic en un [[wikilink]] roto. */
  onBrokenLinkClick?: (target: string, label?: string) => void;
  /** Callback opcional cuando se intercepta un enlace externo (http/https/mailto). */
  onExternalLinkClick?: (href: string) => void;
  /** Emite el NoteDocument vigente cada vez que carga, guarda o refresca relaciones (alimenta BacklinksPanel). */
  onDocumentChange?: (doc: NoteDocument | null) => void;
  /** Inyección opcional del cliente IPC (por defecto usa `ipcClient` de `src/services/ipc.ts`). */
  ipc?: VaultIpcClient;
}

export function EditorView(props: EditorViewProps) {
  const { state, controller } = useEditorSession({
    notePath: props.notePath,
    targetSection: props.targetSection,
    defaultViewMode: props.defaultViewMode,
    ipc: props.ipc,
    onDocumentChange: props.onDocumentChange,
    onActivePathChange: props.onActivePathChange,
    onNoteClosed: props.onNoteClosed,
  });

  useImperativeHandle(props.ref, () => ({
    async prepareVaultMutation(path) {
      const current = controller.getState();
      if (path !== null && path !== current.activePath) return true;
      if (current.conflict) return false;
      return controller.flushSave();
    },
  }), [controller]);

  const showEditor = state.viewMode === "edit" || state.viewMode === "split";
  const showPreview = state.viewMode === "preview" || state.viewMode === "split";
  const workspaceClass =
    state.viewMode === "split"
      ? "mm-editor-workspace mm-editor-workspace--split"
      : "mm-editor-workspace";

  const cycleViewMode = () => {
    const idx = MODE_CYCLE_ORDER.indexOf(state.viewMode);
    const next = MODE_CYCLE_ORDER[(idx + 1) % MODE_CYCLE_ORDER.length];
    controller.setViewMode(next);
  };

  const handleSelectTab = (path: string) => {
    void controller.flushBeforeNavigate().then((ok) => {
      if (ok) {
        props.onSelectTab?.(path);
      }
    });
  };

  const handleCloseTab = (path: string) => {
    if (path === state.activePath) {
      void controller.flushBeforeNavigate().then((ok) => {
        if (ok) {
          props.onCloseTab?.(path);
        }
      });
      return;
    }
    props.onCloseTab?.(path);
  };

  const modeMeta = MODE_META[state.viewMode];

  return (
    <section className="mm-editor-shell" aria-label="Área de edición de nota" inert={props.vaultMutationPending}>
      <EditorToolbar
        activePath={state.activePath}
        openTabs={props.openTabs}
        onSelectTab={handleSelectTab}
        onCloseTab={props.onCloseTab ? handleCloseTab : undefined}
        leftCollapsed={props.leftCollapsed}
        onExpandLeft={props.onExpandLeft}
        rightCollapsed={props.rightCollapsed}
        onExpandRight={props.onExpandRight}
      />

      <ExternalConflictBanner
        conflict={state.conflict}
        notice={state.notice}
        onReloadExternal={() => void controller.resolveConflictReload()}
        onKeepMine={() => void controller.resolveConflictKeepMine()}
        onDiscardAndClose={() => controller.discardDeletedAndClose()}
        onDismissNotice={() => controller.dismissNotice()}
      />

      {state.activePath === null ? (
        <div className="mm-editor-empty" data-testid="editor-empty-state">
          <h2 className="mm-editor-empty-title">Ninguna nota abierta</h2>
          <p className="mm-editor-empty-subtitle">
            Selecciona una carpeta y abre una nota desde el explorador para comenzar a escribir o leer.
          </p>
        </div>
      ) : (
        <div className="mm-editor-stage">
          <button
            type="button"
            className="mm-floating-mode-btn"
            data-view-mode={state.viewMode}
            title={`Modo actual: ${modeMeta.label} — clic para cambiar a ${modeMeta.nextLabel}`}
            aria-label={`Modo actual: ${modeMeta.label}. Cambiar a ${modeMeta.nextLabel}`}
            onClick={cycleViewMode}
          >
            <ModeIcon mode={state.viewMode} />
            <span>{modeMeta.label}</span>
          </button>

          <div className={workspaceClass}>
            {showEditor ? (
              <div className="mm-pane mm-pane--editor">
                <MarkdownTextarea
                  value={state.draftContent}
                  disabled={state.isLoading || props.vaultMutationPending}
                  onChange={(next) => controller.updateDraft(next)}
                />
              </div>
            ) : null}

            {showPreview ? (
              <div className="mm-pane mm-pane--preview">
                <MarkdownPreview
                  html={state.previewHtml}
                  isLoading={state.isLoading}
                  pendingSection={state.pendingSection}
                  onSectionScrolled={() => controller.clearPendingSection()}
                  onAnchorClick={(anchor) => {
                    const action = classifyAnchorClick(anchor);
                    if (action.kind === "wikilink") {
                      void controller.flushBeforeNavigate().then((ok) => {
                        if (ok) {
                          props.onNavigate?.(action.target, action.section);
                        }
                      });
                      return;
                    }
                    if (action.kind === "broken") {
                      if (props.onBrokenLinkClick) {
                        props.onBrokenLinkClick(action.target, action.label);
                      } else {
                        controller.showBrokenLinkNotice(action.target);
                      }
                      return;
                    }
                    if (action.kind === "external") {
                      props.onExternalLinkClick?.(action.href);
                    }
                  }}
                />
              </div>
            ) : null}
          </div>
        </div>
      )}

      {state.activePath !== null ? (
        <EditorStatusBar
          saveStatus={state.saveStatus}
          content={state.draftContent}
          onRetry={() => void controller.retryFailedAction()}
          onDiscard={() => controller.discardLocalChanges()}
        />
      ) : null}
    </section>
  );
}

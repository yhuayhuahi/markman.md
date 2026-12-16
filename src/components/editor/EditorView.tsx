import { useImperativeHandle, useRef, useState, type Ref } from "react";
import type { VaultIpcClient } from "../../services/ipc.ts";
import type { NoteDocument, VaultConfig } from "../../types/contracts.ts";
import type { EditorViewMode } from "./editorSession.ts";
import { EditorStatusBar } from "./EditorStatusBar.tsx";
import { EditorToolbar } from "./EditorToolbar.tsx";
import { ExternalConflictBanner } from "./ExternalConflictBanner.tsx";
import {
  MarkdownCodeMirror,
  type MarkdownCodeMirrorHandle,
} from "./MarkdownCodeMirror.tsx";
import { MarkdownPreview } from "./MarkdownPreview.tsx";
import { PropertiesHeader } from "./PropertiesHeader.tsx";
import { SettingsTab } from "./SettingsTab.tsx";
import { GRAPH_TAB_ID, SETTINGS_TAB_ID, isSpecialTab } from "./specialTabs.ts";
import { GraphView } from "../backlinks/GraphView.tsx";
import { useEditorSession } from "./useEditorSession.ts";
import { classifyAnchorClick } from "./wikilinkDom.ts";
import "./editor.css";

const MODE_CYCLE_ORDER: readonly EditorViewMode[] = ["live", "preview", "source"];

const MODE_META: Record<EditorViewMode, { label: string; nextLabel: string }> = {
  live: { label: "Live Preview", nextLabel: "Lectura" },
  preview: { label: "Lectura", nextLabel: "Fuente" },
  source: { label: "Fuente", nextLabel: "Live Preview" },
};

function ModeIcon({ mode }: { mode: EditorViewMode }) {
  if (mode === "live") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    );
  }
  if (mode === "source") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="16 18 22 12 16 6" />
        <polyline points="8 6 2 12 8 18" />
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
  scrollToHeading?(headingText: string, line?: number): void;
}

export interface EditorViewProps {
  ref?: Ref<EditorViewHandle>;
  vaultMutationPending?: boolean;
  /** Ruta relativa de la nota abierta (o SpecialTabId), o null si no hay nota seleccionada. */
  notePath: string | null;
  /** Lista de rutas abiertas como pestañas (solo rutas, sin caché HTML en RAM). */
  openTabs?: readonly string[];
  /** Rutas relativas de las notas de la bóveda para autocompletado `[[`. */
  vaultNotePaths?: readonly string[];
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
  /** Modo de vista inicial si el padre no controla el estado (default: "live"). */
  defaultViewMode?: EditorViewMode;
  /** Callback cuando el usuario hace clic en un [[wikilink]] válido (emitido tras flush saliente exitoso si estaba sucia). */
  onNavigate?: (targetPath: string, section?: string) => void;
  /** Callback al pulsar una etiqueta `#tag` en las propiedades de la nota. */
  onSelectTag?: (tag: string) => void;
  /** Callback cuando cambia el borrador en memoria (alimenta Outline en vivo). */
  onDraftChange?: (draft: string, activePath: string | null) => void;
  /** Callback cuando cambia la configuración desde la pestaña `__settings__`. */
  onConfigChange?: (config: VaultConfig) => void;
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
  const cmRef = useRef<MarkdownCodeMirrorHandle | null>(null);
  const [propertiesExpanded, setPropertiesExpanded] = useState(false);
  const { state, controller } = useEditorSession({
    notePath: props.notePath,
    targetSection: props.targetSection,
    defaultViewMode: props.defaultViewMode,
    ipc: props.ipc,
    onDocumentChange: props.onDocumentChange,
    onDraftChange: props.onDraftChange,
    onActivePathChange: props.onActivePathChange,
    onNoteClosed: props.onNoteClosed,
  });

  useImperativeHandle(
    props.ref,
    () => ({
      async prepareVaultMutation(path) {
        const current = controller.getState();
        if (path !== null && path !== current.activePath) return true;
        if (current.conflict) return false;
        return controller.flushSave();
      },
      scrollToHeading(headingText: string, line?: number) {
        const current = controller.getState();
        if (current.viewMode === "preview") {
          controller.openNote(current.activePath, headingText);
          return;
        }
        if (typeof line === "number" && line > 0) {
          cmRef.current?.scrollToLine(line);
        }
      },
    }),
    [controller],
  );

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

  const propertiesCount = Object.keys(state.note?.properties ?? {}).length;
  const tagsCount = state.note?.tags.length ?? 0;

  return (
    <section
      className="mm-editor-shell"
      aria-label="Área de edición de nota"
      inert={props.vaultMutationPending}
    >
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
      ) : state.activePath === SETTINGS_TAB_ID ? (
        <SettingsTab ipc={props.ipc} onConfigChange={props.onConfigChange} />
      ) : state.activePath === GRAPH_TAB_ID ? (
        <div className="mm-graph-tab">
          <GraphView
            mode="global"
            ipc={props.ipc}
            onSelectNote={(targetPath) => {
              props.onNavigate?.(targetPath);
            }}
          />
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

          {state.note ? (
            <PropertiesHeader
              properties={state.note.properties}
              tags={state.note.tags}
              onSelectTag={props.onSelectTag}
              expanded={propertiesExpanded}
              hideToggle
            />
          ) : null}

          <div className="mm-editor-workspace">
            {state.viewMode === "preview" ? (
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
            ) : (
              <div className="mm-pane mm-pane--editor">
                <MarkdownCodeMirror
                  ref={cmRef}
                  value={state.draftContent}
                  mode={state.viewMode}
                  disabled={state.isLoading || props.vaultMutationPending}
                  vaultNotePaths={props.vaultNotePaths}
                  onChange={(next) => controller.updateDraft(next)}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {state.activePath !== null && !isSpecialTab(state.activePath) ? (
        <EditorStatusBar
          saveStatus={state.saveStatus}
          content={state.draftContent}
          onRetry={() => void controller.retryFailedAction()}
          onDiscard={() => controller.discardLocalChanges()}
          propertiesCount={propertiesCount}
          tagsCount={tagsCount}
          propertiesExpanded={propertiesExpanded}
          onTogglePropertiesPanel={() => setPropertiesExpanded((prev) => !prev)}
        />
      ) : null}
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BacklinksPanel } from "./components/backlinks/index.ts";
import {
  applyThemeAndConfig,
  EditorView,
  GRAPH_TAB_ID,
  SETTINGS_TAB_ID,
  type EditorViewHandle,
  type SpecialTabId,
} from "./components/editor/index.ts";
import {
  applyChange,
  buildExportHtmlDocument,
  clampLayoutWidths,
  closeTabInPane,
  collectNotePaths,
  CommandPalette,
  createEmptyPaneState,
  DailyCalendar,
  DEFAULT_COLLAPSED_PANELS,
  DEFAULT_LAYOUT_WIDTHS,
  deleteFolderInPane,
  deleteNoteInPane,
  errorMessage,
  formatLocalDateIso,
  openNoteInPane,
  QuickSwitcher,
  renameFolderInPane,
  renameNoteInPane,
  resizeLeftDivider,
  resizeRightDivider,
  Sidebar,
  toDailyNotePath,
  type PaneId,
  type PaneState,
  type ShellCommand,
} from "./components/sidebar/index.ts";
import { ipcClient } from "./services/ipc.ts";
import type {
  CollapsedPanels,
  LayoutWidths,
  NoteDocument,
  ThemeDefinition,
  VaultConfig,
  VaultNode,
} from "./types/contracts.ts";
import "./app.css";

const FALLBACK_CONFIG: VaultConfig = {
  font_family: "Inter, system-ui, sans-serif",
  font_size: 16,
  theme_id: "one-dark-pro",
  layout_widths: DEFAULT_LAYOUT_WIDTHS,
  collapsed_panels: DEFAULT_COLLAPSED_PANELS,
  daily_notes_folder: "diario",
  templates_folder: "templates",
};

export function App() {
  const [vaultTree, setVaultTree] = useState<VaultNode | null>(null);
  const [vaultKey, setVaultKey] = useState(0);
  const [vaultConfig, setVaultConfig] = useState<VaultConfig>(FALLBACK_CONFIG);
  const [themes, setThemes] = useState<ThemeDefinition[]>([]);
  const [layoutWidths, setLayoutWidths] = useState<LayoutWidths>(DEFAULT_LAYOUT_WIDTHS);
  const [collapsedPanels, setCollapsedPanels] =
    useState<CollapsedPanels>(DEFAULT_COLLAPSED_PANELS);
  const [primaryPane, setPrimaryPane] = useState<PaneState>(() => createEmptyPaneState());
  const [secondaryPane, setSecondaryPane] = useState<PaneState>(() => createEmptyPaneState());
  const [splitOpen, setSplitOpen] = useState(false);
  const [activePane, setActivePane] = useState<PaneId>("primary");
  const [specialView, setSpecialView] = useState<SpecialTabId | null>(null);
  const [overlay, setOverlay] = useState<"quick-switcher" | "command-palette" | null>(null);
  const [activeDocument, setActiveDocument] = useState<NoteDocument | null>(null);
  const [shellError, setShellError] = useState<string | null>(null);
  const [sidebarBusy, setSidebarBusy] = useState(false);
  const [createNoteSignal, setCreateNoteSignal] = useState(0);

  const shellRef = useRef<HTMLDivElement>(null);
  const primaryEditorRef = useRef<EditorViewHandle>(null);
  const secondaryEditorRef = useRef<EditorViewHandle>(null);
  const widthsRef = useRef(layoutWidths);
  widthsRef.current = layoutWidths;
  const collapsedRef = useRef(collapsedPanels);
  collapsedRef.current = collapsedPanels;
  const configRef = useRef(vaultConfig);
  configRef.current = vaultConfig;

  const vaultNotePaths = useMemo(() => collectNotePaths(vaultTree), [vaultTree]);
  const activePaneState = splitOpen && activePane === "secondary" ? secondaryPane : primaryPane;
  const activeNotePath = activePaneState.selection?.path ?? null;

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    void ipcClient
      .subscribeVaultChanged((event) => {
        setVaultTree((prev) => (prev ? applyChange(prev, event) : prev));
        if (event.kind === "Deleted") {
          setPrimaryPane((prev) => deleteNoteInPane(prev, event.path));
          setSecondaryPane((prev) => deleteNoteInPane(prev, event.path));
        } else if (event.kind === "Renamed") {
          setPrimaryPane((prev) => renameNoteInPane(prev, event.old_path, event.new_path));
          setSecondaryPane((prev) => renameNoteInPane(prev, event.old_path, event.new_path));
        }
      })
      .then((stop) => {
        if (disposed) stop();
        else unsubscribe = stop;
      })
      .catch((reason) => {
        if (!disposed) setShellError(errorMessage(reason));
      });
    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!vaultTree || !activeNotePath) {
      setActiveDocument(null);
      return;
    }
    let cancelled = false;
    void ipcClient
      .leer_nota(activeNotePath)
      .then((doc) => {
        if (!cancelled) setActiveDocument(doc);
      })
      .catch(() => {
        if (!cancelled) setActiveDocument(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeNotePath, vaultTree]);

  const persistConfig = useCallback(async (nextConfig: VaultConfig) => {
    const normalized: VaultConfig = {
      ...nextConfig,
      layout_widths: clampLayoutWidths(nextConfig.layout_widths),
    };
    configRef.current = normalized;
    setVaultConfig(normalized);
    try {
      const saved = await ipcClient.guardar_config(normalized);
      configRef.current = saved;
      setVaultConfig(saved);
    } catch (reason) {
      setShellError(errorMessage(reason));
    }
  }, []);

  const handleVaultOpened = useCallback((openedTree: VaultNode) => {
    setVaultKey((k) => k + 1);
    setVaultTree(openedTree);
    setPrimaryPane(createEmptyPaneState());
    setSecondaryPane(createEmptyPaneState());
    setSplitOpen(false);
    setActivePane("primary");
    setSpecialView(null);
    setShellError(null);

    void Promise.all([ipcClient.leer_config(), ipcClient.listar_temas()])
      .then(([cfg, loadedThemes]) => {
        const clamped = clampLayoutWidths(cfg.layout_widths);
        const normalizedCfg: VaultConfig = { ...cfg, layout_widths: clamped };
        configRef.current = normalizedCfg;
        setVaultConfig(normalizedCfg);
        setThemes(loadedThemes);
        setLayoutWidths(clamped);
        setCollapsedPanels(DEFAULT_COLLAPSED_PANELS);
        applyThemeAndConfig(normalizedCfg, loadedThemes);
      })
      .catch((reason) => setShellError(errorMessage(reason)));
  }, []);

  const openNoteInActivePane = useCallback(
    (path: string, section?: string) => {
      setSpecialView(null);
      const targetPane: PaneId = splitOpen ? activePane : "primary";
      if (targetPane === "secondary") {
        setSecondaryPane((prev) => openNoteInPane(prev, path, section));
      } else {
        setPrimaryPane((prev) => openNoteInPane(prev, path, section));
      }
    },
    [activePane, splitOpen],
  );

  const handleToggleCollapse = useCallback(
    (side: "left" | "right", collapsed: boolean) => {
      const nextCollapsed: CollapsedPanels = { ...collapsedRef.current, [side]: collapsed };
      collapsedRef.current = nextCollapsed;
      setCollapsedPanels(nextCollapsed);
      if (vaultTree) {
        void persistConfig({
          ...configRef.current,
          layout_widths: clampLayoutWidths(configRef.current.layout_widths),
          collapsed_panels: nextCollapsed,
        });
      }
    },
    [persistConfig, vaultTree],
  );

  const startResize = useCallback(
    (divider: "left" | "right") => {
      const onPointerMove = (event: PointerEvent) => {
        if (collapsedRef.current.left || collapsedRef.current.right) return;
        const rect = shellRef.current?.getBoundingClientRect();
        if (!rect || rect.width <= 0) return;
        const pct = ((event.clientX - rect.left) / rect.width) * 100;
        setLayoutWidths((prev) => {
          const next =
            divider === "left" ? resizeLeftDivider(prev, pct) : resizeRightDivider(prev, 100 - pct);
          widthsRef.current = next;
          return next;
        });
      };
      const onPointerUp = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        if (vaultTree && !collapsedRef.current.left && !collapsedRef.current.right) {
          void persistConfig({
            ...configRef.current,
            layout_widths: clampLayoutWidths(widthsRef.current),
          });
        }
      };
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
    },
    [persistConfig, vaultTree],
  );

  const handleOpenOrCreateDailyNote = useCallback(
    async (dateIso: string) => {
      if (!vaultTree) return;
      const targetPath = toDailyNotePath(vaultConfig.daily_notes_folder, dateIso);
      if (vaultNotePaths.includes(targetPath)) {
        openNoteInActivePane(targetPath);
        return;
      }
      try {
        const created = await ipcClient.crear_nota(targetPath, `# ${dateIso}\n\n`);
        setVaultTree((prev) => (prev ? applyChange(prev, { kind: "Created", path: created.path }) : prev));
        openNoteInActivePane(created.path);
      } catch (reason) {
        setShellError(errorMessage(reason));
      }
    },
    [openNoteInActivePane, vaultConfig.daily_notes_folder, vaultNotePaths, vaultTree],
  );

  const handleExportHtml = useCallback(async () => {
    if (!activeNotePath) return;
    const markdown =
      activePaneState.draft ||
      activePaneState.document?.content ||
      (await ipcClient.leer_nota(activeNotePath)).content;
    const bodyHtml = await ipcClient.previsualizar_md(markdown);
    const title = activeNotePath.slice(activeNotePath.lastIndexOf("/") + 1).replace(/\.md$/i, "");
    const html = buildExportHtmlDocument(title, bodyHtml);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${title || "nota"}.html`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [activeNotePath, activePaneState.document?.content, activePaneState.draft]);

  const commands = useMemo<ShellCommand[]>(
    () => [
      {
        id: "new-note",
        label: "Crear nota",
        disabled: !vaultTree,
        run: () => {
          if (collapsedPanels.left) {
            handleToggleCollapse("left", false);
          }
          setCreateNoteSignal((n) => n + 1);
        },
      },
      {
        id: "daily-note",
        label: "Abrir nota diaria de hoy",
        disabled: !vaultTree,
        run: () => handleOpenOrCreateDailyNote(formatLocalDateIso()),
      },
      {
        id: "toggle-split",
        label: splitOpen ? "Cerrar vista paralela" : "Abrir vista paralela (2 notas)",
        disabled: !vaultTree,
        run: () => {
          setSplitOpen((prev) => {
            if (prev) setActivePane("primary");
            return !prev;
          });
        },
      },
      {
        id: "open-graph",
        label: "Abrir grafo de conocimiento",
        disabled: !vaultTree,
        run: () => setSpecialView(GRAPH_TAB_ID),
      },
      {
        id: "open-settings",
        label: "Abrir ajustes",
        disabled: !vaultTree,
        run: () => setSpecialView(SETTINGS_TAB_ID),
      },
      {
        id: "cycle-theme",
        label: "Cambiar tema de color",
        disabled: !vaultTree || themes.length === 0,
        run: async () => {
          const idx = themes.findIndex((t) => t.id === configRef.current.theme_id);
          const nextTheme = themes[(idx + 1) % themes.length];
          if (!nextTheme) return;
          const nextCfg = { ...configRef.current, theme_id: nextTheme.id };
          applyThemeAndConfig(nextCfg, themes);
          await persistConfig(nextCfg);
        },
      },
      {
        id: "export-html",
        label: "Exportar nota activa como HTML",
        disabled: !activeNotePath,
        run: handleExportHtml,
      },
      {
        id: "print-pdf",
        label: "Imprimir / Exportar PDF",
        disabled: !activeNotePath,
        run: () => window.print(),
      },
    ],
    [
      activeNotePath,
      collapsedPanels.left,
      handleExportHtml,
      handleOpenOrCreateDailyNote,
      handleToggleCollapse,
      persistConfig,
      splitOpen,
      themes,
      vaultTree,
    ],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "o") {
        event.preventDefault();
        if (vaultTree) setOverlay((prev) => (prev === "quick-switcher" ? null : "quick-switcher"));
      } else if (key === "p") {
        event.preventDefault();
        setOverlay((prev) => (prev === "command-palette" ? null : "command-palette"));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [vaultTree]);

  async function flushBeforeVaultMutation(targetPath: string | null): Promise<boolean> {
    const handles = [primaryEditorRef.current, secondaryEditorRef.current].filter(Boolean);
    for (const handle of handles) {
      if (handle && !(await handle.prepareVaultMutation(targetPath))) return false;
    }
    return true;
  }

  const gridColumns = [
    collapsedPanels.left ? null : `${layoutWidths.left}%`,
    collapsedPanels.left ? null : "4px",
    "minmax(0, 1fr)",
    collapsedPanels.right ? null : "4px",
    collapsedPanels.right ? null : `${layoutWidths.right}%`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={shellRef}
      className="mm-app"
      style={{ gridTemplateColumns: gridColumns }}
      inert={sidebarBusy || undefined}
    >
      {!collapsedPanels.left && (
        <Sidebar
          activePath={activeNotePath}
          vaultTree={vaultTree}
          templatesFolder={vaultConfig.templates_folder}
          onSelectNote={(path) => openNoteInActivePane(path)}
          onVaultOpened={handleVaultOpened}
          onTreeChange={setVaultTree}
          onNoteRenamed={(oldPath, newPath) => {
            setPrimaryPane((prev) => renameNoteInPane(prev, oldPath, newPath));
            setSecondaryPane((prev) => renameNoteInPane(prev, oldPath, newPath));
          }}
          onNoteDeleted={(path) => {
            setPrimaryPane((prev) => deleteNoteInPane(prev, path));
            setSecondaryPane((prev) => deleteNoteInPane(prev, path));
          }}
          onFolderRenamed={(oldPath, newPath) => {
            setPrimaryPane((prev) => renameFolderInPane(prev, oldPath, newPath));
            setSecondaryPane((prev) => renameFolderInPane(prev, oldPath, newPath));
          }}
          onFolderDeleted={(path) => {
            setPrimaryPane((prev) => deleteFolderInPane(prev, path));
            setSecondaryPane((prev) => deleteFolderInPane(prev, path));
          }}
          onOpenSettings={() => setSpecialView(SETTINGS_TAB_ID)}
          onOpenGraph={() => setSpecialView(GRAPH_TAB_ID)}
          onCollapse={() => handleToggleCollapse("left", true)}
          createNoteSignal={createNoteSignal}
          beforeVaultMutation={flushBeforeVaultMutation}
          onBusyChange={setSidebarBusy}
        />
      )}

      {!collapsedPanels.left && (
        <div
          className="mm-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar panel izquierdo"
          onPointerDown={() => startResize("left")}
        />
      )}

      <main className="mm-main-stage">
        {shellError && (
          <div className="mm-shell-banner" role="alert">
            <span>{shellError}</span>
            <button type="button" onClick={() => setShellError(null)}>
              Cerrar
            </button>
          </div>
        )}

        {specialView ? (
          <EditorView
            notePath={specialView}
            openTabs={[specialView]}
            vaultNotePaths={vaultNotePaths}
            leftCollapsed={collapsedPanels.left}
            rightCollapsed={collapsedPanels.right}
            onExpandLeft={() => handleToggleCollapse("left", false)}
            onExpandRight={() => handleToggleCollapse("right", false)}
            onSelectTab={(path) => openNoteInActivePane(path)}
            onNavigate={(path, section) => openNoteInActivePane(path, section)}
            onCloseTab={() => setSpecialView(null)}
            onConfigChange={(nextCfg) => {
              const clamped = clampLayoutWidths(nextCfg.layout_widths);
              const normalized = { ...nextCfg, layout_widths: clamped };
              configRef.current = normalized;
              widthsRef.current = clamped;
              setVaultConfig(normalized);
              setLayoutWidths(clamped);
              applyThemeAndConfig(normalized, themes);
            }}
          />
        ) : (
          <div className={`mm-pane-grid${splitOpen ? " is-split" : ""}`}>
            <div
              className={`mm-pane-slot${splitOpen && activePane === "primary" ? " is-focused" : ""}`}
              onClick={() => setActivePane("primary")}
            >
              <EditorView
                ref={primaryEditorRef}
                notePath={primaryPane.selection?.path ?? null}
                targetSection={primaryPane.selection?.section ?? null}
                openTabs={primaryPane.tabs}
                vaultNotePaths={vaultNotePaths}
                leftCollapsed={collapsedPanels.left}
                rightCollapsed={!splitOpen && collapsedPanels.right}
                onExpandLeft={() => handleToggleCollapse("left", false)}
                onExpandRight={() => handleToggleCollapse("right", false)}
                onSelectTab={(path) => {
                  setActivePane("primary");
                  setPrimaryPane((prev) => openNoteInPane(prev, path));
                }}
                onNavigate={(path, section) => {
                  setActivePane("primary");
                  setPrimaryPane((prev) => openNoteInPane(prev, path, section));
                }}
                onCloseTab={(path) => setPrimaryPane((prev) => closeTabInPane(prev, path))}
                onActivePathChange={(newPath) =>
                  setPrimaryPane((prev) =>
                    prev.selection?.path
                      ? renameNoteInPane(prev, prev.selection.path, newPath)
                      : openNoteInPane(prev, newPath),
                  )
                }
                onNoteClosed={(closedPath) =>
                  setPrimaryPane((prev) => deleteNoteInPane(prev, closedPath))
                }
                onDraftChange={(draft) => setPrimaryPane((prev) => ({ ...prev, draft }))}
              />
            </div>

            {splitOpen && (
              <div
                className={`mm-pane-slot${activePane === "secondary" ? " is-focused" : ""}`}
                onClick={() => setActivePane("secondary")}
              >
                <EditorView
                  ref={secondaryEditorRef}
                  notePath={secondaryPane.selection?.path ?? null}
                  targetSection={secondaryPane.selection?.section ?? null}
                  openTabs={secondaryPane.tabs}
                  vaultNotePaths={vaultNotePaths}
                  rightCollapsed={collapsedPanels.right}
                  onExpandRight={() => handleToggleCollapse("right", false)}
                  onSelectTab={(path) => {
                    setActivePane("secondary");
                    setSecondaryPane((prev) => openNoteInPane(prev, path));
                  }}
                  onNavigate={(path, section) => {
                    setActivePane("secondary");
                    setSecondaryPane((prev) => openNoteInPane(prev, path, section));
                  }}
                  onCloseTab={(path) => setSecondaryPane((prev) => closeTabInPane(prev, path))}
                  onActivePathChange={(newPath) =>
                    setSecondaryPane((prev) =>
                      prev.selection?.path
                        ? renameNoteInPane(prev, prev.selection.path, newPath)
                        : openNoteInPane(prev, newPath),
                    )
                  }
                  onNoteClosed={(closedPath) =>
                    setSecondaryPane((prev) => deleteNoteInPane(prev, closedPath))
                  }
                  onDraftChange={(draft) => setSecondaryPane((prev) => ({ ...prev, draft }))}
                />
              </div>
            )}
          </div>
        )}
      </main>

      {!collapsedPanels.right && (
        <div
          className="mm-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar panel derecho"
          onPointerDown={() => startResize("right")}
        />
      )}

      {!collapsedPanels.right && (
        <aside className="mm-right-rail">
          <div className="mm-right-rail-backlinks">
            <BacklinksPanel
              activePath={activeNotePath}
              backlinks={activeDocument?.backlinks ?? []}
              brokenLinks={activeDocument?.broken_links ?? []}
              markdownContent={activePaneState.draft || activeDocument?.content || ""}
              vaultKey={vaultKey}
              vaultTree={vaultTree}
              onSelectNote={(path) => openNoteInActivePane(path)}
              onSelectHeading={(headingText, line) => {
                const targetRef =
                  splitOpen && activePane === "secondary" ? secondaryEditorRef : primaryEditorRef;
                targetRef.current?.scrollToHeading?.(headingText, line);
              }}
              onCollapse={() => handleToggleCollapse("right", true)}
            />
          </div>
          <DailyCalendar
            vaultTree={vaultTree}
            dailyNotesFolder={vaultConfig.daily_notes_folder}
            activePath={activeNotePath}
            onOpenOrCreateDailyNote={handleOpenOrCreateDailyNote}
          />
        </aside>
      )}

      <QuickSwitcher
        open={overlay === "quick-switcher"}
        notePaths={vaultNotePaths}
        onSelectNote={(path) => openNoteInActivePane(path)}
        onClose={() => setOverlay(null)}
      />

      <CommandPalette
        open={overlay === "command-palette"}
        commands={commands}
        onClose={() => setOverlay(null)}
      />
    </div>
  );
}

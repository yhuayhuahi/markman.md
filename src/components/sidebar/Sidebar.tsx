import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ipcClient, seleccionarCarpeta, type VaultIpcClient } from "../../services/ipc.ts";
import type { VaultNode } from "../../types/contracts.ts";
import { UiIcon } from "../icons/UiIcon.tsx";
import { FileList } from "./FileList.tsx";
import { FolderTree } from "./FolderTree.tsx";
import {
  applyChange,
  collectNotePaths,
  errorMessage,
  findFolderNode,
  formatLocalDateIso,
  isInsideFolder,
  listDirectFiles,
  listTemplates,
  parentFolder,
  pruneExpandedFolders,
  remapFolderPath,
  renderTemplateContent,
  toFolderPath,
  toNotePath,
} from "./sidebarModel.ts";
import "./sidebar.css";

export interface SidebarProps {
  /** Ruta relativa de la nota abierta, para resaltarla. */
  activePath: string | null;
  vaultTree?: VaultNode | null;
  templatesFolder?: string;
  onSelectNote: (path: string) => void;
  onVaultOpened?: (tree: VaultNode) => void;
  onTreeChange?: (tree: VaultNode) => void;
  onNoteRenamed?: (oldPath: string, newPath: string) => void;
  onNoteDeleted?: (path: string) => void;
  onFolderRenamed?: (oldPath: string, newPath: string) => void;
  onFolderDeleted?: (path: string) => void;
  onOpenSettings?: () => void;
  onOpenGraph?: () => void;
  onCollapse?: () => void;
  createNoteSignal?: number;
  beforeVaultMutation?: (path: string | null) => Promise<boolean>;
  onBusyChange?: (busy: boolean) => void;
  ipc?: VaultIpcClient;
  pickFolder?: () => Promise<string | null>;
}

type Dialog =
  | { kind: "create"; folder: string; value: string; templatePath: string }
  | { kind: "rename"; path: string; value: string }
  | { kind: "delete"; path: string }
  | { kind: "createFolder"; parent: string; value: string }
  | { kind: "renameFolder"; path: string; value: string }
  | { kind: "deleteFolder"; path: string; notes: number };

export function Sidebar({
  activePath,
  vaultTree,
  templatesFolder = "templates",
  onSelectNote,
  onVaultOpened,
  onTreeChange,
  onNoteRenamed,
  onNoteDeleted,
  onFolderRenamed,
  onFolderDeleted,
  onOpenSettings,
  onOpenGraph,
  onCollapse,
  createNoteSignal = 0,
  beforeVaultMutation,
  onBusyChange,
  ipc = ipcClient,
  pickFolder = seleccionarCarpeta,
}: SidebarProps) {
  const [internalTree, setInternalTree] = useState<VaultNode | null>(null);
  const isControlled = vaultTree !== undefined;
  const tree = isControlled ? vaultTree : internalTree;

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [folder, setFolder] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const treeRef = useRef<VaultNode | null>(tree);
  treeRef.current = tree;
  const onTreeChangeRef = useRef(onTreeChange);
  onTreeChangeRef.current = onTreeChange;
  const lastCreateSignalRef = useRef(0);

  const commitTree = useCallback((updater: (current: VaultNode | null) => VaultNode | null) => {
    const base = treeRef.current;
    const next = updater(base);
    if (next && next !== base) {
      treeRef.current = next;
      setInternalTree(next);
      onTreeChangeRef.current?.(next);
    }
    return next;
  }, []);

  useEffect(() => {
    if (vaultTree !== undefined) {
      setInternalTree(vaultTree);
      if (vaultTree) {
        setExpanded((prev) => pruneExpandedFolders(vaultTree, prev));
      }
    }
  }, [vaultTree]);

  useEffect(() => {
    if (createNoteSignal > lastCreateSignalRef.current && tree) {
      lastCreateSignalRef.current = createNoteSignal;
      setDialog({ kind: "create", folder, value: "", templatePath: "" });
    }
  }, [createNoteSignal, folder, tree]);

  useEffect(() => {
    if (isControlled) return;
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    void ipc
      .subscribeVaultChanged((event) => {
        commitTree((current) => {
          if (!current) return current;
          const next = applyChange(current, event);
          setExpanded((prev) => pruneExpandedFolders(next, prev));
          return next;
        });
      })
      .then((stop) => {
        if (disposed) stop();
        else unsubscribe = stop;
      })
      .catch((reason) => {
        if (!disposed) setError(errorMessage(reason));
      });
    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [commitTree, ipc, isControlled]);

  const directFiles = useMemo(() => listDirectFiles(tree, folder), [tree, folder]);
  const availableTemplates = useMemo(
    () => listTemplates(tree, templatesFolder),
    [tree, templatesFolder],
  );

  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setError(null);
    try {
      await action();
      setDialog(null);
    } catch (reason) {
      // The dialog stays open so the user can correct the name.
      setError(errorMessage(reason));
    } finally {
      running.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  async function prepareMutation(path: string | null) {
    if (beforeVaultMutation && !(await beforeVaultMutation(path))) {
      throw {
        code: "Conflict",
        message: "Resuelve los cambios pendientes de la nota abierta e inténtalo de nuevo.",
      };
    }
  }

  function openVault() {
    void run(async () => {
      const root = await pickFolder();
      if (root === null) return;
      await prepareMutation(null);
      const opened = await ipc.abrir_boveda(root);
      setInternalTree(opened);
      setExpanded(new Set());
      setFolder("");
      onVaultOpened?.(opened);
    });
  }

  function toggleFolder(path: string) {
    const next = new Set(expanded);
    if (!next.delete(path)) next.add(path);
    setExpanded(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dialog) return;
    void run(async () => {
      if (
        dialog.kind === "createFolder" ||
        dialog.kind === "renameFolder" ||
        dialog.kind === "deleteFolder"
      ) {
        await submitFolder(dialog);
        return;
      }
      if (dialog.kind === "delete") {
        await prepareMutation(dialog.path);
        await ipc.eliminar_nota(dialog.path);
        commitTree(
          (current) => current && applyChange(current, { kind: "Deleted", path: dialog.path }),
        );
        onNoteDeleted?.(dialog.path);
        return;
      }
      const base = dialog.kind === "create" ? dialog.folder : parentFolder(dialog.path);
      const target = toNotePath(base, dialog.value);
      if (dialog.kind === "create") {
        let initialContent = "";
        if (dialog.templatePath) {
          const tplDoc = await ipc.leer_nota(dialog.templatePath);
          initialContent = renderTemplateContent(tplDoc.content, target, formatLocalDateIso());
        }
        const note = await ipc.crear_nota(target, initialContent);
        commitTree(
          (current) => current && applyChange(current, { kind: "Created", path: note.path }),
        );
        onSelectNote(note.path);
      } else {
        await prepareMutation(dialog.path);
        const note = await ipc.renombrar_nota(dialog.path, target);
        commitTree(
          (current) =>
            current &&
            applyChange(current, { kind: "Renamed", old_path: dialog.path, new_path: note.path }),
        );
        onNoteRenamed?.(dialog.path, note.path);
      }
      if (base) setExpanded((current) => new Set(current).add(base));
    });
  }

  async function submitFolder(
    action: Extract<Dialog, { kind: "createFolder" | "renameFolder" | "deleteFolder" }>,
  ) {
    if (action.kind === "createFolder") {
      const target = toFolderPath(action.parent, action.value);
      const next = await ipc.crear_carpeta(target);
      commitTree(() => next);
      setExpanded((current) => new Set(current).add(action.parent));
      setFolder(target);
      return;
    }
    // Folder mutations move or remove many notes: save/flush every open editor first.
    await prepareMutation(null);
    if (action.kind === "renameFolder") {
      const target = toFolderPath(parentFolder(action.path), action.value);
      const next = await ipc.renombrar_carpeta(action.path, target);
      commitTree(() => next);
      setFolder((current) => remapFolderPath(current, action.path, target));
      setExpanded(
        (current) =>
          new Set([...current].map((path) => remapFolderPath(path, action.path, target))),
      );
      onFolderRenamed?.(action.path, target);
      return;
    }
    const next = await ipc.eliminar_carpeta(action.path);
    commitTree(() => next);
    setFolder((current) =>
      isInsideFolder(current, action.path) ? parentFolder(action.path) : current,
    );
    setExpanded((current) => pruneExpandedFolders(next, current));
    onFolderDeleted?.(action.path);
  }

  function closeDialog() {
    setDialog(null);
    setError(null);
  }

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDialog();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog]);

  return (
    <aside className="mm-sidebar" inert={busy}>
      <header className="mm-sidebar-header">
        <button type="button" className="mm-vault-btn" onClick={openVault} title="Abrir o cambiar bóveda">
          <UiIcon name="vault" size={14} />
          <span>{tree ? tree.name : "Abrir bóveda"}</span>
        </button>
        <div className="mm-sidebar-header-actions">
          {tree && (
            <button
              type="button"
              onClick={() => setDialog({ kind: "create", folder, value: "", templatePath: "" })}
              title="Nueva nota"
              aria-label="Nueva nota"
            >
              <UiIcon name="plus" size={15} />
            </button>
          )}
          {tree && (
            <button
              type="button"
              onClick={() => setDialog({ kind: "createFolder", parent: folder, value: "" })}
              title="Nueva carpeta"
              aria-label="Nueva carpeta"
            >
              <UiIcon name="folder-plus" size={15} />
            </button>
          )}
          {onOpenGraph && (
            <button type="button" onClick={onOpenGraph} title="Abrir grafo" aria-label="Abrir grafo">
              <UiIcon name="graph" size={15} />
            </button>
          )}
          {onOpenSettings && (
            <button type="button" onClick={onOpenSettings} title="Ajustes" aria-label="Abrir ajustes">
              <UiIcon name="settings" size={15} />
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              title="Contraer barra lateral"
              aria-label="Contraer barra lateral"
            >
              <UiIcon name="panel-left-close" size={15} />
            </button>
          )}
        </div>
      </header>

      {dialog && (
        <div
          className="mm-modal-backdrop mm-modal-backdrop--center"
          role="dialog"
          aria-modal="true"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <form className="mm-sidebar-dialog" onSubmit={submit}>
          {dialog.kind === "delete" ? (
            <p>¿Eliminar «{dialog.path}»? No se puede deshacer.</p>
          ) : dialog.kind === "deleteFolder" ? (
            <p>
              ¿Eliminar la carpeta «{dialog.path}»
              {dialog.notes > 0
                ? ` y sus ${dialog.notes} ${dialog.notes === 1 ? "nota" : "notas"}`
                : ""}
              ? No se puede deshacer.
            </p>
          ) : dialog.kind === "createFolder" || dialog.kind === "renameFolder" ? (
            <label>
              {dialog.kind === "createFolder"
                ? `Nueva carpeta en ${dialog.parent || "la raíz"}`
                : `Nuevo nombre de la carpeta ${dialog.path}`}
              <input
                autoFocus
                value={dialog.value}
                onChange={(event) => setDialog({ ...dialog, value: event.target.value })}
                onKeyDown={(event) => event.key === "Escape" && closeDialog()}
              />
            </label>
          ) : (
            <>
              <label>
                {dialog.kind === "create"
                  ? `Nueva nota en ${dialog.folder || "la raíz"}`
                  : `Nuevo nombre de ${dialog.path}`}
                <input
                  autoFocus
                  value={dialog.value}
                  onChange={(event) => setDialog({ ...dialog, value: event.target.value })}
                  onKeyDown={(event) => event.key === "Escape" && closeDialog()}
                />
              </label>
              {dialog.kind === "create" && availableTemplates.length > 0 && (
                <label>
                  Plantilla
                  <select
                    value={dialog.templatePath}
                    onChange={(event) =>
                      setDialog({ ...dialog, templatePath: event.target.value })
                    }
                  >
                    <option value="">Nota en blanco</option>
                    {availableTemplates.map((tpl) => (
                      <option key={tpl.path} value={tpl.path}>
                        {tpl.name.replace(/\.md$/i, "")}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          <div className="mm-sidebar-dialog-actions">
            <button type="submit">
              {dialog.kind === "delete" || dialog.kind === "deleteFolder" ? "Eliminar" : "Aceptar"}
            </button>
            <button type="button" onClick={closeDialog}>
              Cancelar
            </button>
          </div>
        </form>
        </div>
      )}

      {error && (
        <p className="mm-sidebar-error" role="alert">
          {error}
        </p>
      )}

      {tree ? (
        <div className="mm-split-explorer">
          <FolderTree
            tree={tree}
            selectedFolder={folder}
            expandedFolders={expanded}
            onSelectFolder={setFolder}
            onToggleFolder={toggleFolder}
            busy={busy}
            onRenameFolder={(node) =>
              setDialog({ kind: "renameFolder", path: node.path, value: node.name })
            }
            onDeleteFolder={(node) =>
              setDialog({
                kind: "deleteFolder",
                path: node.path,
                notes: collectNotePaths(findFolderNode(tree, node.path)).length,
              })
            }
          />
          <FileList
            folderPath={folder}
            files={directFiles}
            activePath={activePath}
            busy={busy}
            onSelectNote={onSelectNote}
            onRename={(node) =>
              setDialog({
                kind: "rename",
                path: node.path,
                value: node.name.replace(/\.md$/i, ""),
              })
            }
            onDelete={(node) => setDialog({ kind: "delete", path: node.path })}
          />
        </div>
      ) : (
        <p className="mm-sidebar-empty">Abre una carpeta para ver tus notas.</p>
      )}
    </aside>
  );
}

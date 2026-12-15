import { useEffect, useRef, useState, type FormEvent } from "react";
import { ipcClient, seleccionarCarpeta, type VaultIpcClient } from "../../services/ipc.ts";
import type { VaultNode } from "../../types/contracts.ts";
import { FileTree } from "./FileTree.tsx";
import { SearchPanel } from "./SearchPanel.tsx";
import { applyChange, errorMessage, parentFolder, toNotePath } from "./sidebarModel.ts";
import "./sidebar.css";

export interface SidebarProps {
  /** Ruta relativa de la nota abierta, para resaltarla. */
  activePath: string | null;
  onSelectNote: (path: string) => void;
  onVaultOpened?: (tree: VaultNode) => void;
  onNoteRenamed?: (oldPath: string, newPath: string) => void;
  onNoteDeleted?: (path: string) => void;
  beforeVaultMutation?: (path: string | null) => Promise<boolean>;
  onBusyChange?: (busy: boolean) => void;
  ipc?: VaultIpcClient;
  pickFolder?: () => Promise<string | null>;
}

type Dialog =
  | { kind: "create"; folder: string; value: string }
  | { kind: "rename"; path: string; value: string }
  | { kind: "delete"; path: string };

export function Sidebar({
  activePath,
  onSelectNote,
  onVaultOpened,
  onNoteRenamed,
  onNoteDeleted,
  beforeVaultMutation,
  onBusyChange,
  ipc = ipcClient,
  pickFolder = seleccionarCarpeta,
}: SidebarProps) {
  const [tree, setTree] = useState<VaultNode | null>(null);
  const [vaultKey, setVaultKey] = useState(0);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [folder, setFolder] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    void ipc
      .subscribeVaultChanged((event) => {
        setTree((current) => current && applyChange(current, event));
      })
      .then((stop) => {
        if (disposed) stop();
        else unsubscribe = stop;
      })
      .catch((reason) => { if (!disposed) setError(errorMessage(reason)); });
    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [ipc]);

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
      throw { code: "Conflict", message: "Resuelve los cambios pendientes de la nota abierta e inténtalo de nuevo." };
    }
  }

  function openVault() {
    void run(async () => {
      const root = await pickFolder();
      if (root === null) return;
      await prepareMutation(null);
      const opened = await ipc.abrir_boveda(root);
      setTree(opened);
      setVaultKey((key) => key + 1);
      setExpanded(new Set());
      setFolder("");
      onVaultOpened?.(opened);
    });
  }

  function toggleFolder(path: string) {
    const next = new Set(expanded);
    if (!next.delete(path)) next.add(path);
    setExpanded(next);
    setFolder(next.has(path) ? path : parentFolder(path));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dialog) return;
    void run(async () => {
      if (dialog.kind === "delete") {
        await prepareMutation(dialog.path);
        await ipc.eliminar_nota(dialog.path);
        setTree((current) => current && applyChange(current, { kind: "Deleted", path: dialog.path }));
        onNoteDeleted?.(dialog.path);
        return;
      }
      const base = dialog.kind === "create" ? dialog.folder : parentFolder(dialog.path);
      const target = toNotePath(base, dialog.value);
      if (dialog.kind === "create") {
        const note = await ipc.crear_nota(target, "");
        setTree((current) => current && applyChange(current, { kind: "Created", path: note.path }));
        onSelectNote(note.path);
      } else {
        await prepareMutation(dialog.path);
        const note = await ipc.renombrar_nota(dialog.path, target);
        setTree(
          (current) =>
            current &&
            applyChange(current, { kind: "Renamed", old_path: dialog.path, new_path: note.path }),
        );
        onNoteRenamed?.(dialog.path, note.path);
      }
      if (base) setExpanded((current) => new Set(current).add(base));
    });
  }

  function closeDialog() {
    setDialog(null);
    setError(null);
  }

  return (
    <aside className="mm-sidebar" inert={busy}>
      <header>
        <button type="button" onClick={openVault}>
          {tree ? tree.name : "Abrir bóveda"}
        </button>
        {tree && (
          <button type="button" onClick={() => setDialog({ kind: "create", folder, value: "" })}>
            + Nota
          </button>
        )}
      </header>

      {tree && <SearchPanel key={vaultKey} ipc={ipc} tree={tree} onSelectNote={onSelectNote} />}

      {dialog && (
        <form className="mm-sidebar-dialog" onSubmit={submit}>
          {dialog.kind === "delete" ? (
            <p>¿Eliminar «{dialog.path}»? No se puede deshacer.</p>
          ) : (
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
          )}
          <button type="submit">{dialog.kind === "delete" ? "Eliminar" : "Aceptar"}</button>
          <button type="button" onClick={closeDialog}>
            Cancelar
          </button>
        </form>
      )}

      {error && <p className="mm-sidebar-error" role="alert">{error}</p>}

      {tree ? (
        <FileTree
          nodes={tree.children}
          expanded={expanded}
          activePath={activePath}
          selectedFolder={folder}
          onToggleFolder={toggleFolder}
          onSelectNote={onSelectNote}
          onRename={(path) =>
            setDialog({
              kind: "rename",
              path,
              value: path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, ""),
            })
          }
          onDelete={(path) => setDialog({ kind: "delete", path })}
        />
      ) : (
        <p className="mm-sidebar-empty">Abre una carpeta para ver tus notas.</p>
      )}
    </aside>
  );
}

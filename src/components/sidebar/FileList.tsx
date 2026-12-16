import type { VaultNode } from "../../types/contracts.ts";
import { UiIcon } from "../icons/UiIcon.tsx";

export interface FileListProps {
  folderPath: string;
  files: readonly VaultNode[];
  activePath: string | null;
  busy?: boolean;
  onSelectNote: (path: string) => void;
  onRename: (node: VaultNode) => void;
  onDelete: (node: VaultNode) => void;
}

/** Lower partition of the split explorer showing direct `.md` files of the selected folder. */
export function FileList({
  folderPath,
  files,
  activePath,
  busy = false,
  onSelectNote,
  onRename,
  onDelete,
}: FileListProps) {
  const folderLabel = folderPath === "" ? "Raíz" : folderPath;

  return (
    <div className="mm-split-files">
      <div className="mm-split-pane-header" title={folderLabel}>
        Notas en {folderLabel}
      </div>
      {files.length === 0 ? (
        <p className="mm-sidebar-empty">Sin notas directas en esta carpeta.</p>
      ) : (
        <ul className="mm-file-list" role="listbox" aria-label={`Notas en ${folderLabel}`}>
          {files.map((file) => {
            const isActive = activePath === file.path;
            return (
              <li key={file.path} className={`mm-tree-row mm-file-row${isActive ? " is-active" : ""}`}>
                <button
                  type="button"
                  className="mm-tree-label"
                  onClick={() => onSelectNote(file.path)}
                  title={file.path}
                >
                  <UiIcon name="file" size={14} className="mm-tree-icon" />
                  <span>{file.name}</span>
                </button>
                <span className="mm-tree-actions">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRename(file)}
                    title={`Renombrar ${file.name}`}
                    aria-label={`Renombrar ${file.name}`}
                  >
                    <UiIcon name="rename" size={13} />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onDelete(file)}
                    title={`Eliminar ${file.name}`}
                    aria-label={`Eliminar ${file.name}`}
                  >
                    <UiIcon name="trash" size={13} />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

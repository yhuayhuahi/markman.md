import type { VaultNode } from "../../types/contracts.ts";

export interface FileTreeProps {
  nodes: readonly VaultNode[];
  expanded: ReadonlySet<string>;
  activePath: string | null;
  selectedFolder: string;
  onToggleFolder: (path: string) => void;
  onSelectNote: (path: string) => void;
  onRename: (path: string) => void;
  onDelete: (path: string) => void;
}

export function FileTree(props: FileTreeProps) {
  const { nodes, expanded, activePath, selectedFolder } = props;
  return (
    <ul className="mm-tree">
      {nodes.map((node) => {
        const open = node.is_dir && expanded.has(node.path);
        const current = node.path === (node.is_dir ? selectedFolder : activePath);
        return (
          <li key={node.path}>
            <div className={current ? "mm-tree-row is-current" : "mm-tree-row"}>
              <button
                type="button"
                className="mm-tree-name"
                aria-expanded={node.is_dir ? open : undefined}
                onClick={() =>
                  node.is_dir ? props.onToggleFolder(node.path) : props.onSelectNote(node.path)
                }
              >
                {node.is_dir ? `${open ? "▾" : "▸"} ${node.name}` : node.name.replace(/\.md$/i, "")}
              </button>
              {!node.is_dir && (
                <span className="mm-tree-actions">
                  <button type="button" title="Renombrar" onClick={() => props.onRename(node.path)}>
                    ✎
                  </button>
                  <button type="button" title="Eliminar" onClick={() => props.onDelete(node.path)}>
                    🗑
                  </button>
                </span>
              )}
            </div>
            {open && <FileTree {...props} nodes={node.children} />}
          </li>
        );
      })}
    </ul>
  );
}

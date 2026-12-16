import type { VaultNode } from "../../types/contracts.ts";
import { UiIcon } from "../icons/UiIcon.tsx";

export interface FolderTreeProps {
  tree: VaultNode;
  selectedFolder: string;
  expandedFolders: ReadonlySet<string>;
  onSelectFolder: (path: string) => void;
  onToggleFolder: (path: string) => void;
}

interface FolderBranchProps {
  node: VaultNode;
  depth: number;
  selectedFolder: string;
  expandedFolders: ReadonlySet<string>;
  onSelectFolder: (path: string) => void;
  onToggleFolder: (path: string) => void;
}

function FolderBranch({
  node,
  depth,
  selectedFolder,
  expandedFolders,
  onSelectFolder,
  onToggleFolder,
}: FolderBranchProps) {
  const childFolders = node.children.filter((c) => c.is_dir);
  const isRoot = node.path === "";
  const isExpanded = isRoot || expandedFolders.has(node.path);
  const isSelected = selectedFolder === node.path;

  return (
    <li className="mm-folder-item" role="treeitem" aria-expanded={isExpanded} aria-selected={isSelected}>
      <div
        className={`mm-tree-row${isSelected ? " is-active" : ""}`}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
      >
        {!isRoot ? (
          <button
            type="button"
            className="mm-tree-caret"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFolder(node.path);
            }}
            aria-label={isExpanded ? `Contraer ${node.name}` : `Expandir ${node.name}`}
          >
            {childFolders.length > 0 ? (
              <UiIcon name={isExpanded ? "chevron-down" : "chevron-right"} size={13} />
            ) : (
              "·"
            )}
          </button>
        ) : (
          <span className="mm-tree-caret" aria-hidden="true">
            <UiIcon name="vault" size={13} />
          </span>
        )}
        <button
          type="button"
          className="mm-tree-label"
          onClick={() => onSelectFolder(node.path)}
          title={isRoot ? "Raíz de la bóveda" : node.path}
        >
          <UiIcon name={isExpanded ? "folder-open" : "folder"} size={14} className="mm-tree-icon" />
          <span>{isRoot ? `${node.name} (raíz)` : node.name}</span>
        </button>
      </div>
      {isExpanded && childFolders.length > 0 && (
        <ul className="mm-tree-list" role="group">
          {childFolders.map((child) => (
            <FolderBranch
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedFolder={selectedFolder}
              expandedFolders={expandedFolders}
              onSelectFolder={onSelectFolder}
              onToggleFolder={onToggleFolder}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Upper partition of the split explorer showing the folder hierarchy (including root). */
export function FolderTree({
  tree,
  selectedFolder,
  expandedFolders,
  onSelectFolder,
  onToggleFolder,
}: FolderTreeProps) {
  return (
    <div className="mm-split-folders">
      <div className="mm-split-pane-header">Carpetas</div>
      <ul className="mm-tree-list" role="tree" aria-label="Carpetas de la bóveda">
        <FolderBranch
          node={tree}
          depth={0}
          selectedFolder={selectedFolder}
          expandedFolders={expandedFolders}
          onSelectFolder={onSelectFolder}
          onToggleFolder={onToggleFolder}
        />
      </ul>
    </div>
  );
}

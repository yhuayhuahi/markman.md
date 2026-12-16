import { useEffect, useMemo, useState } from "react";
import { fuzzyMatchPaths } from "./commandModel.ts";

export interface QuickSwitcherProps {
  open: boolean;
  notePaths: readonly string[];
  onSelectNote: (path: string) => void;
  onClose: () => void;
}

/** Modal Ctrl+O for fuzzy jumping to any note in the vault. */
export function QuickSwitcher({ open, notePaths, onSelectNote, onClose }: QuickSwitcherProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const matches = useMemo(() => fuzzyMatchPaths(query, notePaths).slice(0, 40), [query, notePaths]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const choose = (path: string) => {
    onSelectNote(path);
    onClose();
  };

  return (
    <div
      className="mm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Switcher"
      onClick={onClose}
    >
      <div className="mm-palette" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          type="search"
          className="mm-palette-input"
          placeholder="Ir a nota... (Ctrl+O)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setSelectedIndex((i) => Math.min(Math.max(0, matches.length - 1), i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSelectedIndex((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter" && matches[selectedIndex]) {
              e.preventDefault();
              choose(matches[selectedIndex].path);
            }
          }}
        />
        <ul className="mm-palette-list" role="listbox">
          {matches.length === 0 ? (
            <li className="mm-palette-empty">Sin coincidencias</li>
          ) : (
            matches.map((item, idx) => (
              <li key={item.path}>
                <button
                  type="button"
                  className={`mm-palette-item${idx === selectedIndex ? " is-selected" : ""}`}
                  onClick={() => choose(item.path)}
                >
                  <span>{item.path.slice(item.path.lastIndexOf("/") + 1)}</span>
                  <span className="mm-palette-hint">{item.path}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}

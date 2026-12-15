import { useEffect, useMemo, useState } from "react";
import { filterCommands, type ShellCommand } from "./commandModel.ts";

export interface CommandPaletteProps {
  open: boolean;
  commands: readonly ShellCommand[];
  onClose: () => void;
}

/** Modal Ctrl+P for executing shell and vault commands. */
export function CommandPalette({ open, commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const visible = useMemo(() => filterCommands(query, commands), [query, commands]);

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

  const execute = (cmd: ShellCommand) => {
    if (cmd.disabled) return;
    onClose();
    void cmd.run();
  };

  return (
    <div
      className="mm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos"
      onClick={onClose}
    >
      <div className="mm-palette" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          type="search"
          className="mm-palette-input"
          placeholder="Ejecutar comando... (Ctrl+P)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setSelectedIndex((i) => Math.min(Math.max(0, visible.length - 1), i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSelectedIndex((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter" && visible[selectedIndex]) {
              e.preventDefault();
              execute(visible[selectedIndex]);
            }
          }}
        />
        <ul className="mm-palette-list" role="listbox">
          {visible.length === 0 ? (
            <li className="mm-palette-empty">Sin comandos coincidentes</li>
          ) : (
            visible.map((cmd, idx) => (
              <li key={cmd.id}>
                <button
                  type="button"
                  disabled={cmd.disabled}
                  className={`mm-palette-item${idx === selectedIndex ? " is-selected" : ""}`}
                  onClick={() => execute(cmd)}
                >
                  <span>{cmd.label}</span>
                  {cmd.shortcut && <kbd className="mm-palette-shortcut">{cmd.shortcut}</kbd>}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}

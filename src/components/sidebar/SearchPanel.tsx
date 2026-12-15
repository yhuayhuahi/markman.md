import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { VaultIpcClient } from "../../services/ipc.ts";
import type { SearchHit } from "../../types/contracts.ts";
import { createLatest, errorMessage } from "./sidebarModel.ts";

const DEBOUNCE_MS = 200;

export interface SearchPanelProps {
  ipc: VaultIpcClient;
  vaultKey?: string | number | null;
  onSelectNote: (path: string) => void;
}

export function SearchPanel({ ipc, vaultKey, onSelectNote }: SearchPanelProps) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const nextTicket = useRef(createLatest());

  useEffect(() => {
    setQuery("");
    setHits(null);
    setError(null);
    setActive(0);
  }, [vaultKey]);

  useEffect(() => {
    // Issued at once so that clearing the field also discards pending answers.
    const isLatest = nextTicket.current();
    setError(null);
    if (query.trim().length === 0) {
      setHits(null);
      return;
    }
    const timer = setTimeout(() => {
      ipc.buscar_notas(query).then(
        (result) => {
          if (!isLatest()) return;
          setHits(result);
          setActive(0);
        },
        (reason: unknown) => {
          if (isLatest()) setError(errorMessage(reason));
        },
      );
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, ipc]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") setQuery("");
    if (!hits || hits.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + step + hits.length) % hits.length);
    }
    if (event.key === "Enter") onSelectNote(hits[active].path);
  }

  return (
    <div className="mm-search">
      <input
        type="search"
        aria-label="Buscar notas"
        placeholder="Buscar notas…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {error && <p className="mm-sidebar-error" role="alert">{error}</p>}
      {hits?.length === 0 && <p className="mm-sidebar-empty">Sin resultados</p>}
      {hits && hits.length > 0 && (
        <ul className="mm-search-results">
          {hits.map((hit, index) => (
            <li key={hit.path}>
              <button
                type="button"
                className={index === active ? "is-current" : undefined}
                onClick={() => onSelectNote(hit.path)}
              >
                <strong>{hit.title}</strong>
                <small>{hit.path}</small>
                <span>{hit.snippet}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

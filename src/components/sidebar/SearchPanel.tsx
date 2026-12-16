import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { VaultIpcClient } from "../../services/ipc.ts";
import type { SearchHit, VaultNode } from "../../types/contracts.ts";
import { createLatest, errorMessage } from "./sidebarModel.ts";

const DEBOUNCE_MS = 200;

export interface SearchPanelProps {
  ipc: VaultIpcClient;
  tree?: VaultNode | null;
  vaultKey?: string | number | null;
  onSelectNote: (path: string) => void;
}

interface SearchResult {
  ipc: VaultIpcClient;
  query: string;
  tree?: VaultNode | null;
  vaultKey?: string | number | null;
  hits?: SearchHit[];
  error?: string;
}

export function SearchPanel({ ipc, tree, vaultKey, onSelectNote }: SearchPanelProps) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [active, setActive] = useState(0);
  const nextTicket = useRef(createLatest());

  useEffect(() => {
    setQuery("");
    setResult(null);
  }, [vaultKey]);

  useEffect(() => {
    if (query.trim().length === 0) return;
    const isLatest = nextTicket.current();
    const scope = { ipc, query, tree, vaultKey };
    const timer = setTimeout(() => {
      ipc.buscar_notas(query).then(
        (hits) => {
          if (!isLatest()) return;
          setResult({ ...scope, hits });
          setActive(0);
        },
        (reason: unknown) => {
          if (isLatest()) setResult({ ...scope, error: errorMessage(reason) });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      nextTicket.current();
    };
  }, [query, ipc, tree, vaultKey]);

  // An old result must stop being selectable as soon as the query or tree changes.
  const current = result && result.tree === tree && result.vaultKey === vaultKey && result.query === query && result.ipc === ipc
    ? result
    : null;
  const hits = current?.hits;
  const error = current?.error;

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

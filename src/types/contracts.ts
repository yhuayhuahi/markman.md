/**
 * Exact 1:1 TypeScript mirror of `crates/vault_core/src/domain.rs`.
 */

export interface NoteDocument {
  path: string;
  title: string;
  content: string;
  revision: string;
  html: string;
  backlinks: string[];
  broken_links: string[];
}

export interface VaultNode {
  name: string;
  path: string;
  is_dir: boolean;
  children: VaultNode[];
}

export interface SearchHit {
  path: string;
  title: string;
  snippet: string;
  score: number;
}

export type ExternalChangeEvent =
  | { kind: "Created"; path: string }
  | { kind: "Modified"; path: string }
  | { kind: "Deleted"; path: string }
  | { kind: "Renamed"; old_path: string; new_path: string };

export type VaultErrorCode =
  | "NotFound"
  | "AlreadyExists"
  | "PathTraversal"
  | "InvalidName"
  | "VaultNotOpen"
  | "IoError"
  | "Conflict";

export interface VaultError {
  code: VaultErrorCode;
  message: string;
}

export function isVaultError(value: unknown): value is VaultError {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.code === "string" &&
    typeof candidate.message === "string"
  );
}

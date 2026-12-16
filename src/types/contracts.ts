/**
 * Exact 1:1 TypeScript mirror of `crates/vault_core/src/domain.rs`.
 */

export type PropertyValue = boolean | number | string | string[];

export interface NoteDocument {
  path: string;
  title: string;
  content: string;
  revision: string;
  html: string;
  properties: Record<string, PropertyValue>;
  tags: string[];
  backlinks: string[];
  broken_links: string[];
}

export interface LayoutWidths {
  left: number;
  center: number;
  right: number;
}

export interface CollapsedPanels {
  left: boolean;
  right: boolean;
}

export interface VaultConfig {
  font_family: string;
  font_size: number;
  theme_id: string;
  layout_widths: LayoutWidths;
  collapsed_panels: CollapsedPanels;
  daily_notes_folder: string;
  templates_folder: string;
}

export type ThemeMode = "dark" | "light";

export interface ThemeDefinition {
  id: string;
  name: string;
  mode: ThemeMode;
  tokens: Record<string, string>;
}

export type GraphNodeKind = "note" | "tag";

export interface GraphNode {
  id: string;
  label: string;
  kind: GraphNodeKind;
  degree: number;
}

export type GraphEdgeKind = "wikilink" | "tag";

export interface GraphEdge {
  source: string;
  target: string;
  kind: GraphEdgeKind;
}

export interface VaultGraphSnapshot {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphQuery {
  include_tags?: boolean;
  center_path?: string;
  depth?: number;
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

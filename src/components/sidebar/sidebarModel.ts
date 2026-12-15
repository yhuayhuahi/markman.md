import { isVaultError } from "../../types/contracts.ts";
import type { ExternalChangeEvent, VaultErrorCode, VaultNode } from "../../types/contracts.ts";

/** Note path from what the user typed, completing `.md`. */
export function toNotePath(folder: string, input: string): string {
  const name = input.trim().replaceAll("\\", "/");
  if (name.length === 0) return "";
  const withExtension = /\.md$/i.test(name) ? name : `${name}.md`;
  return folder ? `${folder}/${withExtension}` : withExtension;
}

export function parentFolder(path: string): string {
  return path.slice(0, Math.max(0, path.lastIndexOf("/")));
}

const MESSAGES: Record<VaultErrorCode, string> = {
  NotFound: "No se encontró",
  AlreadyExists: "Ya existe una nota con ese nombre",
  PathTraversal: "La ruta sale de la bóveda",
  InvalidName: "Nombre no válido",
  VaultNotOpen: "No hay ninguna bóveda abierta",
  IoError: "Error al acceder al disco",
  Conflict: "La nota cambió en disco",
};

export function errorMessage(error: unknown): string {
  if (!isVaultError(error)) return "Ocurrió un error inesperado";
  const summary = MESSAGES[error.code] ?? "Error";
  return `${summary}: ${error.message}`;
}

/** Returns a ticket factory; a ticket goes stale when a newer one is issued. */
export function createLatest(): () => () => boolean {
  let current = 0;
  return () => {
    const ticket = ++current;
    return () => ticket === current;
  };
}

function flatten(node: VaultNode, into: Map<string, boolean>): Map<string, boolean> {
  for (const child of node.children) {
    into.set(child.path, child.is_dir);
    flatten(child, into);
  }
  return into;
}

/** Folders first, then notes, each ignoring case (same order as the core). */
function compare(a: VaultNode, b: VaultNode): number {
  if (a.is_dir !== b.is_dir) return a.is_dir ? -1 : 1;
  return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
}

function build(rootName: string, entries: Map<string, boolean>): VaultNode {
  const root: VaultNode = { name: rootName, path: "", is_dir: true, children: [] };
  const folders = new Map<string, VaultNode>([["", root]]);
  const nodeFor = (path: string, isDir: boolean): VaultNode => {
    const found = folders.get(path);
    if (found) return found;
    const name = path.slice(path.lastIndexOf("/") + 1);
    const node: VaultNode = { name, path, is_dir: isDir, children: [] };
    nodeFor(parentFolder(path), true).children.push(node);
    if (isDir) folders.set(path, node);
    return node;
  };
  for (const [path, isDir] of entries) nodeFor(path, isDir);
  for (const folder of folders.values()) folder.children.sort(compare);
  return root;
}

/**
 * Applies a change to the tree without reopening the vault. Paths not ending in
 * `.md` are folders.
 */
export function applyChange(tree: VaultNode, event: ExternalChangeEvent): VaultNode {
  if (event.kind === "Modified") return tree;
  const entries = flatten(tree, new Map());
  const add = (path: string, isDir = !/\.md$/i.test(path)) => entries.set(path, isDir);
  const take = (path: string): [string, boolean][] => {
    const taken = [...entries].filter(([p]) => p === path || p.startsWith(`${path}/`));
    for (const [p] of taken) entries.delete(p);
    return taken;
  };

  if (event.kind === "Created") {
    add(event.path);
  } else if (event.kind === "Deleted") {
    take(event.path);
  } else {
    const moved = take(event.old_path);
    if (moved.length === 0) add(event.new_path);
    for (const [path, isDir] of moved) {
      add(event.new_path + path.slice(event.old_path.length), isDir);
    }
  }
  return build(tree.name, entries);
}

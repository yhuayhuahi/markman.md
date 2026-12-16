import { isVaultError } from "../../types/contracts.ts";
import type { ExternalChangeEvent, VaultErrorCode, VaultNode } from "../../types/contracts.ts";

/** Note path from what the user typed, completing `.md`. */
export function toNotePath(folder: string, input: string): string {
  const name = input.trim().replaceAll("\\", "/");
  if (name.length === 0) return "";
  const withExtension = /\.md$/i.test(name) ? name : `${name}.md`;
  return folder ? `${folder}/${withExtension}` : withExtension;
}

/** Folder path from what the user typed: no surrounding slashes, `/` separators. */
export function toFolderPath(parent: string, input: string): string {
  const name = input.trim().replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
  if (name.length === 0) return "";
  return parent ? `${parent}/${name}` : name;
}

/** True when `path` is `folder` itself or lives anywhere under it. */
export function isInsideFolder(path: string, folder: string): boolean {
  return folder !== "" && (path === folder || path.startsWith(`${folder}/`));
}

/** Where `path` ends up after folder `oldFolder` is renamed to `newFolder`. */
export function remapFolderPath(path: string, oldFolder: string, newFolder: string): string {
  return isInsideFolder(path, oldFolder) ? `${newFolder}${path.slice(oldFolder.length)}` : path;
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

function normalizeFolder(folder: string): string {
  return folder.trim().replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
}

/** Finds a folder node by relative path (`""` returns root). */
export function findFolderNode(tree: VaultNode | null, folderPath: string): VaultNode | null {
  if (!tree) return null;
  const target = normalizeFolder(folderPath);
  if (target === "") return tree;
  const stack: VaultNode[] = [...tree.children];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (!node.is_dir) continue;
    if (node.path === target) return node;
    for (const child of node.children) {
      if (child.is_dir) stack.push(child);
    }
  }
  return null;
}

/** Direct `.md` children of `folderPath` (or root when `""`). */
export function listDirectFiles(tree: VaultNode | null, folderPath: string): VaultNode[] {
  const folder = findFolderNode(tree, folderPath);
  if (!folder) return [];
  return folder.children.filter((child) => !child.is_dir);
}

/** Collects all `.md` relative paths in depth-first order. */
export function collectNotePaths(tree: VaultNode | null): string[] {
  if (!tree) return [];
  const paths: string[] = [];
  const walk = (node: VaultNode) => {
    for (const child of node.children) {
      if (child.is_dir) walk(child);
      else paths.push(child.path);
    }
  };
  walk(tree);
  return paths;
}

/** Keeps only expanded folder paths that still exist in `tree`. */
export function pruneExpandedFolders(
  tree: VaultNode | null,
  expanded: ReadonlySet<string>,
): Set<string> {
  if (!tree || expanded.size === 0) return new Set();
  const valid = new Set<string>();
  const walk = (node: VaultNode) => {
    if (node.is_dir && expanded.has(node.path)) valid.add(node.path);
    for (const child of node.children) {
      if (child.is_dir) walk(child);
    }
  };
  walk(tree);
  return valid;
}

/** Lists `.md` template files under `templatesFolder`, or `[]` if absent/empty. */
export function listTemplates(tree: VaultNode | null, templatesFolder: string): VaultNode[] {
  const folder = normalizeFolder(templatesFolder);
  if (!tree || !folder) return [];
  const root = findFolderNode(tree, folder);
  if (!root) return [];
  const templates: VaultNode[] = [];
  const walk = (node: VaultNode) => {
    for (const child of node.children) {
      if (child.is_dir) walk(child);
      else if (/\.md$/i.test(child.name)) templates.push(child);
    }
  };
  walk(root);
  return templates;
}

/** Substitutes `{{date}}` and `{{title}}` in a template string. */
export function renderTemplateContent(
  templateContent: string,
  targetPath: string,
  dateIso: string,
): string {
  const baseName = targetPath.slice(targetPath.lastIndexOf("/") + 1).replace(/\.md$/i, "");
  return templateContent
    .replaceAll("{{date}}", dateIso)
    .replaceAll("{{title}}", baseName);
}

/** Formats a Date as local `YYYY-MM-DD`. */
export function formatLocalDateIso(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Builds `<dailyNotesFolder>/YYYY-MM-DD.md` relative path. */
export function toDailyNotePath(dailyNotesFolder: string, dateIso: string): string {
  const folder = normalizeFolder(dailyNotesFolder);
  return folder ? `${folder}/${dateIso}.md` : `${dateIso}.md`;
}

/** Extracts `YYYY-MM-DD` dates that already have a daily note in `tree`. */
export function extractDailyNoteDates(tree: VaultNode | null, dailyNotesFolder: string): Set<string> {
  const folder = findFolderNode(tree, dailyNotesFolder);
  const dates = new Set<string>();
  if (!folder) return dates;
  for (const child of folder.children) {
    if (child.is_dir) continue;
    const match = /^(\d{4}-\d{2}-\d{2})\.md$/i.exec(child.name);
    if (match) dates.add(match[1]);
  }
  return dates;
}

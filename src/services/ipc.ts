/// <reference types="vite/client" />
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { isVaultError } from "../types/contracts.ts";
import type {
  ExternalChangeEvent,
  GraphEdge,
  GraphNode,
  GraphQuery,
  NoteDocument,
  PropertyValue,
  SearchHit,
  ThemeDefinition,
  VaultConfig,
  VaultError,
  VaultErrorCode,
  VaultGraphSnapshot,
  VaultNode,
} from "../types/contracts.ts";

export interface VaultIpcClient {
  abrir_boveda(root_path: string): Promise<VaultNode>;
  leer_nota(path: string): Promise<NoteDocument>;
  guardar_nota(path: string, content: string, expected_revision: string): Promise<NoteDocument>;
  crear_nota(path: string, content: string): Promise<NoteDocument>;
  eliminar_nota(path: string): Promise<void>;
  renombrar_nota(old_path: string, new_path: string): Promise<NoteDocument>;
  crear_carpeta(path: string): Promise<VaultNode>;
  renombrar_carpeta(old_path: string, new_path: string): Promise<VaultNode>;
  eliminar_carpeta(path: string): Promise<VaultNode>;
  previsualizar_md(content: string): Promise<string>;
  buscar_notas(query: string): Promise<SearchHit[]>;
  leer_config(): Promise<VaultConfig>;
  guardar_config(config: VaultConfig): Promise<VaultConfig>;
  listar_temas(): Promise<ThemeDefinition[]>;
  obtener_grafo(query?: GraphQuery): Promise<VaultGraphSnapshot>;
  subscribeVaultChanged(
    handler: (event: ExternalChangeEvent) => void,
  ): Promise<() => void>;
}

interface MockNoteRecord {
  path: string;
  content: string;
}

function makeError(code: VaultErrorCode, message: string): VaultError {
  return { code, message };
}

function assertSafeRelativePath(rawPath: string): string {
  const normalized = rawPath.replaceAll("\\", "/").trim();
  if (
    normalized.startsWith("/") ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized.split("/").some((seg) => seg === "..")
  ) {
    throw makeError("PathTraversal", `Path escapes vault root: ${rawPath}`);
  }
  return normalized;
}

function validateVaultPath(rawPath: string): string {
  const normalized = assertSafeRelativePath(rawPath);
  if (
    normalized.length === 0 ||
    !normalized.endsWith(".md") ||
    /[<>:"|?*\x00-\x1f]/.test(normalized) ||
    normalized.endsWith("/.md") ||
    normalized === ".md"
  ) {
    throw makeError("InvalidName", `Invalid note name: ${rawPath}`);
  }
  return normalized;
}

function validateFolderPath(rawPath: string): string {
  const normalized = assertSafeRelativePath(rawPath);
  if (
    normalized.length === 0 ||
    /[<>:"|?*\x00-\x1f]/.test(normalized) ||
    normalized.split("/").some((segment) => segment.endsWith(".md"))
  ) {
    throw makeError("InvalidName", `Invalid folder name: ${rawPath}`);
  }
  return normalized;
}

function validateConfigFolder(rawFolder: string): string {
  const normalized = assertSafeRelativePath(rawFolder);
  if (normalized.length === 0 || /[<>:"|?*\x00-\x1f]/.test(normalized)) {
    throw makeError("InvalidName", `Invalid config folder: ${rawFolder}`);
  }
  return normalized;
}

function deriveTitle(path: string, content: string): string {
  const h1 = content.match(/^#\s+(.+)$/m);
  if (h1 && h1[1].trim().length > 0) return h1[1].trim();
  const base = path.split("/").pop() ?? path;
  return base.replace(/\.md$/i, "");
}

function extractWikilinks(content: string): string[] {
  const stripped = content
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`]*`/g, "");
  const links: string[] = [];
  const regex = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(stripped)) !== null) {
    links.push(match[1].trim());
  }
  return links;
}

function resolveLink(
  target: string,
  allPaths: Set<string>,
): string | null {
  const candidate = target.endsWith(".md") ? target : `${target}.md`;
  if (allPaths.has(candidate)) return candidate;
  const lower = candidate.toLowerCase();
  for (const p of allPaths) {
    if (p.toLowerCase() === lower || p.toLowerCase().endsWith(`/${lower}`)) {
      return p;
    }
  }
  return null;
}

function renderSimpleHtml(content: string): string {
  if (content.length === 0) return "";
  const escaped = content
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return escaped
    .split(/\n{2,}/)
    .map((block) => {
      if (block.startsWith("# ")) return `<h1>${block.slice(2)}</h1>`;
      if (block.startsWith("## ")) return `<h2>${block.slice(3)}</h2>`;
      return `<p>${block.replaceAll("\n", "<br />")}</p>`;
    })
    .join("\n");
}

function extractMockProperties(content: string): Record<string, PropertyValue> {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const props: Record<string, PropertyValue> = {};
  for (const rawLine of match[1].split(/\r?\n/)) {
    const colonIdx = rawLine.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = rawLine.slice(0, colonIdx).trim();
    const rawVal = rawLine.slice(colonIdx + 1).trim();
    if (!key || rawVal.length === 0) continue;
    if (rawVal === "true" || rawVal === "false") {
      props[key] = rawVal === "true";
    } else if (/^-?\d+(\.\d+)?$/.test(rawVal)) {
      props[key] = Number(rawVal);
    } else if (rawVal.startsWith("[") && rawVal.endsWith("]")) {
      props[key] = rawVal
        .slice(1, -1)
        .split(",")
        .map((item) => item.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    } else {
      props[key] = rawVal.replace(/^["']|["']$/g, "");
    }
  }
  return props;
}

function extractMockTags(content: string, properties: Record<string, PropertyValue>): string[] {
  const tags = new Set<string>();
  const propTags = properties.tags;
  if (Array.isArray(propTags)) {
    for (const t of propTags) tags.add(t.replace(/^#/, "").toLowerCase());
  }
  const stripped = content
    .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`[^`]*`/g, "");
  const regex = /(?:^|\s)#([a-zA-Z0-9_-]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(stripped)) !== null) {
    tags.add(match[1].toLowerCase());
  }
  return [...tags].sort();
}

function defaultVaultConfig(): VaultConfig {
  return {
    font_family: "Inter, system-ui, sans-serif",
    font_size: 16,
    theme_id: "one-dark-pro",
    layout_widths: { left: 25, center: 50, right: 25 },
    collapsed_panels: { left: false, right: false },
    daily_notes_folder: "diario",
    templates_folder: "templates",
  };
}

function builtInMockThemes(): ThemeDefinition[] {
  return [
    {
      id: "one-dark-pro",
      name: "One Dark Pro",
      mode: "dark",
      tokens: {
        "--mm-bg-base": "#1e222a",
        "--mm-bg-surface": "#282c34",
        "--mm-text-primary": "#abb2bf",
        "--mm-accent": "#61afef",
      },
    },
    {
      id: "gemini-dark",
      name: "Gemini Dark",
      mode: "dark",
      tokens: {
        "--mm-bg-base": "#131314",
        "--mm-bg-surface": "#1e1f20",
        "--mm-text-primary": "#e3e3e3",
        "--mm-accent": "#8ab4f8",
      },
    },
    {
      id: "light-clean",
      name: "Light Clean",
      mode: "light",
      tokens: {
        "--mm-bg-base": "#ffffff",
        "--mm-bg-surface": "#f5f6f8",
        "--mm-text-primary": "#1f2328",
        "--mm-accent": "#0969da",
      },
    },
  ];
}

function buildInitialNotes(): Map<string, MockNoteRecord> {
  return new Map<string, MockNoteRecord>([
    [
      "index.md",
      {
        path: "index.md",
        content:
          "---\nstatus: active\npriority: 1\ndraft: false\ntags: [arquitectura, sdd]\n---\n# Inicio de Bóveda\nBienvenido a [[projects/alpha|Proyecto Alpha]] y [[ideas/roadmap]].\nReferencia pendiente: [[nota-inexistente]].\n#indice",
      },
    ],
    [
      "projects/alpha.md",
      {
        path: "projects/alpha.md",
        content:
          "---\nstatus: active\npriority: 2\n---\n# Proyecto Alpha\nEspecificación base vinculada desde [[index]] y conectada a [[ideas/roadmap]]. #arquitectura",
      },
    ],
    [
      "ideas/roadmap.md",
      {
        path: "ideas/roadmap.md",
        content:
          "# Roadmap\nPróximos hitos para [[projects/alpha]] con arquitectura limpia. #sdd",
      },
    ],
    [
      "templates/reunion.md",
      {
        path: "templates/reunion.md",
        content: "# {{title}}\nFecha: {{date}}\n\n## Participantes\n- \n\n## Acuerdos\n- \n",
      },
    ],
    [
      "diario/2026-12-15.md",
      {
        path: "diario/2026-12-15.md",
        content: "# 2026-12-15\n\nAvance de la evolución v2.0 en [[index]].\n",
      },
    ],
  ]);
}

function buildTree(
  rootName: string,
  paths: string[],
  folders: Iterable<string> = [],
): VaultNode {
  const root: VaultNode = {
    name: rootName,
    path: "",
    is_dir: true,
    children: [],
  };

  const entries = [
    ...paths.map((path) => ({ path, isFile: true })),
    ...[...folders].map((path) => ({ path, isFile: false })),
  ].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  for (const { path: fullPath, isFile: entryIsFile } of entries) {
    const parts = fullPath.split("/");
    let current = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isFile = entryIsFile && i === parts.length - 1;
      const partialPath = parts.slice(0, i + 1).join("/");
      let child = current.children.find((c) => c.name === part);
      if (!child) {
        child = {
          name: part,
          path: partialPath,
          is_dir: !isFile,
          children: [],
        };
        current.children.push(child);
      }
      current = child;
    }
  }
  return root;
}

class MockVaultProvider implements VaultIpcClient {
  private vaultRoot: string | null = null;
  private notes = buildInitialNotes();
  private folders = new Set<string>();
  private config: VaultConfig = defaultVaultConfig();
  private listeners = new Set<(event: ExternalChangeEvent) => void>();

  reset(): void {
    this.vaultRoot = null;
    this.notes = buildInitialNotes();
    this.folders = new Set();
    this.config = defaultVaultConfig();
    this.listeners.clear();
  }

  emitMockEvent(event: ExternalChangeEvent): void {
    for (const listener of [...this.listeners]) {
      listener(event);
    }
  }

  private ensureOpen(): string {
    if (this.vaultRoot === null) {
      throw makeError("VaultNotOpen", "No vault is currently open.");
    }
    return this.vaultRoot;
  }

  private toDocument(record: MockNoteRecord): NoteDocument {
    const allPaths = new Set(this.notes.keys());
    const outgoing = extractWikilinks(record.content);
    const broken_links = outgoing.filter(
      (target) => resolveLink(target, allPaths) === null,
    );
    const backlinks: string[] = [];

    for (const [otherPath, other] of this.notes.entries()) {
      if (otherPath === record.path) continue;
      const targets = extractWikilinks(other.content);
      if (targets.some((t) => resolveLink(t, allPaths) === record.path)) {
        backlinks.push(otherPath);
      }
    }

    const properties = extractMockProperties(record.content);
    const tags = extractMockTags(record.content, properties);

    return {
      path: record.path,
      title: deriveTitle(record.path, record.content),
      content: record.content,
      revision: record.content,
      html: renderSimpleHtml(record.content),
      properties,
      tags,
      backlinks: backlinks.sort(),
      broken_links,
    };
  }

  async abrir_boveda(root_path: string): Promise<VaultNode> {
    if (root_path.trim().length === 0) {
      throw makeError("NotFound", "Vault directory path cannot be empty.");
    }
    this.vaultRoot = root_path;
    this.notes = buildInitialNotes();
    this.folders = new Set();
    this.config = defaultVaultConfig();
    const name =
      root_path.replaceAll("\\", "/").split("/").filter(Boolean).pop() ??
      "vault";
    return this.tree(name);
  }

  private tree(name?: string): VaultNode {
    const root = this.ensureOpen();
    const rootName =
      name ?? root.replaceAll("\\", "/").split("/").filter(Boolean).pop() ?? "vault";
    return buildTree(rootName, [...this.notes.keys()], this.folders);
  }

  private folderExists(path: string): boolean {
    const prefix = `${path}/`;
    return (
      this.folders.has(path) ||
      [...this.notes.keys(), ...this.folders].some((p) => p.startsWith(prefix))
    );
  }

  private registerFolder(path: string): void {
    const parts = path.split("/");
    for (let i = 1; i <= parts.length; i++) {
      this.folders.add(parts.slice(0, i).join("/"));
    }
  }

  async crear_carpeta(path: string): Promise<VaultNode> {
    this.ensureOpen();
    const valid = validateFolderPath(path);
    if (this.folderExists(valid)) {
      throw makeError("AlreadyExists", `Folder already exists: ${valid}`);
    }
    this.registerFolder(valid);
    return this.tree();
  }

  async renombrar_carpeta(old_path: string, new_path: string): Promise<VaultNode> {
    this.ensureOpen();
    const from = validateFolderPath(old_path);
    const to = validateFolderPath(new_path);
    if (!this.folderExists(from)) {
      throw makeError("NotFound", `Folder not found: ${from}`);
    }
    if (to === from || this.folderExists(to)) {
      throw makeError("AlreadyExists", `Destination folder already exists: ${to}`);
    }
    if (to.startsWith(`${from}/`)) {
      throw makeError("InvalidName", `A folder cannot be moved into itself: ${to}`);
    }
    const prefix = `${from}/`;
    const remap = (path: string) => `${to}${path.slice(from.length)}`;
    const moved = new Map<string, MockNoteRecord>();
    for (const [path, record] of this.notes) {
      if (path.startsWith(prefix)) {
        moved.set(remap(path), { ...record, path: remap(path) });
        this.notes.delete(path);
      }
    }
    for (const [path, record] of moved) this.notes.set(path, record);
    for (const folder of [...this.folders]) {
      if (folder === from || folder.startsWith(prefix)) {
        this.folders.delete(folder);
        this.registerFolder(remap(folder));
      }
    }
    this.registerFolder(to);
    return this.tree();
  }

  async eliminar_carpeta(path: string): Promise<VaultNode> {
    this.ensureOpen();
    const valid = validateFolderPath(path);
    if (!this.folderExists(valid)) {
      throw makeError("NotFound", `Folder not found: ${valid}`);
    }
    const prefix = `${valid}/`;
    for (const note of [...this.notes.keys()]) {
      if (note.startsWith(prefix)) this.notes.delete(note);
    }
    for (const folder of [...this.folders]) {
      if (folder === valid || folder.startsWith(prefix)) this.folders.delete(folder);
    }
    return this.tree();
  }

  async leer_nota(path: string): Promise<NoteDocument> {
    this.ensureOpen();
    const valid = validateVaultPath(path);
    const note = this.notes.get(valid);
    if (!note) {
      throw makeError("NotFound", `Note not found: ${valid}`);
    }
    return this.toDocument(note);
  }

  async guardar_nota(path: string, content: string, expected_revision: string): Promise<NoteDocument> {
    this.ensureOpen();
    const valid = validateVaultPath(path);
    const existing = this.notes.get(valid);
    if (!existing) {
      throw makeError("NotFound", `Cannot save missing note: ${valid}`);
    }
    if (existing.content !== expected_revision) {
      throw makeError("Conflict", valid);
    }
    const updated: MockNoteRecord = { path: valid, content };
    this.notes.set(valid, updated);
    return this.toDocument(updated);
  }

  async crear_nota(path: string, content: string): Promise<NoteDocument> {
    this.ensureOpen();
    const valid = validateVaultPath(path);
    if (this.notes.has(valid)) {
      throw makeError("AlreadyExists", `Note already exists: ${valid}`);
    }
    const created: MockNoteRecord = { path: valid, content };
    this.notes.set(valid, created);
    return this.toDocument(created);
  }

  async eliminar_nota(path: string): Promise<void> {
    this.ensureOpen();
    const valid = validateVaultPath(path);
    if (!this.notes.delete(valid)) {
      throw makeError("NotFound", `Note not found: ${valid}`);
    }
  }

  async renombrar_nota(
    old_path: string,
    new_path: string,
  ): Promise<NoteDocument> {
    this.ensureOpen();
    const validOld = validateVaultPath(old_path);
    const validNew = validateVaultPath(new_path);
    const existing = this.notes.get(validOld);
    if (!existing) {
      throw makeError("NotFound", `Source note not found: ${validOld}`);
    }
    if (this.notes.has(validNew)) {
      throw makeError(
        "AlreadyExists",
        `Destination note already exists: ${validNew}`,
      );
    }
    this.notes.delete(validOld);
    const moved: MockNoteRecord = { path: validNew, content: existing.content };
    this.notes.set(validNew, moved);
    return this.toDocument(moved);
  }

  async previsualizar_md(content: string): Promise<string> {
    return renderSimpleHtml(content);
  }

  async buscar_notas(query: string): Promise<SearchHit[]> {
    this.ensureOpen();
    const q = query.trim().toLowerCase();
    if (q.length === 0) return [];

    const hits: SearchHit[] = [];
    for (const note of this.notes.values()) {
      const title = deriveTitle(note.path, note.content);
      const titleMatch = title.toLowerCase().includes(q);
      const bodyIdx = note.content.toLowerCase().indexOf(q);
      if (!titleMatch && bodyIdx === -1) continue;
      const start = Math.max(0, bodyIdx - 20);
      const end = Math.min(note.content.length, (bodyIdx === -1 ? 0 : bodyIdx) + 40);
      hits.push({
        path: note.path,
        title,
        snippet: note.content.slice(start, end).replaceAll("\n", " "),
        score: titleMatch ? 2.0 : 1.0,
      });
    }
    return hits.sort((a, b) => b.score - a.score);
  }

  async leer_config(): Promise<VaultConfig> {
    this.ensureOpen();
    return structuredClone(this.config);
  }

  async guardar_config(config: VaultConfig): Promise<VaultConfig> {
    this.ensureOpen();
    if (config.font_size < 8 || config.font_size > 72) {
      throw makeError("InvalidName", `Invalid font_size: ${config.font_size}`);
    }
    validateConfigFolder(config.daily_notes_folder);
    validateConfigFolder(config.templates_folder);
    this.config = structuredClone(config);
    return structuredClone(this.config);
  }

  async listar_temas(): Promise<ThemeDefinition[]> {
    this.ensureOpen();
    return builtInMockThemes();
  }

  async obtener_grafo(query?: GraphQuery): Promise<VaultGraphSnapshot> {
    this.ensureOpen();
    const includeTags = query?.include_tags ?? true;
    const centerPath = query?.center_path !== undefined ? validateVaultPath(query.center_path) : undefined;
    const depth = query?.depth ?? 1;

    const allPaths = new Set(this.notes.keys());
    const nodeMap = new Map<string, GraphNode>();
    const edges: GraphEdge[] = [];

    for (const note of this.notes.values()) {
      nodeMap.set(note.path, {
        id: note.path,
        label: deriveTitle(note.path, note.content),
        kind: "note",
        degree: 0,
      });
      for (const target of extractWikilinks(note.content)) {
        const resolved = resolveLink(target, allPaths);
        if (resolved) {
          edges.push({ source: note.path, target: resolved, kind: "wikilink" });
        }
      }
      if (includeTags) {
        const props = extractMockProperties(note.content);
        for (const tag of extractMockTags(note.content, props)) {
          const tagId = `tag:${tag}`;
          if (!nodeMap.has(tagId)) {
            nodeMap.set(tagId, { id: tagId, label: `#${tag}`, kind: "tag", degree: 0 });
          }
          edges.push({ source: note.path, target: tagId, kind: "tag" });
        }
      }
    }

    let keptIds = new Set(nodeMap.keys());
    if (centerPath !== undefined) {
      keptIds = new Set<string>();
      if (nodeMap.has(centerPath)) {
        keptIds.add(centerPath);
        let frontier = [centerPath];
        for (let hop = 0; hop < depth && frontier.length > 0; hop++) {
          const next: string[] = [];
          for (const current of frontier) {
            for (const edge of edges) {
              const neighbor =
                edge.source === current ? edge.target : edge.target === current ? edge.source : null;
              if (neighbor && !keptIds.has(neighbor)) {
                keptIds.add(neighbor);
                next.push(neighbor);
              }
            }
          }
          frontier = next;
        }
      }
    }

    const filteredEdges = edges.filter((e) => keptIds.has(e.source) && keptIds.has(e.target));
    const filteredNodes = [...nodeMap.values()]
      .filter((n) => keptIds.has(n.id))
      .map((n) => ({
        ...n,
        degree: filteredEdges.filter((e) => e.source === n.id || e.target === n.id).length,
      }));

    return { nodes: filteredNodes, edges: filteredEdges };
  }

  async subscribeVaultChanged(
    handler: (event: ExternalChangeEvent) => void,
  ): Promise<() => void> {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }
}

/** Creates a Tauri-backed `VaultIpcClient` with injectable transport primitives for tests. */
export function createTauriIpcClient(transport: {
  invoke: <T>(command: string, args: Record<string, unknown>) => Promise<T>;
  listen: <T>(event: string, handler: (event: { payload: T }) => void) => Promise<() => void>;
}): VaultIpcClient {
  async function call<T>(command: string, args: Record<string, unknown>): Promise<T> {
    try {
      return await transport.invoke<T>(command, args);
    } catch (error) {
      throw isVaultError(error) ? error : makeError("IoError", String(error));
    }
  }

  return {
    abrir_boveda: (root_path) => call("abrir_boveda", { root_path }),
    leer_nota: (path) => call("leer_nota", { path }),
    guardar_nota: (path, content, expected_revision) =>
      call("guardar_nota", { path, content, expected_revision }),
    crear_nota: (path, content) => call("crear_nota", { path, content }),
    eliminar_nota: (path) => call("eliminar_nota", { path }),
    renombrar_nota: (old_path, new_path) =>
      call("renombrar_nota", { old_path, new_path }),
    crear_carpeta: (path) => call("crear_carpeta", { path }),
    renombrar_carpeta: (old_path, new_path) =>
      call("renombrar_carpeta", { old_path, new_path }),
    eliminar_carpeta: (path) => call("eliminar_carpeta", { path }),
    previsualizar_md: (content) => call("previsualizar_md", { content }),
    buscar_notas: (query) => call("buscar_notas", { query }),
    leer_config: () => call("leer_config", {}),
    guardar_config: (config) => call("guardar_config", { config }),
    listar_temas: () => call("listar_temas", {}),
    obtener_grafo: (query) =>
      call("obtener_grafo", {
        include_tags: query?.include_tags,
        center_path: query?.center_path,
        depth: query?.depth,
      }),
    subscribeVaultChanged: (handler) =>
      transport.listen<ExternalChangeEvent>("vault-changed", (event) => handler(event.payload)),
  };
}

const tauriProvider: VaultIpcClient = createTauriIpcClient({ invoke, listen });

/** The Vite desktop build uses Tauri. Node tests and explicit mock builds use fixtures. */
export const IPC_MODE: "tauri" | "mock" =
  import.meta.env && import.meta.env.VITE_IPC_MODE !== "mock" ? "tauri" : "mock";

const mockProvider = new MockVaultProvider();

export const ipcClient: VaultIpcClient =
  IPC_MODE === "tauri" ? tauriProvider : mockProvider;

/** Native folder picker; `null` when the user cancels. */
export async function seleccionarCarpeta(): Promise<string | null> {
  if (IPC_MODE === "mock") return "/mock-vault";
  return open({ directory: true, multiple: false });
}

export const abrir_boveda = (root_path: string) =>
  ipcClient.abrir_boveda(root_path);
export const leer_nota = (path: string) => ipcClient.leer_nota(path);
export const guardar_nota = (path: string, content: string, expected_revision: string) =>
  ipcClient.guardar_nota(path, content, expected_revision);
export const crear_nota = (path: string, content: string) =>
  ipcClient.crear_nota(path, content);
export const eliminar_nota = (path: string) => ipcClient.eliminar_nota(path);
export const renombrar_nota = (old_path: string, new_path: string) =>
  ipcClient.renombrar_nota(old_path, new_path);
export const previsualizar_md = (content: string) =>
  ipcClient.previsualizar_md(content);
export const buscar_notas = (query: string) => ipcClient.buscar_notas(query);
export const leer_config = () => ipcClient.leer_config();
export const guardar_config = (config: VaultConfig) =>
  ipcClient.guardar_config(config);
export const listar_temas = () => ipcClient.listar_temas();
export const crear_carpeta = (path: string) => ipcClient.crear_carpeta(path);
export const renombrar_carpeta = (old_path: string, new_path: string) =>
  ipcClient.renombrar_carpeta(old_path, new_path);
export const eliminar_carpeta = (path: string) => ipcClient.eliminar_carpeta(path);
export const obtener_grafo = (query?: GraphQuery) =>
  ipcClient.obtener_grafo(query);
export const subscribeVaultChanged = (
  handler: (event: ExternalChangeEvent) => void,
) => ipcClient.subscribeVaultChanged(handler);

export function emitMockVaultChange(event: ExternalChangeEvent): void {
  mockProvider.emitMockEvent(event);
}

export function resetMockSession(): void {
  mockProvider.reset();
}

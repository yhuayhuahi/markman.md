/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  IPC_MODE,
  abrir_boveda,
  buscar_notas,
  crear_carpeta,
  crear_nota,
  createTauriIpcClient,
  eliminar_carpeta,
  eliminar_nota,
  emitMockVaultChange,
  guardar_config,
  guardar_nota,
  leer_config,
  leer_nota,
  listar_temas,
  obtener_grafo,
  previsualizar_md,
  renombrar_carpeta,
  renombrar_nota,
  resetMockSession,
  subscribeVaultChanged,
} from "./ipc.ts";
import {
  isVaultError,
  type ExternalChangeEvent,
  type NoteDocument,
  type SearchHit,
  type VaultError,
  type VaultNode,
} from "../types/contracts.ts";

describe("IPC Mock Contract & Golden JSON Parity (001-core-foundation)", () => {
  beforeEach(() => {
    resetMockSession();
  });

  it("rejects vault operations with VaultNotOpen before abrir_boveda", async () => {
    await assert.rejects(() => leer_nota("index.md"), (err: unknown) => {
      assert.equal(isVaultError(err), true);
      assert.equal((err as VaultError).code, "VaultNotOpen");
      return true;
    });
    assert.equal(await previsualizar_md(""), "");
  });

  it("executes full in-session CRUD, preview, search, and error rules", async () => {
    const tree = await abrir_boveda("/tmp/demo-vault");
    assert.equal(tree.is_dir, true);
    assert.ok(tree.children.length >= 1);

    const indexDoc = await leer_nota("index.md");
    assert.ok(indexDoc.broken_links.includes("nota-inexistente"));

    const alphaDoc = await leer_nota("projects/alpha.md");
    assert.ok(alphaDoc.backlinks.includes("index.md"));

    // guardar_nota ALWAYS returns NotFound when target note does not exist
    await assert.rejects(
      () => guardar_nota("no-existe.md", "# Nuevo", ""),
      (err: unknown) => isVaultError(err) && err.code === "NotFound",
    );

    const created = await crear_nota("notes/nueva.md", "# Nueva\nTexto clave");
    assert.equal(created.path, "notes/nueva.md");

    const saved = await guardar_nota(
      "notes/nueva.md",
      "# Nueva Editada\nTexto clave",
      created.revision,
    );
    assert.equal(saved.title, "Nueva Editada");

    const renamed = await renombrar_nota("notes/nueva.md", "notes/movida.md");
    assert.equal(renamed.path, "notes/movida.md");

    const hits = await buscar_notas("Editada");
    assert.equal(hits.length, 1);
    assert.equal(hits[0].path, "notes/movida.md");
    assert.deepEqual(await buscar_notas(""), []);

    await eliminar_nota("notes/movida.md");
    await assert.rejects(
      () => leer_nota("notes/movida.md"),
      (err: unknown) => isVaultError(err) && err.code === "NotFound",
    );
  });

  it("manages folders in the mock vault, including empty ones", async () => {
    await abrir_boveda("/tmp/demo-vault");
    const find = (node: VaultNode, path: string): VaultNode | undefined =>
      node.path === path ? node : node.children.map((c) => find(c, path)).find(Boolean);

    const created = await crear_carpeta("proyectos/2026");
    assert.equal(find(created, "proyectos")?.is_dir, true);
    assert.equal(find(created, "proyectos/2026")?.children.length, 0);
    await assert.rejects(
      () => crear_carpeta("proyectos/2026"),
      (err: unknown) => isVaultError(err) && err.code === "AlreadyExists",
    );
    for (const bad of ["", "../x", "nota.md", "a/b.md"]) {
      await assert.rejects(() => crear_carpeta(bad), (err: unknown) => isVaultError(err));
    }

    await crear_nota("proyectos/2026/idea.md", "# Idea\n\nclave-unica");
    const renamed = await renombrar_carpeta("proyectos", "archivo/viejo");
    assert.equal(find(renamed, "proyectos"), undefined);
    assert.ok(find(renamed, "archivo/viejo/2026/idea.md"));
    assert.equal((await buscar_notas("clave-unica"))[0].path, "archivo/viejo/2026/idea.md");
    await assert.rejects(
      () => renombrar_carpeta("archivo", "archivo/dentro"),
      (err: unknown) => isVaultError(err) && err.code === "InvalidName",
    );
    await assert.rejects(
      () => renombrar_carpeta("nada", "otra"),
      (err: unknown) => isVaultError(err) && err.code === "NotFound",
    );

    const deleted = await eliminar_carpeta("archivo");
    assert.equal(find(deleted, "archivo"), undefined);
    assert.deepEqual(await buscar_notas("clave-unica"), []);
    await assert.rejects(
      () => eliminar_carpeta("archivo"),
      (err: unknown) => isVaultError(err) && err.code === "NotFound",
    );
  });

  it("enforces PathTraversal, InvalidName, and AlreadyExists", async () => {
    await abrir_boveda("/tmp/demo-vault");

    await assert.rejects(
      () => leer_nota("../secreto.md"),
      (err: unknown) => isVaultError(err) && err.code === "PathTraversal",
    );
    await assert.rejects(
      () => crear_nota("sin-extension", "hola"),
      (err: unknown) => isVaultError(err) && err.code === "InvalidName",
    );
    await assert.rejects(
      () => crear_nota("index.md", "duplicada"),
      (err: unknown) => isVaultError(err) && err.code === "AlreadyExists",
    );
  });

  it("supports independent multi-subscriber vault-changed lifecycle", async () => {
    const receivedA: ExternalChangeEvent[] = [];
    const receivedB: ExternalChangeEvent[] = [];

    const unsubA = await subscribeVaultChanged((e) => receivedA.push(e));
    const unsubB = await subscribeVaultChanged((e) => receivedB.push(e));

    emitMockVaultChange({ kind: "Created", path: "ext.md" });
    assert.equal(receivedA.length, 1);
    assert.equal(receivedB.length, 1);

    unsubA();
    emitMockVaultChange({
      kind: "Renamed",
      old_path: "ext.md",
      new_path: "ext-2.md",
    });

    assert.equal(receivedA.length, 1);
    assert.equal(receivedB.length, 2);
    assert.deepEqual(receivedB[1], {
      kind: "Renamed",
      old_path: "ext.md",
      new_path: "ext-2.md",
    });

    unsubB();
  });

  it("matches Rust domain.rs golden JSON wire shapes 1:1", () => {
    const note: NoteDocument = JSON.parse(
      `{"path":"projects/alpha.md","title":"Alpha","content":"# Alpha","revision":"test-revision","html":"<h1>Alpha</h1>","backlinks":["index.md"],"broken_links":["missing"]}`,
    );
    assert.equal(note.path, "projects/alpha.md");

    const node: VaultNode = JSON.parse(
      `{"name":"vault","path":"","is_dir":true,"children":[{"name":"index.md","path":"index.md","is_dir":false,"children":[]}]}`,
    );
    assert.equal(node.children[0].is_dir, false);

    const hit: SearchHit = JSON.parse(
      `{"path":"index.md","title":"Index","snippet":"...match...","score":1.5}`,
    );
    assert.equal(hit.score, 1.5);

    const events: ExternalChangeEvent[] = [
      JSON.parse(`{"kind":"Created","path":"notes/new.md"}`),
      JSON.parse(`{"kind":"Modified","path":"notes/edited.md"}`),
      JSON.parse(`{"kind":"Deleted","path":"notes/old.md"}`),
      JSON.parse(`{"kind":"Renamed","old_path":"notes/a.md","new_path":"notes/b.md"}`),
    ];
    assert.deepEqual(
      events.map((e) => e.kind),
      ["Created", "Modified", "Deleted", "Renamed"],
    );
    assert.equal(events[0].kind === "Created" && events[0].path, "notes/new.md");
    assert.equal(events[1].kind === "Modified" && events[1].path, "notes/edited.md");
    assert.equal(events[2].kind === "Deleted" && events[2].path, "notes/old.md");
    assert.equal(events[3].kind === "Renamed" && events[3].old_path, "notes/a.md");
    assert.equal(events[3].kind === "Renamed" && events[3].new_path, "notes/b.md");

    const errors: VaultError[] = [
      JSON.parse(`{"code":"NotFound","message":"missing.md"}`),
      JSON.parse(`{"code":"AlreadyExists","message":"duplicate.md"}`),
      JSON.parse(`{"code":"PathTraversal","message":"../secret.md"}`),
      JSON.parse(`{"code":"InvalidName","message":"bad?.md"}`),
      JSON.parse(`{"code":"VaultNotOpen","message":"No vault is currently open"}`),
      JSON.parse(`{"code":"IoError","message":"disk full"}`),
      JSON.parse(`{"code":"Conflict","message":"alpha.md"}`),
    ];
    assert.deepEqual(
      errors.map((err) => err.code),
      [
        "NotFound",
        "AlreadyExists",
        "PathTraversal",
        "InvalidName",
        "VaultNotOpen",
        "IoError",
        "Conflict",
      ],
    );
    for (const err of errors) {
      assert.equal(isVaultError(err), true);
    }
  });

  it("rejects stale expected_revision with Conflict in MockVaultProvider", async () => {
    await abrir_boveda("/tmp/demo-vault");
    const created = await crear_nota("notes/conflict.md", "v1");
    await guardar_nota("notes/conflict.md", "v2", created.revision);

    await assert.rejects(
      () => guardar_nota("notes/conflict.md", "v3", created.revision),
      (err: unknown) => isVaultError(err) && err.code === "Conflict",
    );
  });

  it("verifies createTauriIpcClient command names, args, error wrapping, and event channel", async () => {
    assert.equal(IPC_MODE, "mock");
    const calls: Array<{ command: string; args: Record<string, unknown> }> = [];
    const listeners: Array<(event: { payload: ExternalChangeEvent }) => void> = [];
    let unsubscribed = false;

    const client = createTauriIpcClient({
      async invoke<T>(command: string, args: Record<string, unknown>): Promise<T> {
        calls.push({ command, args });
        if (command === "eliminar_nota" && args.path === "fail-typed") {
          throw { code: "NotFound", message: "missing" };
        }
        if (command === "eliminar_nota" && args.path === "fail-raw") {
          throw new Error("transport down");
        }
        return undefined as T;
      },
      async listen<T>(_event: string, handler: (event: { payload: T }) => void) {
        listeners.push(handler as (event: { payload: ExternalChangeEvent }) => void);
        return () => {
          unsubscribed = true;
        };
      },
    });

    await client.abrir_boveda("/vault");
    await client.leer_nota("a.md");
    await client.guardar_nota("a.md", "body", "rev-1");
    await client.crear_nota("b.md", "new");
    await client.renombrar_nota("b.md", "c.md");
    await client.previsualizar_md("# H1");
    await client.buscar_notas("H1");
    await client.eliminar_nota("c.md");
    await client.crear_carpeta("docs");
    await client.renombrar_carpeta("docs", "guias");
    await client.eliminar_carpeta("guias");
    await client.leer_config();
    await client.guardar_config({
      font_family: "Inter",
      font_size: 15,
      theme_id: "one-dark-pro",
      layout_widths: { left: 25, center: 50, right: 25 },
      collapsed_panels: { left: false, right: false },
      daily_notes_folder: "daily",
      templates_folder: "templates",
    });
    await client.listar_temas();
    await client.obtener_grafo({ include_tags: true, center_path: "a.md", depth: 2 });

    assert.deepEqual(calls, [
      { command: "abrir_boveda", args: { root_path: "/vault" } },
      { command: "leer_nota", args: { path: "a.md" } },
      { command: "guardar_nota", args: { path: "a.md", content: "body", expected_revision: "rev-1" } },
      { command: "crear_nota", args: { path: "b.md", content: "new" } },
      { command: "renombrar_nota", args: { old_path: "b.md", new_path: "c.md" } },
      { command: "previsualizar_md", args: { content: "# H1" } },
      { command: "buscar_notas", args: { query: "H1" } },
      { command: "eliminar_nota", args: { path: "c.md" } },
      { command: "crear_carpeta", args: { path: "docs" } },
      { command: "renombrar_carpeta", args: { old_path: "docs", new_path: "guias" } },
      { command: "eliminar_carpeta", args: { path: "guias" } },
      { command: "leer_config", args: {} },
      {
        command: "guardar_config",
        args: {
          config: {
            font_family: "Inter",
            font_size: 15,
            theme_id: "one-dark-pro",
            layout_widths: { left: 25, center: 50, right: 25 },
            collapsed_panels: { left: false, right: false },
            daily_notes_folder: "daily",
            templates_folder: "templates",
          },
        },
      },
      { command: "listar_temas", args: {} },
      {
        command: "obtener_grafo",
        args: { include_tags: true, center_path: "a.md", depth: 2 },
      },
    ]);

    await assert.rejects(
      () => client.eliminar_nota("fail-typed"),
      (err: unknown) => isVaultError(err) && err.code === "NotFound",
    );
    await assert.rejects(
      () => client.eliminar_nota("fail-raw"),
      (err: unknown) => isVaultError(err) && err.code === "IoError",
    );

    const received: ExternalChangeEvent[] = [];
    const unsub = await client.subscribeVaultChanged((ev) => received.push(ev));
    for (const fn of listeners) fn({ payload: { kind: "Modified", path: "a.md" } });
    assert.deepEqual(received, [{ kind: "Modified", path: "a.md" }]);
    unsub();
    assert.equal(unsubscribed, true);
  });

  it("supports v2.0 config, themes, unified graph (global/local), and metadata parity", async () => {
    await assert.rejects(
      () => leer_config(),
      (err: unknown) => isVaultError(err) && err.code === "VaultNotOpen",
    );
    await assert.rejects(
      () =>
        guardar_config({
          font_family: "Inter",
          font_size: 15,
          theme_id: "one-dark-pro",
          layout_widths: { left: 25, center: 50, right: 25 },
          collapsed_panels: { left: false, right: false },
          daily_notes_folder: "daily",
          templates_folder: "templates",
        }),
      (err: unknown) => isVaultError(err) && err.code === "VaultNotOpen",
    );
    await assert.rejects(
      () => listar_temas(),
      (err: unknown) => isVaultError(err) && err.code === "VaultNotOpen",
    );
    await assert.rejects(
      () => obtener_grafo(),
      (err: unknown) => isVaultError(err) && err.code === "VaultNotOpen",
    );

    await abrir_boveda("/tmp/demo-vault");

    const doc = await leer_nota("index.md");
    assert.equal(doc.properties.status, "active");
    assert.equal(doc.properties.priority, 1);
    assert.equal(doc.properties.draft, false);
    assert.deepEqual(doc.properties.tags, ["arquitectura", "sdd"]);
    assert.ok(doc.tags.includes("indice"));
    assert.ok(doc.tags.includes("arquitectura"));

    const cfg = await leer_config();
    assert.equal(cfg.theme_id, "one-dark-pro");
    assert.deepEqual(cfg.layout_widths, { left: 25, center: 50, right: 25 });

    const savedCfg = await guardar_config({ ...cfg, font_size: 18, theme_id: "gemini-dark" });
    assert.equal(savedCfg.font_size, 18);
    assert.equal((await leer_config()).theme_id, "gemini-dark");

    await assert.rejects(
      () => guardar_config({ ...cfg, daily_notes_folder: "../escape" }),
      (err: unknown) => isVaultError(err) && err.code === "PathTraversal",
    );
    await assert.rejects(
      () => guardar_config({ ...cfg, templates_folder: "" }),
      (err: unknown) => isVaultError(err) && err.code === "InvalidName",
    );
    await assert.rejects(
      () => guardar_config({ ...cfg, font_size: 4 }),
      (err: unknown) => isVaultError(err) && err.code === "InvalidName",
    );

    const themes = await listar_temas();
    assert.ok(themes.length >= 2);
    assert.ok(themes.some((t) => t.id === "one-dark-pro" && t.mode === "dark"));

    const globalWithTags = await obtener_grafo({ include_tags: true });
    assert.ok(globalWithTags.nodes.some((n) => n.kind === "tag" && n.id === "tag:sdd"));
    assert.ok(globalWithTags.edges.some((e) => e.kind === "tag"));

    const globalNotesOnly = await obtener_grafo({ include_tags: false });
    assert.equal(
      globalNotesOnly.nodes.some((n) => n.kind === "tag"),
      false,
    );

    const localGraph = await obtener_grafo({
      center_path: "ideas/roadmap.md",
      depth: 1,
      include_tags: false,
    });
    assert.ok(localGraph.nodes.some((n) => n.id === "ideas/roadmap.md"));
    assert.ok(localGraph.nodes.some((n) => n.id === "projects/alpha.md"));

    await assert.rejects(
      () => obtener_grafo({ center_path: "../secret.md" }),
      (err: unknown) => isVaultError(err) && err.code === "PathTraversal",
    );

    const goldenConfig = JSON.parse(
      `{"font_family":"Inter","font_size":15,"theme_id":"one-dark-pro","layout_widths":{"left":25,"center":50,"right":25},"collapsed_panels":{"left":false,"right":false},"daily_notes_folder":"daily","templates_folder":"templates"}`,
    ) as typeof cfg;
    assert.deepEqual(Object.keys(goldenConfig).sort(), Object.keys(cfg).sort());
    assert.deepEqual(
      Object.keys(goldenConfig.layout_widths).sort(),
      Object.keys(cfg.layout_widths).sort(),
    );
    assert.deepEqual(
      Object.keys(goldenConfig.collapsed_panels).sort(),
      Object.keys(cfg.collapsed_panels).sort(),
    );

    const goldenTheme = JSON.parse(
      `{"id":"one-dark-pro","name":"One Dark Pro","mode":"dark","tokens":{"--mm-bg":"#282c34"}}`,
    );
    assert.deepEqual(Object.keys(goldenTheme).sort(), Object.keys(themes[0]).sort());

    const goldenGraph = JSON.parse(
      `{"nodes":[{"id":"index.md","label":"Índice","kind":"note","degree":1},{"id":"tag:sdd","label":"#sdd","kind":"tag","degree":1}],"edges":[{"source":"index.md","target":"tag:sdd","kind":"tag"}]}`,
    );
    assert.deepEqual(Object.keys(goldenGraph).sort(), Object.keys(globalWithTags).sort());
    assert.deepEqual(
      Object.keys(goldenGraph.nodes[0]).sort(),
      Object.keys(globalWithTags.nodes[0]).sort(),
    );
    assert.deepEqual(
      Object.keys(goldenGraph.edges[0]).sort(),
      Object.keys(globalWithTags.edges[0]).sort(),
    );
  });
});

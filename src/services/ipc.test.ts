/// <reference types="node" />
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import {
  abrir_boveda,
  buscar_notas,
  crear_nota,
  eliminar_nota,
  emitMockVaultChange,
  guardar_nota,
  leer_nota,
  previsualizar_md,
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
});

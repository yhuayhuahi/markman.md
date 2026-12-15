import assert from "node:assert/strict";
import test from "node:test";
import { EditorSessionController } from "./editorSession.ts";
import type { VaultIpcClient } from "../../services/ipc.ts";
import type { NoteDocument } from "../../types/contracts.ts";

function document(content: string): NoteDocument {
  return {
    path: "note.md",
    title: "Note",
    content,
    revision: content,
    html: "",
    properties: {},
    tags: [],
    backlinks: [],
    broken_links: [],
  };
}

test("a stale autosave retains the draft and blocks navigation until resolved", async () => {
  let current = document("original");
  const ipc: Pick<VaultIpcClient, "leer_nota" | "guardar_nota"> = {
    async leer_nota() {
      return current;
    },
    async guardar_nota(_path, content, expectedRevision) {
      if (current.revision !== expectedRevision) {
        throw { code: "Conflict", message: "note.md" };
      }
      current = document(content);
      return current;
    },
  };
  const controller = new EditorSessionController({
    ipc: ipc as VaultIpcClient,
    defaultViewMode: "live",
  });
  try {
    await controller.openNote("note.md");
    controller.updateDraft("my draft");
    current = document("external");
    assert.equal(await controller.flushSave(), false);
    assert.equal(current.content, "external");
    assert.equal(controller.getState().conflict?.kind, "modified");
    assert.equal(controller.getState().saveStatus.kind, "dirty");
    assert.equal(await controller.openNote(null), false);
    assert.equal(controller.getState().draftContent, "my draft");

    await controller.resolveConflictKeepMine();
    assert.equal(current.content, "my draft");
    assert.equal(controller.getState().conflict, null);
    assert.equal(await controller.openNote(null), true);
  } finally {
    controller.dispose();
  }
});

test("a late external reload preserves edits made while the read was pending", async () => {
  let resolveReload!: (note: NoteDocument) => void;
  const reload = new Promise<NoteDocument>((resolve) => { resolveReload = resolve; });
  let reads = 0;
  const ipc: Pick<VaultIpcClient, "leer_nota"> = {
    async leer_nota() {
      return ++reads === 1 ? document("original") : reload;
    },
  };
  const controller = new EditorSessionController({
    ipc: ipc as VaultIpcClient,
    defaultViewMode: "live",
  });
  try {
    await controller.openNote("note.md");
    const change = controller.handleVaultChanged({ kind: "Modified", path: "note.md" });
    assert.equal(reads, 2);
    controller.updateDraft("new local draft");
    resolveReload(document("external"));
    await change;

    const state = controller.getState();
    assert.equal(state.draftContent, "new local draft");
    assert.equal(state.lastSavedContent, "original");
    assert.deepEqual(state.conflict, { kind: "modified", source: "watcher", path: "note.md" });
    assert.equal(controller.isDirty(), true);

    await controller.resolveConflictReload();
    assert.equal(controller.getState().draftContent, "external");
    assert.equal(controller.getState().conflict, null);
  } finally {
    controller.dispose();
  }
});

test("second external change during conflict resolution prompts resolution again", async () => {
  let current = document("v1");
  let step = 0;
  const ipc: Pick<VaultIpcClient, "leer_nota" | "guardar_nota"> = {
    async leer_nota() {
      return current;
    },
    async guardar_nota(_path, content, expectedRevision) {
      step += 1;
      if (step === 1) {
        // First autosave hits conflict against v2 on disk.
        current = document("v2");
      } else if (step === 2) {
        // After keep-mine reads v2, disk advances to v3 before guardar_nota completes.
        current = document("v3");
      }
      if (current.revision !== expectedRevision) {
        throw { code: "Conflict", message: "note.md" };
      }
      current = document(content);
      return current;
    },
  };
  const controller = new EditorSessionController({
    ipc: ipc as VaultIpcClient,
    defaultViewMode: "live",
  });
  try {
    await controller.openNote("note.md");
    controller.updateDraft("my draft");
    current = document("v2");
    assert.equal(await controller.flushSave(), false);
    assert.deepEqual(controller.getState().conflict, { kind: "modified", source: "optimistic", path: "note.md" });

    // Explicit keep-mine encounters v3 on disk and must re-prompt conflict, preserving draft.
    await controller.resolveConflictKeepMine();
    assert.deepEqual(controller.getState().conflict, { kind: "modified", source: "optimistic", path: "note.md" });
    assert.equal(controller.getState().draftContent, "my draft");
    assert.equal(current.content, "v3");
  } finally {
    controller.dispose();
  }
});

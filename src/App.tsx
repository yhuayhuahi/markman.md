import { useRef, useState } from "react";
import { BacklinksPanel } from "./components/backlinks/BacklinksPanel.tsx";
import { EditorView, type EditorViewHandle } from "./components/editor/EditorView.tsx";
import { Sidebar } from "./components/sidebar/Sidebar.tsx";
import type { NoteDocument } from "./types/contracts.ts";
import "./app.css";

export function App() {
  const editor = useRef<EditorViewHandle>(null);
  const [vaultSession, setVaultSession] = useState(0);
  const [selection, setSelection] = useState<{ path: string; section?: string } | null>(null);
  const [tabs, setTabs] = useState<string[]>([]);
  const [document, setDocument] = useState<NoteDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const activePath = selection?.path ?? null;
  const activeDocument = document?.path === activePath ? document : null;

  function selectNote(path: string, section?: string) {
    setTabs((current) => current.includes(path) ? current : [...current, path]);
    setSelection({ path, section });
  }

  function closeNote(path: string) {
    setTabs((current) => current.filter((tab) => tab !== path));
    setSelection((current) => current?.path === path ? null : current);
  }

  function renameNote(oldPath: string, newPath: string) {
    setTabs((current) => Array.from(new Set(current.map(
      (tab) => tab === oldPath ? newPath : tab,
    ))));
    setSelection((current) => current?.path === oldPath ? { path: newPath } : current);
  }

  function openVault() {
    setSelection(null);
    setDocument(null);
    setTabs([]);
    setVaultSession((current) => current + 1);
  }

  return (
    <main className="mm-app">
      <Sidebar
        activePath={activePath}
        onSelectNote={selectNote}
        onVaultOpened={openVault}
        onNoteRenamed={renameNote}
        onNoteDeleted={closeNote}
        onBusyChange={setBusy}
        beforeVaultMutation={(path) => editor.current?.prepareVaultMutation(path) ?? Promise.resolve(true)}
      />
      <EditorView
        key={vaultSession}
        ref={editor}
        notePath={activePath}
        targetSection={selection?.section}
        openTabs={tabs}
        onSelectTab={selectNote}
        onCloseTab={closeNote}
        onNavigate={selectNote}
        onDocumentChange={setDocument}
        onActivePathChange={(path) => {
          if (activePath !== null) renameNote(activePath, path);
          else selectNote(path);
        }}
        onNoteClosed={closeNote}
        vaultMutationPending={busy}
      />
      <BacklinksPanel
        activePath={activePath}
        backlinks={activeDocument?.backlinks ?? []}
        brokenLinks={activeDocument?.broken_links ?? []}
        onSelectNote={selectNote}
      />
    </main>
  );
}

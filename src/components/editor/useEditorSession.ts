import { useEffect, useRef, useState } from "react";
import { ipcClient, type VaultIpcClient } from "../../services/ipc.ts";
import type { NoteDocument } from "../../types/contracts.ts";
import {
  EditorSessionController,
  type EditorSessionState,
  type EditorViewMode,
} from "./editorSession.ts";

export interface UseEditorSessionParams {
  notePath: string | null;
  targetSection?: string | null;
  defaultViewMode?: EditorViewMode;
  ipc?: VaultIpcClient;
  onDocumentChange?: (doc: NoteDocument | null) => void;
  onDraftChange?: (draft: string, activePath: string | null) => void;
  onActivePathChange?: (newPath: string) => void;
  onNoteClosed?: (closedPath: string) => void;
}

export function useEditorSession(params: UseEditorSessionParams): {
  state: EditorSessionState;
  controller: EditorSessionController;
} {
  const ipc = params.ipc ?? ipcClient;
  const controllerRef = useRef<EditorSessionController | null>(null);

  if (controllerRef.current === null) {
    controllerRef.current = new EditorSessionController({
      ipc,
      defaultViewMode: params.defaultViewMode,
      callbacks: {
        onDocumentChange: params.onDocumentChange,
        onDraftChange: params.onDraftChange,
        onActivePathChange: params.onActivePathChange,
        onNoteClosed: params.onNoteClosed,
      },
    });
  }

  const controller = controllerRef.current;
  const [state, setState] = useState<EditorSessionState>(() => controller.getState());

  useEffect(() => {
    controller.setCallbacks({
      onDocumentChange: params.onDocumentChange,
      onDraftChange: params.onDraftChange,
      onActivePathChange: params.onActivePathChange,
      onNoteClosed: params.onNoteClosed,
    });
  }, [
    controller,
    params.onDocumentChange,
    params.onDraftChange,
    params.onActivePathChange,
    params.onNoteClosed,
  ]);

  useEffect(() => {
    controller.activate();
    setState(controller.getState());
    const unsubscribeState = controller.subscribe(setState);
    let active = true;
    let unsubscribeVault: (() => void) | null = null;

    void ipc
      .subscribeVaultChanged((event) => {
        if (!active) return;
        void controller.handleVaultChanged(event);
      })
      .then((unsub) => {
        if (!active) {
          unsub();
          return;
        }
        unsubscribeVault = unsub;
      })
      .catch((error) => {
        if (active) console.error("No se pudo escuchar los cambios de la bóveda", error);
      });

    return () => {
      active = false;
      unsubscribeState();
      unsubscribeVault?.();
      controller.dispose();
    };
  }, [controller, ipc]);

  useEffect(() => {
    void controller.openNote(params.notePath, params.targetSection ?? null);
  }, [controller, params.notePath, params.targetSection]);

  return { state, controller };
}

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { EditorViewMode } from "./editorSession.ts";
import { createBaseEditorExtensions, getModeExtension } from "./cmExtensions.ts";

export interface MarkdownCodeMirrorHandle {
  scrollToLine(line: number): void;
  focus(): void;
}

export interface MarkdownCodeMirrorProps {
  ref?: Ref<MarkdownCodeMirrorHandle>;
  value: string;
  mode: Extract<EditorViewMode, "live" | "source">;
  disabled?: boolean;
  vaultNotePaths?: readonly string[];
  onChange: (nextValue: string) => void;
}

export function MarkdownCodeMirror({
  ref,
  value,
  mode,
  disabled = false,
  vaultNotePaths = [],
  onChange,
}: MarkdownCodeMirrorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const modeCompartmentRef = useRef(new Compartment());
  const editableCompartmentRef = useRef(new Compartment());
  const onChangeRef = useRef(onChange);
  const vaultPathsRef = useRef<readonly string[]>(vaultNotePaths);
  const lastEmittedValueRef = useRef<string>(value);

  onChangeRef.current = onChange;
  vaultPathsRef.current = vaultNotePaths;

  useImperativeHandle(
    ref,
    () => ({
      scrollToLine(lineNumber: number) {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
        const line = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: line.from },
          effects: EditorView.scrollIntoView(line.from, { y: "start" }),
        });
        view.focus();
      },
      focus() {
        viewRef.current?.focus();
      },
    }),
    [],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const state = EditorState.create({
      doc: value,
      extensions: [
        ...createBaseEditorExtensions(() => vaultPathsRef.current),
        modeCompartmentRef.current.of(getModeExtension(mode)),
        editableCompartmentRef.current.of(EditorView.editable.of(!disabled)),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            const next = update.state.doc.toString();
            lastEmittedValueRef.current = next;
            onChangeRef.current(next);
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    lastEmittedValueRef.current = value;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Mount once per component lifecycle; dynamic updates happen via compartments/transactions.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync mode compartment (live <-> source) preserving cursor/focus/draft.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: modeCompartmentRef.current.reconfigure(getModeExtension(mode)),
    });
  }, [mode]);

  // Sync disabled/editable state.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: editableCompartmentRef.current.reconfigure(EditorView.editable.of(!disabled)),
    });
  }, [disabled]);

  // Sync external document reloads/resets without clobbering active typing.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (value !== current && value !== lastEmittedValueRef.current) {
      lastEmittedValueRef.current = value;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  return (
    <div
      ref={hostRef}
      className={`mm-cm-host${mode === "source" ? " mm-cm-host--source" : ""}`}
      data-testid="markdown-codemirror"
      data-cm-mode={mode}
    />
  );
}

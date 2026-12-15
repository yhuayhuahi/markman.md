import {
  isVaultError,
  type ExternalChangeEvent,
  type NoteDocument,
  type VaultError,
} from "../../types/contracts.ts";
import type { VaultIpcClient } from "../../services/ipc.ts";

export type EditorViewMode = "edit" | "preview" | "split";

export type SaveStatus =
  | { kind: "idle" }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "saved"; savedAt: number }
  | { kind: "error"; error: VaultError; failedAction: "load" | "save" | "recreate" };

export type ExternalConflict =
  | { kind: "modified"; path: string }
  | { kind: "renamed"; oldPath: string; newPath: string }
  | { kind: "deleted"; path: string };

export type ExternalNotice =
  | { kind: "deleted_clean"; path: string }
  | { kind: "broken_link"; target: string };

export interface EditorSessionState {
  activePath: string | null;
  note: NoteDocument | null;
  draftContent: string;
  lastSavedContent: string;
  previewHtml: string;
  viewMode: EditorViewMode;
  editVersion: number;
  savedVersion: number;
  previewVersion: number;
  sessionEpoch: number;
  saveStatus: SaveStatus;
  conflict: ExternalConflict | null;
  notice: ExternalNotice | null;
  pendingSection: string | null;
  isLoading: boolean;
}

export interface EditorSessionCallbacks {
  onDocumentChange?: (doc: NoteDocument | null) => void;
  onActivePathChange?: (newPath: string) => void;
  onNoteClosed?: (closedPath: string) => void;
}

export interface EditorSessionOptions {
  ipc: VaultIpcClient;
  defaultViewMode?: EditorViewMode;
  previewDebounceMs?: number;
  saveDebounceMs?: number;
  now?: () => number;
  callbacks?: EditorSessionCallbacks;
}

export const DEFAULT_PREVIEW_DEBOUNCE_MS = 120;
export const DEFAULT_SAVE_DEBOUNCE_MS = 500;

function toVaultError(err: unknown): VaultError {
  if (isVaultError(err)) {
    return err;
  }
  return {
    code: "IoError",
    message: err instanceof Error ? err.message : String(err),
  };
}

export function createInitialSessionState(
  defaultViewMode: EditorViewMode = "split",
): EditorSessionState {
  return {
    activePath: null,
    note: null,
    draftContent: "",
    lastSavedContent: "",
    previewHtml: "",
    viewMode: defaultViewMode,
    editVersion: 0,
    savedVersion: 0,
    previewVersion: 0,
    sessionEpoch: 0,
    saveStatus: { kind: "idle" },
    conflict: null,
    notice: null,
    pendingSection: null,
    isLoading: false,
  };
}

/**
 * Pure session state machine and timer coordinator for the active note editor.
 * Encapsulates dual-speed debounce (preview + autosave), stale-response guards,
 * FR-008 outgoing-note flush, and ExternalChangeEvent handling.
 */
export class EditorSessionController {
  private state: EditorSessionState;
  private readonly ipc: VaultIpcClient;
  private readonly previewDebounceMs: number;
  private readonly saveDebounceMs: number;
  private readonly now: () => number;
  private callbacks: EditorSessionCallbacks;
  private listeners = new Set<(state: EditorSessionState) => void>();
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private reloadRequest = 0;
  private pendingSave: Promise<boolean> | null = null;

  constructor(options: EditorSessionOptions) {
    this.ipc = options.ipc;
    this.previewDebounceMs = options.previewDebounceMs ?? DEFAULT_PREVIEW_DEBOUNCE_MS;
    this.saveDebounceMs = options.saveDebounceMs ?? DEFAULT_SAVE_DEBOUNCE_MS;
    this.now = options.now ?? (() => Date.now());
    this.callbacks = options.callbacks ?? {};
    this.state = createInitialSessionState(options.defaultViewMode ?? "split");
  }

  getState(): EditorSessionState {
    return this.state;
  }

  isDirty(): boolean {
    return this.state.draftContent !== this.state.lastSavedContent;
  }

  setCallbacks(callbacks: EditorSessionCallbacks): void {
    this.callbacks = callbacks;
  }

  subscribe(listener: (state: EditorSessionState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  activate(): void {
    this.disposed = false;
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimers();
    this.listeners.clear();
  }

  private emit(): void {
    if (this.disposed) return;
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private setState(patch: Partial<EditorSessionState>): void {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  private clearTimers(): void {
    if (this.previewTimer !== null) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }

  private clearSaveTimer(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }

  /**
   * Opens or switches to `nextPath`. If the current note has unsaved changes
   * (and no blocking conflict), flushes `guardar_nota` first per FR-008.
   * Returns `true` if navigation/load proceeded, `false` if aborted by VaultError.
   */
  async openNote(nextPath: string | null, section: string | null = null): Promise<boolean> {
    if (nextPath === this.state.activePath) {
      if (section !== null && section !== this.state.pendingSection) {
        this.setState({ pendingSection: section });
      }
      return true;
    }

    if (this.state.activePath !== null) {
      const currentPath = this.state.activePath;
      const flushed = await this.flushBeforeNavigate();
      if (!flushed) {
        this.callbacks.onActivePathChange?.(currentPath);
        return false;
      }
    }

    this.clearTimers();
    const nextEpoch = this.state.sessionEpoch + 1;

    if (nextPath === null) {
      this.setState({
        activePath: null,
        note: null,
        draftContent: "",
        lastSavedContent: "",
        previewHtml: "",
        editVersion: 0,
        savedVersion: 0,
        previewVersion: 0,
        sessionEpoch: nextEpoch,
        saveStatus: { kind: "idle" },
        conflict: null,
        pendingSection: null,
        isLoading: false,
      });
      this.callbacks.onDocumentChange?.(null);
      return true;
    }

    this.setState({
      activePath: nextPath,
      note: null,
      draftContent: "",
      lastSavedContent: "",
      previewHtml: "",
      editVersion: 0,
      savedVersion: 0,
      previewVersion: 0,
      sessionEpoch: nextEpoch,
      saveStatus: { kind: "idle" },
      conflict: null,
      notice: null,
      pendingSection: section,
      isLoading: true,
    });

    try {
      const doc = await this.ipc.leer_nota(nextPath);
      if (this.disposed || this.state.sessionEpoch !== nextEpoch) {
        return false;
      }
      this.setState({
        activePath: doc.path,
        note: doc,
        draftContent: doc.content,
        lastSavedContent: doc.content,
        previewHtml: doc.html,
        editVersion: 0,
        savedVersion: 0,
        previewVersion: 0,
        saveStatus: { kind: "saved", savedAt: this.now() },
        isLoading: false,
      });
      this.callbacks.onDocumentChange?.(doc);
      return true;
    } catch (err) {
      if (this.disposed || this.state.sessionEpoch !== nextEpoch) {
        return false;
      }
      this.setState({
        saveStatus: {
          kind: "error",
          error: toVaultError(err),
          failedAction: "load",
        },
        isLoading: false,
      });
      return false;
    }
  }

  /**
   * Flushes any pending save on the current note before an internal navigation
   * (FR-008). Returns `true` when safe to navigate, `false` if save failed.
   */
  async flushBeforeNavigate(): Promise<boolean> {
    if (this.state.activePath === null) return true;
    if (this.state.conflict !== null) return false;
    if (!this.isDirty() && this.pendingSave === null) return true;
    return this.flushSave();
  }

  setViewMode(mode: EditorViewMode): void {
    if (this.state.viewMode === mode) return;
    const prevMode = this.state.viewMode;
    this.setState({ viewMode: mode });

    // FR-003: ensure HTML preview is up-to-date when entering preview or split from edit.
    if (
      prevMode === "edit" &&
      (mode === "preview" || mode === "split") &&
      this.state.activePath !== null &&
      this.state.previewVersion < this.state.editVersion
    ) {
      void this.refreshPreviewNow();
    }
  }

  updateDraft(nextContent: string): void {
    if (this.state.activePath === null) return;
    if (nextContent === this.state.draftContent) return;

    const nextVer = this.state.editVersion + 1;
    const isNowDirty = nextContent !== this.state.lastSavedContent;

    this.setState({
      draftContent: nextContent,
      editVersion: nextVer,
      saveStatus: isNowDirty ? { kind: "dirty" } : { kind: "saved", savedAt: this.now() },
    });

    if (this.state.viewMode === "split") {
      this.schedulePreview();
    }

    if (this.state.conflict === null && isNowDirty) {
      this.scheduleSave();
    } else if (!isNowDirty) {
      this.clearSaveTimer();
    }
  }

  private schedulePreview(): void {
    if (this.previewTimer !== null) {
      clearTimeout(this.previewTimer);
    }
    this.previewTimer = setTimeout(() => {
      this.previewTimer = null;
      void this.refreshPreviewNow();
    }, this.previewDebounceMs);
  }

  private scheduleSave(): void {
    this.clearSaveTimer();
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flushSave();
    }, this.saveDebounceMs);
  }

  async refreshPreviewNow(): Promise<void> {
    if (this.disposed || this.state.activePath === null) return;
    const reqEpoch = this.state.sessionEpoch;
    const reqVer = this.state.editVersion;
    const reqContent = this.state.draftContent;

    try {
      const html = await this.ipc.previsualizar_md(reqContent);
      if (this.disposed || this.state.sessionEpoch !== reqEpoch) return;
      if (reqVer < this.state.previewVersion) return;

      this.setState({
        previewHtml: html,
        previewVersion: reqVer,
      });
    } catch {
      // Preview errors are non-fatal; autosave reports persistence errors cleanly.
    }
  }

  async flushSave(): Promise<boolean> {
    this.clearSaveTimer();
    const epoch = this.state.sessionEpoch;
    while (this.pendingSave !== null) {
      if (!(await this.pendingSave) || this.state.sessionEpoch !== epoch) return false;
    }
    if (this.state.conflict) return false;
    if (!this.isDirty()) return true;
    const save = this.persistDraft();
    this.pendingSave = save;
    try {
      return await save;
    } finally {
      this.pendingSave = null;
    }
  }

  private async persistDraft(): Promise<boolean> {
    if (this.disposed || this.state.activePath === null) return false;

    const targetPath = this.state.activePath;
    const reqEpoch = this.state.sessionEpoch;
    const reqVer = this.state.editVersion;
    const reqContent = this.state.draftContent;
    const revision = this.state.note?.revision;
    if (revision === undefined) return false;

    this.setState({ saveStatus: { kind: "saving" } });

    try {
      const doc = await this.ipc.guardar_nota(targetPath, reqContent, revision);
      if (this.disposed || this.state.sessionEpoch !== reqEpoch) {
        return false;
      }

      const newerDraftExists = reqVer < this.state.editVersion;
      const nextLastSaved = reqVer >= this.state.savedVersion ? reqContent : this.state.lastSavedContent;
      const nextSavedVer = Math.max(this.state.savedVersion, reqVer);
      const shouldUpdatePreview = reqVer > this.state.previewVersion;

      this.setState({
        note: doc,
        lastSavedContent: nextLastSaved,
        savedVersion: nextSavedVer,
        previewHtml: shouldUpdatePreview ? doc.html : this.state.previewHtml,
        previewVersion: shouldUpdatePreview ? reqVer : this.state.previewVersion,
        saveStatus: newerDraftExists
          ? { kind: "dirty" }
          : { kind: "saved", savedAt: this.now() },
      });
      this.callbacks.onDocumentChange?.(doc);
      return true;
    } catch (err) {
      if (this.disposed || this.state.sessionEpoch !== reqEpoch) {
        return false;
      }
      const error = toVaultError(err);
      if (error.code === "Conflict") {
        this.clearSaveTimer();
        this.setState({ conflict: { kind: "modified", path: targetPath } });
      }
      this.setState({
        saveStatus: {
          kind: "error",
          error,
          failedAction: "save",
        },
      });
      return false;
    }
  }

  async retryFailedAction(): Promise<void> {
    if (this.state.saveStatus.kind !== "error") return;
    const action = this.state.saveStatus.failedAction;
    if (action === "load") {
      const target = this.state.activePath;
      if (target !== null) {
        await this.reloadCurrentNote(target);
      }
      return;
    }
    if (action === "recreate") {
      await this.recreateDeletedNote();
      return;
    }
    await this.flushSave();
  }

  discardLocalChanges(): void {
    if (this.state.activePath === null) return;
    this.clearTimers();
    const cleanContent = this.state.lastSavedContent;
    const nextVer = this.state.editVersion + 1;
    this.setState({
      draftContent: cleanContent,
      previewHtml: this.state.note?.html ?? this.state.previewHtml,
      editVersion: nextVer,
      savedVersion: nextVer,
      previewVersion: nextVer,
      saveStatus: { kind: "saved", savedAt: this.now() },
      conflict: null,
    });
  }

  showBrokenLinkNotice(target: string): void {
    this.setState({ notice: { kind: "broken_link", target } });
  }

  dismissNotice(): void {
    if (this.state.notice === null) return;
    this.setState({ notice: null });
  }

  clearPendingSection(): void {
    if (this.state.pendingSection === null) return;
    this.setState({ pendingSection: null });
  }

  /**
   * Handles ExternalChangeEvent notifications from `vault-changed` (FR-011).
   */
  async handleVaultChanged(event: ExternalChangeEvent): Promise<void> {
    if (this.disposed || this.state.activePath === null) return;
    const active = this.state.activePath;

    if (event.kind === "Modified" && event.path === active) {
      await this.handleActiveOverwrite(active);
      return;
    }

    if (event.kind === "Created" && event.path === active) {
      await this.handleActiveOverwrite(active);
      return;
    }

    if (event.kind === "Renamed") {
      if (event.old_path === active) {
        if (!this.isDirty()) {
          this.setState({ activePath: event.new_path });
          this.callbacks.onActivePathChange?.(event.new_path);
          await this.reloadCurrentNote(event.new_path);
        } else {
          this.clearSaveTimer();
          this.setState({
            activePath: event.new_path,
            conflict: {
              kind: "renamed",
              oldPath: event.old_path,
              newPath: event.new_path,
            },
          });
          this.callbacks.onActivePathChange?.(event.new_path);
        }
        return;
      }

      if (event.new_path === active) {
        await this.handleActiveOverwrite(active);
        return;
      }
    }

    if (event.kind === "Deleted" && event.path === active) {
      if (!this.isDirty()) {
        this.clearTimers();
        const nextEpoch = this.state.sessionEpoch + 1;
        this.setState({
          activePath: null,
          note: null,
          draftContent: "",
          lastSavedContent: "",
          previewHtml: "",
          editVersion: 0,
          savedVersion: 0,
          previewVersion: 0,
          sessionEpoch: nextEpoch,
          saveStatus: { kind: "idle" },
          conflict: null,
          notice: { kind: "deleted_clean", path: active },
          pendingSection: null,
          isLoading: false,
        });
        this.callbacks.onNoteClosed?.(active);
        this.callbacks.onDocumentChange?.(null);
      } else {
        this.clearSaveTimer();
        this.setState({
          conflict: { kind: "deleted", path: active },
        });
      }
      return;
    }

    // Event for another note: silently refresh relationships for activePath.
    await this.refreshRelationshipsOnly(active);
  }

  private async handleActiveOverwrite(path: string): Promise<void> {
    if (!this.isDirty()) {
      await this.reloadCurrentNote(path);
    } else {
      this.clearSaveTimer();
      this.setState({
        conflict: { kind: "modified", path },
      });
    }
  }

  private async reloadCurrentNote(path: string): Promise<void> {
    this.clearTimers();
    const request = ++this.reloadRequest;
    const { sessionEpoch, editVersion, savedVersion, conflict } = this.state;
    const isCurrent = () =>
      !this.disposed &&
      this.reloadRequest === request &&
      this.state.sessionEpoch === sessionEpoch &&
      this.state.activePath === path &&
      this.state.conflict === conflict;

    try {
      const doc = await this.ipc.leer_nota(path);
      if (!isCurrent()) return;
      if (this.state.editVersion !== editVersion || this.state.savedVersion !== savedVersion) {
        if (this.isDirty()) {
          this.clearSaveTimer();
          if (!conflict) this.setState({ conflict: { kind: "modified", path } });
        }
        return;
      }
      const nextVer = this.state.editVersion + 1;
      this.setState({
        activePath: doc.path,
        note: doc,
        draftContent: doc.content,
        lastSavedContent: doc.content,
        previewHtml: doc.html,
        editVersion: nextVer,
        savedVersion: nextVer,
        previewVersion: nextVer,
        saveStatus: { kind: "saved", savedAt: this.now() },
        conflict: null,
        isLoading: false,
      });
      this.callbacks.onDocumentChange?.(doc);
    } catch (err) {
      if (!isCurrent() || this.state.editVersion !== editVersion || this.state.savedVersion !== savedVersion) return;
      this.setState({
        saveStatus: {
          kind: "error",
          error: toVaultError(err),
          failedAction: "load",
        },
        isLoading: false,
      });
    }
  }

  private async refreshRelationshipsOnly(activePath: string): Promise<void> {
    const reqEpoch = this.state.sessionEpoch;
    try {
      const doc = await this.ipc.leer_nota(activePath);
      if (this.disposed || this.state.sessionEpoch !== reqEpoch || !this.state.note) {
        return;
      }
      const updatedNote: NoteDocument = {
        ...this.state.note,
        backlinks: doc.backlinks,
        broken_links: doc.broken_links,
      };
      this.setState({ note: updatedNote });
      this.callbacks.onDocumentChange?.(updatedNote);
    } catch {
      // Silent background relationship refresh ignores transient errors.
    }
  }

  async resolveConflictReload(): Promise<void> {
    if (!this.state.conflict) return;
    const target =
      this.state.conflict.kind === "renamed"
        ? this.state.conflict.newPath
        : this.state.conflict.path;
    await this.reloadCurrentNote(target);
  }

  async resolveConflictKeepMine(): Promise<void> {
    if (!this.state.conflict) return;
    if (this.state.conflict.kind === "deleted") {
      await this.recreateDeletedNote();
      return;
    }
    const conflict = this.state.conflict;
    const path = conflict.kind === "renamed" ? conflict.newPath : conflict.path;
    try {
      const latest = await this.ipc.leer_nota(path);
      if (this.state.conflict !== conflict || this.state.activePath !== path) return;
      this.setState({ conflict: null, note: latest, lastSavedContent: latest.content });
      if (this.isDirty()) {
        await this.flushSave();
      } else {
        await this.reloadCurrentNote(path);
      }
    } catch (error) {
      if (this.state.conflict !== conflict) return;
      this.setState({ saveStatus: { kind: "error", error: toVaultError(error), failedAction: "save" } });
    }
  }

  async recreateDeletedNote(): Promise<void> {
    if (this.state.activePath === null) return;
    this.clearSaveTimer();
    const targetPath = this.state.activePath;
    const reqEpoch = this.state.sessionEpoch;
    const reqVer = this.state.editVersion;
    const reqContent = this.state.draftContent;

    this.setState({ saveStatus: { kind: "saving" } });

    try {
      const doc = await this.ipc.crear_nota(targetPath, reqContent);
      if (this.disposed || this.state.sessionEpoch !== reqEpoch) return;

      const newerDraftExists = reqVer < this.state.editVersion;
      this.setState({
        note: doc,
        lastSavedContent: reqContent,
        savedVersion: Math.max(this.state.savedVersion, reqVer),
        previewHtml: doc.html,
        previewVersion: Math.max(this.state.previewVersion, reqVer),
        conflict: null,
        saveStatus: newerDraftExists
          ? { kind: "dirty" }
          : { kind: "saved", savedAt: this.now() },
      });
      this.callbacks.onDocumentChange?.(doc);
    } catch (err) {
      if (this.disposed || this.state.sessionEpoch !== reqEpoch) return;
      this.setState({
        saveStatus: {
          kind: "error",
          error: toVaultError(err),
          failedAction: "recreate",
        },
      });
    }
  }

  discardDeletedAndClose(): void {
    const closedPath = this.state.activePath;
    this.clearTimers();
    const nextEpoch = this.state.sessionEpoch + 1;
    this.setState({
      activePath: null,
      note: null,
      draftContent: "",
      lastSavedContent: "",
      previewHtml: "",
      editVersion: 0,
      savedVersion: 0,
      previewVersion: 0,
      sessionEpoch: nextEpoch,
      saveStatus: { kind: "idle" },
      conflict: null,
      notice: null,
      pendingSection: null,
      isLoading: false,
    });
    if (closedPath !== null) {
      this.callbacks.onNoteClosed?.(closedPath);
    }
    this.callbacks.onDocumentChange?.(null);
  }
}

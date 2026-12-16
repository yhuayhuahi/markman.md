import type { CollapsedPanels, LayoutWidths, NoteDocument } from "../../types/contracts.ts";
import { isInsideFolder, remapFolderPath } from "./sidebarModel.ts";

export type ShellSpecialView = "__settings__" | "__graph__";

export const MIN_SIDE_WIDTH = 15;
export const MAX_SIDE_WIDTH = 40;
export const MIN_CENTER_WIDTH = 25;

export const DEFAULT_LAYOUT_WIDTHS: LayoutWidths = {
  left: 25,
  center: 50,
  right: 25,
};

export const DEFAULT_COLLAPSED_PANELS: CollapsedPanels = {
  left: false,
  right: false,
};

export type PaneId = "primary" | "secondary";

export interface PaneSelection {
  path: string;
  section?: string;
}

export interface PaneState {
  tabs: string[];
  selection: PaneSelection | null;
  document: NoteDocument | null;
  draft: string;
}

export interface ShellLayoutSnapshot {
  layoutWidths: LayoutWidths;
  collapsedPanels: CollapsedPanels;
  splitOpen: boolean;
  activePane: PaneId;
  specialView: ShellSpecialView | null;
}

export function createEmptyPaneState(): PaneState {
  return { tabs: [], selection: null, document: null, draft: "" };
}

function roundPct(value: number): number {
  return Math.round(value);
}

function clampSide(value: number): number {
  if (!Number.isFinite(value)) return 25;
  return Math.min(MAX_SIDE_WIDTH, Math.max(MIN_SIDE_WIDTH, roundPct(value)));
}

/** Clamps sidebars to integer 15%..40% and guarantees center >= 25% with sum === 100. */
export function clampLayoutWidths(widths: LayoutWidths): LayoutWidths {
  let left = clampSide(widths.left);
  let right = clampSide(widths.right);
  const maxCombined = 100 - MIN_CENTER_WIDTH;
  if (left + right > maxCombined) {
    const excess = left + right - maxCombined;
    const takeLeft = Math.min(left - MIN_SIDE_WIDTH, Math.floor(excess / 2));
    left = roundPct(left - takeLeft);
    right = roundPct(Math.max(MIN_SIDE_WIDTH, right - (excess - takeLeft)));
    if (left + right > maxCombined) {
      left = roundPct(maxCombined - right);
    }
  }
  const center = roundPct(100 - left - right);
  return { left, center, right };
}

/** Updates left panel width while keeping right fixed and center >= 25%. */
export function resizeLeftDivider(widths: LayoutWidths, nextLeft: number): LayoutWidths {
  const right = clampSide(widths.right);
  const maxLeft = Math.min(MAX_SIDE_WIDTH, 100 - MIN_CENTER_WIDTH - right);
  const left = Math.min(maxLeft, Math.max(MIN_SIDE_WIDTH, roundPct(nextLeft)));
  return { left, center: roundPct(100 - left - right), right };
}

/** Updates right panel width while keeping left fixed and center >= 25%. */
export function resizeRightDivider(widths: LayoutWidths, nextRight: number): LayoutWidths {
  const left = clampSide(widths.left);
  const maxRight = Math.min(MAX_SIDE_WIDTH, 100 - MIN_CENTER_WIDTH - left);
  const right = Math.min(maxRight, Math.max(MIN_SIDE_WIDTH, roundPct(nextRight)));
  return { left, center: roundPct(100 - left - right), right };
}

export function openNoteInPane(pane: PaneState, path: string, section?: string): PaneState {
  const tabs = pane.tabs.includes(path) ? pane.tabs : [...pane.tabs, path];
  return { ...pane, tabs, selection: { path, section } };
}

export function closeTabInPane(pane: PaneState, path: string): PaneState {
  const tabs = pane.tabs.filter((t) => t !== path);
  if (pane.selection?.path !== path) return { ...pane, tabs };
  const nextPath = tabs.at(-1) ?? null;
  return {
    tabs,
    selection: nextPath ? { path: nextPath } : null,
    document: null,
    draft: "",
  };
}

export function renameNoteInPane(pane: PaneState, oldPath: string, newPath: string): PaneState {
  const tabs = pane.tabs.map((t) => (t === oldPath ? newPath : t));
  const selection =
    pane.selection?.path === oldPath ? { ...pane.selection, path: newPath } : pane.selection;
  const document =
    pane.document?.path === oldPath ? { ...pane.document, path: newPath } : pane.document;
  return { ...pane, tabs, selection, document };
}

export function deleteNoteInPane(pane: PaneState, deletedPath: string): PaneState {
  return closeTabInPane(pane, deletedPath);
}

/** Follows the notes of a renamed folder: open tabs, selection and document move with it. */
export function renameFolderInPane(pane: PaneState, oldFolder: string, newFolder: string): PaneState {
  const move = (path: string) => remapFolderPath(path, oldFolder, newFolder);
  return {
    ...pane,
    tabs: pane.tabs.map(move),
    selection: pane.selection ? { ...pane.selection, path: move(pane.selection.path) } : null,
    document: pane.document ? { ...pane.document, path: move(pane.document.path) } : null,
  };
}

/** Closes every tab that lived inside a deleted folder. */
export function deleteFolderInPane(pane: PaneState, folder: string): PaneState {
  return pane.tabs
    .filter((tab) => isInsideFolder(tab, folder))
    .reduce((current, tab) => closeTabInPane(current, tab), pane);
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Builds a self-contained HTML5 export document using sanitized preview HTML. */
export function buildExportHtmlDocument(title: string, bodyHtml: string): string {
  const safeTitle = escapeHtml(title || "Nota");
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.65; max-width: 780px; margin: 2rem auto; padding: 0 1.25rem; color: #1e293b; background: #ffffff; }
    pre { background: #f8fafc; padding: 0.9rem 1rem; border-radius: 8px; overflow-x: auto; }
    code { font-family: ui-monospace, SFMono-Regular, monospace; font-size: 0.9em; }
    blockquote { border-left: 3px solid #cbd5e1; margin: 1rem 0; padding-left: 1rem; color: #475569; }
    table { border-collapse: collapse; width: 100%; margin: 1rem 0; }
    th, td { border: 1px solid #e2e8f0; padding: 0.45rem 0.7rem; text-align: left; }
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
}

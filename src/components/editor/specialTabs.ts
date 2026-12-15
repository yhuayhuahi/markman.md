export const SETTINGS_TAB_ID = "__settings__" as const;
export const GRAPH_TAB_ID = "__graph__" as const;

export type SpecialTabId = typeof SETTINGS_TAB_ID | typeof GRAPH_TAB_ID;

export function isSpecialTab(path: string | null | undefined): path is SpecialTabId {
  return path === SETTINGS_TAB_ID || path === GRAPH_TAB_ID;
}

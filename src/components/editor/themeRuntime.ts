import type { ThemeDefinition, VaultConfig } from "../../types/contracts.ts";

const DEFAULT_STRONG_COLOR = "inherit";
const DEFAULT_EM_COLOR = "inherit";

export interface ThemeCssStyleTarget {
  style: {
    setProperty(name: string, value: string): void;
    removeProperty(name: string): string;
  };
  dataset?: Record<string, string | undefined>;
}

const PRESET_TOKEN_MAP: Record<string, readonly string[]> = {
  "--bg-primary": ["--mm-bg-base", "--mm-bg-editor"],
  "--bg-secondary": ["--mm-bg-panel"],
  "--bg-tertiary": ["--mm-bg-elevated"],
  "--text-primary": ["--mm-text-primary"],
  "--text-secondary": ["--mm-text-secondary"],
  "--text-muted": ["--mm-text-muted"],
  "--accent": ["--mm-accent", "--mm-accent-primary", "--mm-accent-link"],
  "--border": ["--mm-border"],
  "--code-bg": ["--mm-code-bg", "--mm-md-code-bg"],
  "--broken-link": ["--mm-status-error"],
  "--md-strong-color": ["--mm-md-strong-color"],
  "--md-em-color": ["--mm-md-em-color"],
  "--md-heading-color": [
    "--mm-accent-heading",
    "--mm-md-h1-color",
    "--mm-md-h2-color",
    "--mm-md-h3-color",
  ],
  "--md-code-color": ["--mm-md-code-color"],
  "--md-blockquote-color": ["--mm-md-blockquote-color"],
  "--md-link-color": ["--mm-md-link-color", "--mm-accent-link"],
};

/**
 * Applies `VaultConfig` typography (`--mm-font-family`, `--mm-font-size`) and
 * the selected `ThemeDefinition` tokens (both `--mm-*` and semantic `--bg-*` /
 * `--text-*` / `--md-*` preset tokens) onto `:root` (or a given style target).
 */
export function applyThemeAndConfig(
  config: VaultConfig,
  themes: ThemeDefinition[],
  target?: ThemeCssStyleTarget | null,
): void {
  const root =
    target ??
    (typeof document !== "undefined" ? document.documentElement : null);
  if (!root) return;

  const activeTheme =
    themes.find((theme) => theme.id === config.theme_id) ?? themes[0] ?? null;

  // Reset neutral defaults first so switching from a colorized theme back to
  // a neutral theme (e.g. Gemini Dark/Light) does not leak stale overrides.
  root.style.setProperty("--mm-md-strong-color", DEFAULT_STRONG_COLOR);
  root.style.setProperty("--mm-md-em-color", DEFAULT_EM_COLOR);

  if (activeTheme) {
    if (root.dataset) {
      root.dataset.themeMode = activeTheme.mode;
    }
    for (const [token, value] of Object.entries(activeTheme.tokens)) {
      if (typeof value !== "string") continue;
      const mappedTargets = PRESET_TOKEN_MAP[token];
      if (mappedTargets) {
        for (const cssVar of mappedTargets) {
          root.style.setProperty(cssVar, value);
        }
      }
      if (token.startsWith("--mm-")) {
        root.style.setProperty(token, value);
      }
    }
  }

  if (config.font_family && config.font_family.trim().length > 0) {
    root.style.setProperty("--mm-font-family", config.font_family);
  }
  if (Number.isFinite(config.font_size) && config.font_size > 0) {
    root.style.setProperty("--mm-font-size", `${config.font_size}px`);
  }
}

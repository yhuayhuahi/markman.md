import type { ThemeDefinition, VaultConfig } from "../../types/contracts.ts";

const DEFAULT_STRONG_COLOR = "inherit";
const DEFAULT_EM_COLOR = "inherit";

export interface ThemeCssStyleTarget {
  style: {
    setProperty(name: string, value: string): void;
    removeProperty(name: string): string;
  };
}

/**
 * Applies `VaultConfig` typography (`--mm-font-family`, `--mm-font-size`) and
 * the selected `ThemeDefinition` `--mm-*` tokens onto `:root` (or a given
 * style target for unit testing). Preserves neutral `inherit` for bold/italic
 * when the active theme does not explicitly override those tokens.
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
    for (const [token, value] of Object.entries(activeTheme.tokens)) {
      if (token.startsWith("--mm-") && typeof value === "string") {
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

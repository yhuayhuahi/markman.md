export type UiIconName =
  | "backlinks"
  | "outline"
  | "graph"
  | "search"
  | "settings"
  | "plus"
  | "rename"
  | "trash"
  | "folder"
  | "folder-plus"
  | "folder-open"
  | "file"
  | "vault"
  | "panel-left-close"
  | "panel-left-open"
  | "panel-right-close"
  | "panel-right-open"
  | "chevron-left"
  | "chevron-right"
  | "chevron-down";

const NERD_GLYPHS: Record<UiIconName, string> = {
  backlinks: "\udb80\udf39",       // 󰌹 nf-md-link_variant
  outline: "\udb80\ude7b",         // 󰉻 nf-md-format_list_bulleted
  graph: "\udb84\udc49",           // 󱁉 nf-md-graph_outline
  search: "\udb80\udf49",          // 󰍉 nf-md-magnify
  settings: "\udb81\udc93",        // 󰒓 nf-md-cog
  plus: "\udb81\udc15",            // 󰐕 nf-md-plus
  rename: "\udb80\udfeb",          // 󰏫 nf-md-pencil
  trash: "\udb80\uddb4",           // 󰆴 nf-md-delete_outline
  folder: "\udb80\ude4b",          // 󰉋 nf-md-folder
  "folder-plus": "\udb81\ude57",   // 󰉗 nf-md-folder_plus
  "folder-open": "\udb81\udf70",   // 󰝰 nf-md-folder_open
  file: "\udb80\ude19",            // 󰈙 nf-md-file_document_outline
  vault: "\udb80\ude56",           // 󰉖 nf-md-folder_home
  "panel-left-close": "\udb84\uddb1", // 󱚱 nf-md-dock_left
  "panel-left-open": "\udb84\uddb1",
  "panel-right-close": "\udb84\uddb2", // 󱚲 nf-md-dock_right
  "panel-right-open": "\udb84\uddb2",
  "chevron-left": "\udb80\udd41",  // 󰅁 nf-md-chevron_left
  "chevron-right": "\udb80\udd42", // 󰅂 nf-md-chevron_right
  "chevron-down": "\udb80\udd40",  // 󰅀 nf-md-chevron_down
};

const NERD_FONT_STACK = [
  '"Symbols Nerd Font Mono"',
  '"Symbols Nerd Font"',
  '"JetBrainsMono Nerd Font"',
  '"FiraCode Nerd Font"',
  '"CaskaydiaCove Nerd Font"',
  '"Hack Nerd Font"',
  '"MesloLGS Nerd Font"',
  '"Iosevka Nerd Font"',
  '"UbuntuMono Nerd Font"',
].join(", ");

let cachedNerdFontSupport: boolean | null = null;

export function hasNerdFontSupport(): boolean {
  if (cachedNerdFontSupport !== null) return cachedNerdFontSupport;
  if (typeof document === "undefined") {
    cachedNerdFontSupport = false;
    return false;
  }
  try {
    const fonts = document.fonts;
    if (fonts && typeof fonts.check === "function") {
      const families = [
        "Symbols Nerd Font Mono",
        "Symbols Nerd Font",
        "JetBrainsMono Nerd Font",
        "FiraCode Nerd Font",
        "CaskaydiaCove Nerd Font",
        "Hack Nerd Font",
        "MesloLGS Nerd Font",
        "Iosevka Nerd Font",
      ];
      if (families.some((family) => fonts.check(`14px "${family}"`))) {
        cachedNerdFontSupport = true;
        return true;
      }
    }
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const probe = NERD_GLYPHS.folder;
      ctx.font = "16px monospace";
      const fallbackWidth = ctx.measureText(probe).width;
      ctx.font = `16px ${NERD_FONT_STACK}, monospace`;
      const nerdWidth = ctx.measureText(probe).width;
      cachedNerdFontSupport = Math.abs(nerdWidth - fallbackWidth) > 0.25;
      return cachedNerdFontSupport;
    }
  } catch {
    // Fallback to SVG silently
  }
  cachedNerdFontSupport = false;
  return false;
}

function SvgFallback({ name, size }: { name: UiIconName; size: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "backlinks":
      return (
        <svg {...common}>
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );
    case "outline":
      return (
        <svg {...common}>
          <line x1="8" y1="6" x2="21" y2="6" />
          <line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" />
          <circle cx="4" cy="6" r="1" />
          <circle cx="4" cy="12" r="1" />
          <circle cx="4" cy="18" r="1" />
        </svg>
      );
    case "graph":
      return (
        <svg {...common}>
          <circle cx="6" cy="6" r="2.5" />
          <circle cx="18" cy="7" r="2.5" />
          <circle cx="12" cy="18" r="2.5" />
          <line x1="8.2" y1="7.2" x2="15.5" y2="7" />
          <line x1="7.2" y1="8.2" x2="10.8" y2="15.8" />
          <line x1="16.8" y1="9.2" x2="13.2" y2="15.8" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <line x1="20" y1="20" x2="16.2" y2="16.2" />
        </svg>
      );
    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      );
    case "rename":
      return (
        <svg {...common}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      );
    case "trash":
      return (
        <svg {...common}>
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6l-1 14H6L5 6" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
        </svg>
      );
    case "folder":
    case "folder-open":
    case "vault":
      return (
        <svg {...common}>
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        </svg>
      );
    case "folder-plus":
      return (
        <svg {...common}>
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
          <line x1="12" y1="10.5" x2="12" y2="16.5" />
          <line x1="9" y1="13.5" x2="15" y2="13.5" />
        </svg>
      );
    case "file":
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
      );
    case "panel-left-close":
    case "panel-left-open":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="9" y1="3" x2="9" y2="21" />
        </svg>
      );
    case "panel-right-close":
    case "panel-right-open":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="15" y1="3" x2="15" y2="21" />
        </svg>
      );
    case "chevron-left":
      return (
        <svg {...common}>
          <polyline points="15 18 9 12 15 6" />
        </svg>
      );
    case "chevron-right":
      return (
        <svg {...common}>
          <polyline points="9 18 15 12 9 6" />
        </svg>
      );
    case "chevron-down":
      return (
        <svg {...common}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      );
  }
}

export interface UiIconProps {
  name: UiIconName;
  size?: number;
  className?: string;
}

export function UiIcon({ name, size = 15, className }: UiIconProps) {
  if (hasNerdFontSupport()) {
    return (
      <span
        className={`mm-ui-icon mm-ui-icon--nf${className ? ` ${className}` : ""}`}
        aria-hidden="true"
        style={{
          fontFamily: NERD_FONT_STACK,
          fontSize: `${size}px`,
          lineHeight: 1,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {NERD_GLYPHS[name]}
      </span>
    );
  }
  return (
    <span
      className={`mm-ui-icon mm-ui-icon--svg${className ? ` ${className}` : ""}`}
      aria-hidden="true"
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <SvgFallback name={name} size={size} />
    </span>
  );
}

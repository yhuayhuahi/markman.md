function escapeHtmlTitle(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function toSafeFilename(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[^a-zA-Z0-9_\-\s]/g, "")
    .replace(/\s+/g, "-");
  return `${cleaned || "nota"}.html`;
}

export function buildExportHtmlDocument(
  title: string,
  sanitizedBodyHtml: string,
): string {
  const safeTitle = escapeHtmlTitle(title || "Nota");
  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <style>
    body {
      font-family: Inter, system-ui, -apple-system, sans-serif;
      max-width: 74ch;
      margin: 40px auto;
      padding: 0 20px;
      line-height: 1.65;
      color: #1f2328;
      background: #ffffff;
    }
    pre {
      background: #f6f8fa;
      border: 1px solid #d0d7de;
      border-radius: 6px;
      padding: 12px;
      overflow-x: auto;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.9em;
    }
    blockquote {
      border-left: 3px solid #0969da;
      margin: 1em 0;
      padding-left: 12px;
      color: #57606a;
    }
    table {
      border-collapse: collapse;
      width: 100%;
    }
    th, td {
      border: 1px solid #d0d7de;
      padding: 6px 10px;
    }
  </style>
</head>
<body>
${sanitizedBodyHtml}
</body>
</html>`;
}

export function exportNoteToHtml(
  title: string,
  sanitizedBodyHtml: string,
): void {
  if (typeof document === "undefined" || typeof Blob === "undefined") return;
  const fullHtml = buildExportHtmlDocument(title, sanitizedBodyHtml);
  const blob = new Blob([fullHtml], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = toSafeFilename(title);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function exportNoteToPdf(): void {
  if (typeof window !== "undefined" && typeof window.print === "function") {
    window.print();
  }
}

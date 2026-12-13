export interface BacklinkDisplayItem {
  path: string;
  title: string;
  folder: string;
}

export function toBacklinkDisplayItem(path: string): BacklinkDisplayItem {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "");
  const lastSlash = normalized.lastIndexOf("/");
  const fileName = lastSlash === -1 ? normalized : normalized.slice(lastSlash + 1);
  const folder = lastSlash === -1 ? "" : normalized.slice(0, lastSlash);
  const title = fileName.replace(/\.md$/i, "");

  return {
    path,
    title: title.length > 0 ? title : path,
    folder,
  };
}

export function mapBacklinksToDisplay(paths: readonly string[]): BacklinkDisplayItem[] {
  return paths.map(toBacklinkDisplayItem);
}

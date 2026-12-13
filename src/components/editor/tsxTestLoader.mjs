import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { transformWithOxc } from "vite";

export async function load(url, context, nextLoad) {
  if (url.endsWith(".css")) {
    return {
      format: "module",
      shortCircuit: true,
      source: "export default {};",
    };
  }

  if (url.endsWith(".tsx")) {
    const filePath = fileURLToPath(url);
    const source = await readFile(filePath, "utf8");
    const result = await transformWithOxc(source, filePath, {
      lang: "tsx",
      jsx: {
        runtime: "automatic",
      },
    });
    return {
      format: "module",
      shortCircuit: true,
      source: result.code,
    };
  }

  return nextLoad(url, context);
}

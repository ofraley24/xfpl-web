// Loads one of the site's TypeScript modules in Node, for the check scripts (Node alone does not follow the site's extensionless imports).
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export async function loadTs(file) {
  const dir = mkdtempSync(join(process.cwd(), "node_modules", ".check-"));   // here, so the bundle finds its packages
  try {
    const out = join(dir, "module.mjs");
    await build({ entryPoints: [file], bundle: true, format: "esm", platform: "node", packages: "external", outfile: out });
    return await import(pathToFileURL(out));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

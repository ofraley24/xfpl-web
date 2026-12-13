// The node:fs functions vite.config.ts uses (the share card lookup and its content hash), so the typecheck needs no @types/node.
// Delete this file if @types/node is ever added.
declare module "node:fs" {
  export function existsSync(path: string): boolean;
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function readFileSync(path: string): Uint8Array;
}

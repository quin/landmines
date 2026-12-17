import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";

export function canonicalPath(file: string) {
  const missing: string[] = [];

  let existing = file;

  while (!existsSync(existing) && dirname(existing) !== existing) {
    missing.unshift(basename(existing));

    existing = dirname(existing);
  }

  return join(realpathSync(existing), ...missing);
}

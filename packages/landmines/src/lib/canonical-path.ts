import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";

// Editors lint unsaved buffers whose file, or whole directory, is not on disk
// yet; resolve symlinks through the nearest existing ancestor instead of
// throwing ENOENT, which aborts every JS plugin rule for that file.
export function canonicalPath(file: string): string {
  if (existsSync(file)) {
    return realpathSync(file);
  }

  const parent = dirname(file);

  return parent === file ? file : join(canonicalPath(parent), basename(file));
}

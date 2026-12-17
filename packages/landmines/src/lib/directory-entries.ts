import { existsSync, readdirSync } from "node:fs";

export function directoryEntries(directory: string, recursive = false) {
  return existsSync(directory)
    ? readdirSync(directory, { recursive, withFileTypes: true })
    : [];
}

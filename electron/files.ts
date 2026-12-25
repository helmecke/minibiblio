/** Invoice files on their way out of the library. The stored name never reaches the file system unchecked. */
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { LibraryError } from "../src/domain";
import { MAX_COPIES, openableExtension } from "../src/acquisitions";

/** Reads the chosen files, all or none. Too many are refused before any is read. */
export function readSelection(paths: string[], read: (path: string) => Uint8Array): { name: string; content: Uint8Array }[] {
  if (paths.length > MAX_COPIES) throw new LibraryError("ERR_INPUT");
  return paths.map(path => {
    try { return { name: basename(path), content: read(path) }; }
    catch (error) {
      if ((error as { code?: string }).code === "ERR_FILE_SIZE") throw error;
      throw new LibraryError("ERR_FILE_READ");
    }
  });
}

/** Writes a file for the system to open, into a new folder under a generated name with an allowed extension. */
export function writeForOpening(folder: string, name: string, content: Uint8Array): string {
  const extension = openableExtension(name);
  if (!extension) throw new LibraryError("ERR_FILE_TYPE");
  mkdirSync(folder, { recursive: true });
  const path = join(mkdtempSync(join(folder, "file-")), `attachment.${extension}`);
  writeFileSync(path, content);
  return path;
}

/** Removes the written copies, leaving those a viewer still holds for the next time. */
export function clearFolder(folder: string): void {
  let entries: string[];
  try { entries = readdirSync(folder); } catch { return; }
  for (const entry of entries) {
    try { rmSync(join(folder, entry), { recursive: true, force: true }); } catch { /* still in use */ }
  }
}

/** The stored name as a suggestion for the save dialog, without what a file name cannot hold. */
export function suggestedName(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(-200).replace(/[. ]+$/, "");
  if (!cleaned) return "attachment";
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(cleaned) ? `_${cleaned}` : cleaned;
}

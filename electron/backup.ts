import { DatabaseSync } from "node:sqlite";
import { closeSync, existsSync, fsyncSync, openSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { basename, dirname, join, resolve } from "node:path";
import { LibraryError } from "../src/domain";
import { damagedStocktakes } from "./stocktake";

/** Writes a new copy of the open library. Never overwrites: safety copies must survive. */
export function snapshot(db: DatabaseSync, path: string): void {
  if (existsSync(path)) throw new Error("A safety copy already exists at the destination; operation aborted.");
  db.exec(`VACUUM INTO '${path.replaceAll("'", "''")}'`);
}

/** The library and the files SQLite may keep beside it, by what follows the library's name. */
const libraryFiles = ["", "-journal", "-wal", "-shm"];

/** Where a path leads, in one spelling, whether or not a file is there yet: through links and other names of folders. */
function destination(path: string, links = 0): string {
  let full = resolve(path);
  try { full = realpathSync.native(full); }
  catch {
    // A link to a file that is not there yet leads there all the same.
    try { if (links < 10) return destination(resolve(dirname(full), readlinkSync(full)), links + 1); } catch { /* not a link */ }
    try { full = join(realpathSync.native(dirname(full)), basename(full)); } catch { /* no such folder */ }
  }
  return process.platform === "win32" ? full.toLowerCase() : full;
}

const requiredColumns: Record<string, string[]> = {
  books: ["id", "title", "author", "category", "year", "isbn", "color", "description"],
  patrons: ["id", "name"],
  loans: ["id", "book_id", "patron_id", "checkout_at", "returned_at"],
  parity_catalog_items: ["id", "catalog_id", "type", "title", "author", "isbn", "publisher", "year", "description", "genre", "language", "location", "status", "created_at", "updated_at", "condition_notes"],
  parity_patrons: ["id", "membership_id", "first_name", "last_name", "email", "phone", "address", "birthdate", "status", "created_at", "updated_at"],
  parity_loans: ["id", "loan_id", "catalog_item_id", "patron_id", "checkout_date", "due_date", "return_date", "status", "notes", "created_at", "updated_at"],
  parity_settings: ["key", "value", "updated_at"],
  parity_display: ["catalog_item_id", "color"]
};
/** Added by version 4, listed children first. */
const acquisitionColumns: Record<string, string[]> = {
  acq_files: ["id", "invoice_id", "name", "size", "content", "added_at"],
  acq_invoice_items: ["catalog_item_id", "invoice_id", "price_cents"],
  acq_invoices: ["id", "supplier", "invoice_date", "shipping_cents", "note", "created_at", "updated_at"],
  acq_donations: ["catalog_item_id", "donated_on", "donor"],
  acq_money: ["id", "kind", "entry_date", "amount_cents", "donor", "note", "created_at", "updated_at"],
  acq_retirements: ["catalog_item_id", "retired_on", "reason", "note", "created_at"],
  acq_closed_years: ["year", "summary"]
};
/** Added by version 5. */
const coverColumns: Record<string, string[]> = {
  item_covers: ["catalog_item_id", "source", "isbn", "image", "updated_at"]
};
/** Version 6 adds only columns, to the catalog. */
const shelvingColumns: Record<string, string[]> = {
  parity_catalog_items: [...requiredColumns.parity_catalog_items, "call_number", "min_age", "series", "series_volume"]
};
/** Added by version 7, listed children first. */
const stocktakeColumns: Record<string, string[]> = {
  stocktake_entries: ["stocktake_id", "entry", "entered_at"],
  stocktake_items: ["stocktake_id", "catalog_item_id", "expected", "seen_at"],
  stocktakes: ["id", "started_at", "finished_at", "scope_kind", "scope_value", "result", "missing"]
};
/** What each restorable version holds. Listed children first. */
const versionColumns: Record<number, Record<string, string[]>> = {
  3: requiredColumns,
  4: { ...acquisitionColumns, ...requiredColumns },
  5: { ...coverColumns, ...acquisitionColumns, ...requiredColumns },
  6: { ...coverColumns, ...acquisitionColumns, ...requiredColumns, ...shelvingColumns },
  7: { ...stocktakeColumns, ...coverColumns, ...acquisitionColumns, ...requiredColumns, ...shelvingColumns }
};
/**
 * Version 6 details that the application cannot have written: they could not be saved again, or the column of the live
 * library would refuse them only halfway through the restore. An integrity check passes them.
 */
const invalidShelving = `SELECT 1 FROM parity_catalog_items WHERE typeof(call_number) NOT IN ('null', 'text')
  OR typeof(series) NOT IN ('null', 'text') OR typeof(series_volume) NOT IN ('null', 'text')
  OR (min_age IS NOT NULL AND (typeof(min_age) <> 'integer' OR min_age NOT BETWEEN 0 AND 99)) LIMIT 1`;
/** SQLite's codes for a damaged database and for a file that is none. */
const unreadableSource = [11, 26];
/** Returns the tables a restorable source holds, with their columns. */
function validateSource(path: string): Record<string, string[]> {
  const source = new DatabaseSync(path, { readOnly: true });
  const reject = (reason: string) => new LibraryError("ERR_BACKUP_INVALID", reason);
  try {
    const version = Number((source.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
    const integrity = source.prepare("PRAGMA integrity_check").get() as { integrity_check: string };
    const expected = versionColumns[version];
    if (!expected || integrity.integrity_check !== "ok") throw reject("Unsupported or damaged backup.");
    const tables = source.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => (row as { name: string }).name);
    for (const [table, columns] of Object.entries(expected)) {
      if (!tables.includes(table)) throw reject("Backup is missing required tables.");
      const found = source.prepare(`PRAGMA table_info("${table}")`).all().map(row => (row as { name: string }).name);
      if (found.length !== columns.length || columns.some(column => !found.includes(column))) throw reject("Backup has an unsupported schema.");
    }
    if (source.prepare("PRAGMA foreign_key_check").all().length) throw reject("Backup contains invalid references.");
    if (version >= 6 && source.prepare(invalidShelving).get()) throw reject("Backup contains invalid shelving details.");
    if (version >= 7 && damagedStocktakes(source)) throw reject("Backup contains invalid stocktakes.");
    return expected;
  } catch (error) {
    // The low byte is the primary code. Anything else, such as a failing disk, stays what it is.
    const sqlite = (error as { errcode?: number }).errcode;
    if (sqlite !== undefined && unreadableSource.includes(sqlite & 0xff)) throw reject("Unsupported or damaged backup.");
    throw error;
  } finally { source.close(); }
}

/** Backup, restore and pre-import copies of the live library at `path`. */
export class Backups {
  private readonly db: DatabaseSync;
  private readonly path: string;
  private readonly testCheckpoint?: (checkpoint: string) => void;
  constructor(db: DatabaseSync, path: string, testCheckpoint?: (checkpoint: string) => void) {
    this.db = db;
    this.path = path;
    this.testCheckpoint = testCheckpoint;
  }
  beforeImport(): void { snapshot(this.db, `${this.path}.before-import-${randomUUID()}.bak`); }
  /** Replaces a confirmed destination only after the new backup is complete. */
  saveTo(path: string): void {
    if (this.isLibrary(path)) throw new LibraryError("ERR_BACKUP_TARGET", "Backup destination must differ from the library.");
    this.replace(path, temporary => snapshot(this.db, temporary), "backup-before-replace");
  }
  /** Writes an exported file, such as an invoice attachment, anywhere but over the library. */
  writeOutside(path: string, content: Uint8Array): void {
    if (this.isLibrary(path)) throw new LibraryError("ERR_SAVE_TARGET", "Destination must differ from the library.");
    try { this.replace(path, temporary => writeFileSync(temporary, content), "export-before-replace"); }
    catch { throw new LibraryError("ERR_FILE_WRITE", "The destination cannot be written."); }
  }
  /** Puts a new file at `path` only once it is complete and on disk; whatever stood there stays until then. */
  private replace(path: string, create: (temporary: string) => void, checkpoint: string): void {
    const temporary = join(dirname(resolve(path)), `.minibiblio-${randomUUID()}.tmp`);
    try {
      create(temporary);
      const file = openSync(temporary, "r+");
      try { fsyncSync(file); } finally { closeSync(file); }
      this.testCheckpoint?.(checkpoint);
      renameSync(temporary, path);
    } finally { rmSync(temporary, { force: true }); }
  }
  /**
   * Whether writing to `path` would touch the library or a file beside it, present or not. Compares where the path
   * leads and file identity, so other spellings, symlinks and hard links count too.
   */
  private isLibrary(path: string): boolean {
    const files = libraryFiles.map(suffix => this.path + suffix), wanted = destination(path);
    if (files.some(file => destination(file) === wanted)) return true;
    if (!existsSync(path)) return false;
    const target = statSync(path, { bigint: true });
    return target.ino !== 0n && files.some(file => {
      if (!existsSync(file)) return false;
      const own = statSync(file, { bigint: true });
      return own.ino === target.ino && own.dev === target.dev;
    });
  }
  restoreFrom(path: string, failAfterClear = false): void {
    const sourcePath = realpathSync(path);
    if (sourcePath === realpathSync(this.path)) throw new LibraryError("ERR_BACKUP_INVALID", "Restore source must differ from the library.");
    const restored = validateSource(sourcePath);
    snapshot(this.db, `${this.path}.before-restore-${randomUUID()}.bak`);
    this.db.exec(`ATTACH DATABASE '${sourcePath.replaceAll("'", "''")}' AS restore_source`);
    const tables = [...Object.keys(stocktakeColumns), ...Object.keys(coverColumns), ...Object.keys(acquisitionColumns), "loans", "books", "patrons", "parity_loans", "parity_display", "parity_catalog_items", "parity_patrons", "parity_settings"];
    try {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        this.db.exec("PRAGMA defer_foreign_keys=ON");
        for (const table of tables) this.db.exec(`DELETE FROM main."${table}"`);
        if (failAfterClear) throw new Error("Injected restore interruption.");
        // Named columns: an earlier backup fills only the columns it has.
        for (const table of [...tables].reverse()) {
          const columns = restored[table]?.map(column => `"${column}"`).join(",");
          if (columns) this.db.exec(`INSERT INTO main."${table}" (${columns}) SELECT ${columns} FROM restore_source."${table}"`);
        }
        this.testCheckpoint?.("restore-before-commit");
        this.db.exec("COMMIT");
      } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    } finally { this.db.exec("DETACH DATABASE restore_source"); }
  }
}

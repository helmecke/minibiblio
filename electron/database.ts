import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { Acquisitions } from "./acquisitions";
import { Backups } from "./backup";
import { Library } from "./library";
import { migrate } from "./migrations";
import { Stocktakes } from "./stocktake";

/** Opens and migrates the library file. `seedFixtures` fills a newly created one with fictional data. */
export function openLibrary(path: string, testCheckpoint?: (checkpoint: string) => void, seedFixtures = false) {
  const existing = existsSync(path);
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE;");
    migrate(db, path, existing, { testCheckpoint, seedFixtures });
  } catch (error) { db.close(); throw error; }
  const library = new Library(db);
  return { library, acquisitions: new Acquisitions(db, library), stocktakes: new Stocktakes(db), backups: new Backups(db, path, testCheckpoint), close: () => db.close() };
}

import { errorCodes, type ErrorCode, type LegacyIssue, type LegacyIssueCode, type LegacyTable } from "./domain";
import type { Language } from "./i18n";

/** German and English text. */
export type Message = readonly [de: string, en: string];
export const localized = (message: Message, language: Language): string => message[language === "de" ? 0 : 1];

const errorMessages: Record<Exclude<ErrorCode, "ERR_REQUEST">, Message> = {
  ERR_INPUT: ["Die Eingabe ist ungültig. Bitte prüfe die Felder.", "The input is invalid. Check the fields."],
  ERR_HISTORY: ["Einträge mit Ausleihverlauf können nicht gelöscht werden.", "Entries with loan history cannot be deleted."],
  ERR_FORMAT: ["Das Katalognummernformat ist ungültig. Verwende {number} und optional {year}.", "Invalid catalog ID format. Use {number} and optionally {year}."],
  ERR_CSV: ["Die CSV-Datei enthält ungültige Anführungszeichen. Bitte korrigiere die Datei.", "The CSV file contains invalid quotation marks. Correct the file."],
  ERR_DUPLICATE: ["Diese Kennung existiert bereits. Bitte verwende eine andere.", "This identifier already exists. Use a different one."],
  ERR_NOT_FOUND: ["Der Eintrag ist nicht mehr vorhanden. Bitte aktualisieren.", "This entry no longer exists. Refresh and try again."],
  ERR_UNAVAILABLE: ["Das Medium ist nicht verfügbar.", "This item is not available."],
  ERR_PATRON: ["Die Person ist nicht aktiv oder nicht vorhanden.", "This patron is not active or no longer exists."],
  ERR_NO_LOAN: ["Für dieses Medium gibt es keine offene Ausleihe.", "This item has no open loan."],
  ERR_ON_LOAN: ["Ein ausgeliehenes Medium muss den Status „Ausgeliehen“ behalten.", "An item on loan must keep the status “Borrowed”."],
  ERR_BORROWED: ["Nur eine Ausleihe kann ein Medium als ausgeliehen markieren.", "Only a checkout can mark an item as borrowed."],
  ERR_PERIOD: ["Die Leihfrist ist ungültig. Erlaubt sind 1 bis 365 Tage.", "The loan period is invalid. Use 1 to 365 days."],
  ERR_BACKUP_TARGET: ["Die Sicherung darf die Bibliothek nicht überschreiben. Wähle eine andere Datei.", "A backup cannot overwrite the library. Choose a different file."],
  ERR_BACKUP_INVALID: ["Diese Datei ist keine passende oder eine beschädigte Sicherung.", "This file is not a compatible backup, or it is damaged."]
};
/** IPC keeps only the message text, so the code is read back out of it. Unknown errors use the fallback. */
export function errorMessage(error: unknown, fallback: Message): Message {
  const text = error instanceof Error ? error.message : "";
  const code = errorCodes.find(candidate => new RegExp(`\\b${candidate}\\b`).test(text));
  return code && code !== "ERR_REQUEST" ? errorMessages[code] : fallback;
}

const csvMessages: Record<string, Message> = {
  "Title is required": ["Titel ist erforderlich.", "Title is required."],
  "Inventory number is required": ["Katalognummer ist erforderlich.", "Catalog ID is required."],
  "Title is too long": ["Titel ist zu lang.", "Title is too long."],
  "Inventory number is too long": ["Katalognummer ist zu lang.", "Catalog ID is too long."],
  "Field is too long": ["Ein Feld ist zu lang.", "A field is too long."],
  "ISBN may be invalid": ["ISBN ist möglicherweise ungültig.", "ISBN may be invalid."]
};
export function csvMessage(message: string, language: Language): string {
  return localized(csvMessages[message] ?? ["Ungültige CSV-Zeile.", "Invalid CSV row."], language);
}

const invalidRecord: Message = ["Ungültiger Datensatz; prüfe Felder, Kennungen und Daten.", "Invalid record; check fields, identifiers and dates."];
const duplicate: Message = ["Doppelte Kennung im Export.", "Duplicate identifier in export."];
/** Codes in rowMessages are prefixed with their table and row. */
const rowMessages: Partial<Record<LegacyIssueCode, Message>> = {
  records: invalidRecord,
  record: invalidRecord,
  count: ["Anzahl stimmt nicht überein.", "Count does not match."],
  fields: ["Felder stimmen nicht überein.", "Fields do not match."]
};
const fixedMessages: Partial<Record<LegacyIssueCode, Message>> = {
  version: ["Nicht unterstützte Exportversion oder Quellrevision. Unterstützt wird Revision a55cdc127c38.", "Unsupported export version or source revision. Revision a55cdc127c38 is supported."],
  duplicate,
  reference: ["Ausleihen: Medien- oder Personenreferenz fehlt.", "Loans: an item or patron reference is missing."],
  openLoan: ["Ausleihen: aktive Ausleihe widersprüchlich oder doppelt.", "Loans: an active loan is inconsistent or duplicated."],
  returnDate: ["Ausleihen: Rückgabedatum fehlt.", "Loans: return date is missing."],
  itemStatusConflict: ["Medienstatus widerspricht einer aktiven Ausleihe.", "Item status conflicts with an active loan."],
  unknownTypeStatus: ["Medien: unbekannter Typ oder Status.", "Items: unknown type or status."],
  patronStatus: ["Personen: unbekannter Status.", "Patrons: unknown status."],
  loanStatus: ["Ausleihen: unbekannter Status.", "Loans: unknown status."],
  settingKey: ["Einstellungen: unbekannter Schlüssel.", "Settings: unknown key."],
  catalogFormat: ["Einstellungen: ungültiges Katalognummernformat.", "Settings: invalid catalog ID format."],
  counter: ["Einstellungen: ungültiger Katalognummernzähler.", "Settings: invalid catalog ID counter."],
  loanPeriods: ["Einstellungen: ungültige Leihfristen.", "Settings: invalid loan periods."]
};
const tableNames: Record<LegacyTable, Message> = { catalog_items: ["Medien", "Items"], patrons: ["Personen", "Patrons"], loans: ["Ausleihen", "Loans"], app_settings: ["Einstellungen", "Settings"] };

export function legacyMessage(issue: LegacyIssue, language: Language): string {
  const row = rowMessages[issue.code];
  if (row && issue.table) return `${localized(tableNames[issue.table], language)}${issue.row ? `, ${language === "de" ? "Zeile" : "row"} ${issue.row}` : ""}: ${localized(row, language)}`;
  return localized(fixedMessages[issue.code] ?? ["Ungültiger Export. Bitte Quelldaten prüfen.", "Invalid export. Check the source data."], language);
}

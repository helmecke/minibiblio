import type { MoneyKind, RetirementReason } from "./acquisitions";
import { errorCodes, type ErrorCode, type LegacyIssue, type LegacyIssueCode, type LegacyTable, type LoanStatus } from "./domain";
import { translate, type Language, type MessageKey } from "./i18n";

/** Which message belongs to a code or value that crosses the IPC boundary. */
const errorKeys: Record<Exclude<ErrorCode, "ERR_REQUEST">, MessageKey> = {
  ERR_INPUT: "errorInput", ERR_HISTORY: "errorHistory", ERR_FORMAT: "errorFormat", ERR_CSV: "errorCsv",
  ERR_DUPLICATE: "errorDuplicate", ERR_NOT_FOUND: "errorNotFound", ERR_UNAVAILABLE: "errorUnavailable",
  ERR_PATRON: "errorPatron", ERR_NO_LOAN: "errorNoLoan", ERR_UNDO: "errorUndo", ERR_ON_LOAN: "errorOnLoan", ERR_BORROWED: "errorBorrowed",
  ERR_PERIOD: "errorPeriod", ERR_BACKUP_TARGET: "errorBackupTarget", ERR_BACKUP_INVALID: "errorBackupInvalid",
  ERR_DATE: "errorDate", ERR_OPENING: "errorOpening", ERR_ORIGIN: "errorOrigin", ERR_RETIRED: "errorRetired", ERR_ACQUIRED: "errorAcquired", ERR_RETIRE_ON_LOAN: "errorRetireOnLoan",
  ERR_YEAR_CLOSED: "errorYearClosed", ERR_YEAR_ORDER: "errorYearOrder", ERR_OPENING_LOCKED: "errorOpeningLocked",
  ERR_FILE_SIZE: "errorFileSize", ERR_FILE_TYPE: "errorFileType", ERR_FILE_OPEN: "errorFileOpen", ERR_SAVE_TARGET: "errorSaveTarget",
  ERR_FILE_READ: "errorFileRead", ERR_FILE_WRITE: "errorFileWrite", ERR_CHANGED: "editRefused", ERR_STOCKTAKE: "errorStocktake"
};
/** IPC keeps only the message text, so the code is read back out of it. Unknown errors use the fallback. */
export function errorMessage(error: unknown, fallback: MessageKey): MessageKey {
  const text = error instanceof Error ? error.message : "";
  const code = errorCodes.find(candidate => new RegExp(`\\b${candidate}\\b`).test(text));
  return code && code !== "ERR_REQUEST" ? errorKeys[code] : fallback;
}

export const kindKeys: Record<MoneyKind, MessageKey> = { opening: "kindOpening", funding: "kindFunding", donation: "kindDonation", refund: "kindRefund" };
export const reasonKeys: Record<RetirementReason, MessageKey> = { worn_out: "reasonWornOut", outdated: "reasonOutdated", lost: "lost", sold: "reasonSold", given_away: "reasonGivenAway", other: "other" };
export const loanStatusKeys: Record<LoanStatus, MessageKey> = { active: "onLoan", returned: "returned", overdue: "overdue", lost: "lost" };

const csvKeys: Record<string, MessageKey> = {
  "Title is required": "csvTitleRequired",
  "Inventory number is required": "csvNumberRequired",
  "Title is too long": "csvTitleTooLong",
  "Inventory number is too long": "csvNumberTooLong",
  "Field is too long": "csvFieldTooLong",
  "ISBN may be invalid": "csvIsbnInvalid",
  "Year is invalid": "csvYearInvalid",
  "Media type is unknown": "csvTypeUnknown",
  "Age is invalid": "csvAgeInvalid"
};
export function csvMessage(message: string, language: Language): string {
  return translate(language, csvKeys[message] ?? "csvInvalidRow");
}

/** Codes in rowKeys are prefixed with their table and row. */
const rowKeys: Partial<Record<LegacyIssueCode, MessageKey>> = { records: "legacyInvalidRecord", record: "legacyInvalidRecord", count: "legacyCount", fields: "legacyFields" };
const fixedKeys: Partial<Record<LegacyIssueCode, MessageKey>> = {
  version: "legacyVersion", duplicate: "legacyDuplicate", reference: "legacyReference", openLoan: "legacyOpenLoan",
  returnDate: "legacyReturnDate", itemStatusConflict: "legacyStatusConflict", unknownTypeStatus: "legacyTypeStatus",
  patronStatus: "legacyPatronStatus", loanStatus: "legacyLoanStatus", settingKey: "legacySettingKey",
  catalogFormat: "legacyCatalogFormat", counter: "legacyCounter", loanPeriods: "legacyLoanPeriods"
};
const tableKeys: Record<LegacyTable, MessageKey> = { catalog_items: "items", patrons: "patrons", loans: "loans", app_settings: "settings" };

export function legacyMessage(issue: LegacyIssue, language: Language): string {
  const row = rowKeys[issue.code];
  if (row && issue.table) return `${translate(language, tableKeys[issue.table])}${issue.row ? `, ${translate(language, "row")} ${issue.row}` : ""}: ${translate(language, row)}`;
  return translate(language, fixedKeys[issue.code] ?? "legacyInvalid");
}

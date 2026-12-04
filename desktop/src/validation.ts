import type { Language } from "./i18n";

const csvMessages: Record<string, [string, string]> = {
  "Title is required": ["Titel ist erforderlich.", "Title is required."],
  "Inventory number is required": ["Katalognummer ist erforderlich.", "Catalog ID is required."],
  "Title is too long": ["Titel ist zu lang.", "Title is too long."],
  "Inventory number is too long": ["Katalognummer ist zu lang.", "Catalog ID is too long."],
  "Field is too long": ["Ein Feld ist zu lang.", "A field is too long."],
  "ISBN may be invalid": ["ISBN ist möglicherweise ungültig.", "ISBN may be invalid."]
};
export function csvMessage(message: string, language: Language): string {
  const found = csvMessages[message];
  return found ? found[language === "de" ? 0 : 1] : language === "de" ? "Ungültige CSV-Zeile." : "Invalid CSV row.";
}

/** Render only known, non-sensitive validation messages from the main process. */
export function legacyMessage(message: string, language: Language): string {
  const known: Record<string, [string, string]> = {
    "Nicht unterstützte Exportversion oder Quellrevision.": ["Nicht unterstützte Exportversion oder Quellrevision. Unterstützt wird Revision a55cdc127c38.", "Unsupported export version or source revision. Revision a55cdc127c38 is supported."],
    "Ausleihen: fehlende Medien- oder Personenreferenz.": ["Ausleihen: Medien- oder Personenreferenz fehlt.", "Loans: an item or patron reference is missing."],
    "Ausleihen: widersprüchliche aktive Ausleihe.": ["Ausleihen: aktive Ausleihe widersprüchlich oder doppelt.", "Loans: an active loan is inconsistent or duplicated."],
    "Ausleihen: Rückgabedatum fehlt.": ["Ausleihen: Rückgabedatum fehlt.", "Loans: return date is missing."],
    "Medien: aktive Ausleihe und Medienstatus widersprechen sich.": ["Medienstatus widerspricht einer aktiven Ausleihe.", "Item status conflicts with an active loan."],
    "Medien: unbekannter Typ oder Status.": ["Medien: unbekannter Typ oder Status.", "Items: unknown type or status."],
    "Personen: unbekannter Status.": ["Personen: unbekannter Status.", "Patrons: unknown status."],
    "Ausleihen: unbekannter Status.": ["Ausleihen: unbekannter Status.", "Loans: unknown status."],
    "Einstellungen: unbekannter Schlüssel.": ["Einstellungen: unbekannter Schlüssel.", "Settings: unknown key."],
    "Einstellungen: ungültiges Katalognummernformat.": ["Einstellungen: ungültiges Katalognummernformat.", "Settings: invalid catalog ID format."],
    "Einstellungen: ungültiger Katalognummernzähler.": ["Einstellungen: ungültiger Katalognummernzähler.", "Settings: invalid catalog ID counter."],
    "Einstellungen: ungültige Leihfristen.": ["Einstellungen: ungültige Leihfristen.", "Settings: invalid loan periods."]
  };
  const fixed = known[message];
  if (fixed) return fixed[language === "de" ? 0 : 1];
  const match = /^(catalog_items|patrons|loans|app_settings)(?:, Zeile (\d+))?: (.+)$/.exec(message);
  if (match) {
    const table = { catalog_items: ["Medien", "Items"], patrons: ["Personen", "Patrons"], loans: ["Ausleihen", "Loans"], app_settings: ["Einstellungen", "Settings"] }[match[1]]!;
    const suffix = match[3] === "Anzahl stimmt nicht überein." ? ["Anzahl stimmt nicht überein.", "Count does not match."] : match[3] === "Felder stimmen nicht überein." ? ["Felder stimmen nicht überein.", "Fields do not match."] : ["Ungültiger Datensatz; prüfe Felder, Kennungen und Daten.", "Invalid record; check fields, identifiers and dates."];
    return `${table[language === "de" ? 0 : 1]}${match[2] ? `, ${language === "de" ? "Zeile" : "row"} ${match[2]}` : ""}: ${suffix[language === "de" ? 0 : 1]}`;
  }
  if (/^(Medien|Personen|Ausleihen|Einstellungen): doppelte Kennung /.test(message)) return language === "de" ? "Doppelte Kennung im Export." : "Duplicate identifier in export.";
  return language === "de" ? "Ungültiger Export. Bitte Quelldaten prüfen." : "Invalid export. Check the source data.";
}

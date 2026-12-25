# Proposal

## Why

The library cannot say where a copy came from, what was spent on media, how much money is left, or which copies have left the collection. Staff need that to run their budget and to report a year to a sponsor, association or authority.

## What Changes

- New module "Acquisitions" (German "Erwerbung") under Management. The three sidebar entries stay.
- Purchases are recorded as whole invoices in one step when the media arrive: supplier, invoice date, items with the price paid including VAT, shipping and total. Items are created with the invoice or picked from existing copies.
- Donated media get a date and an optional donor name. The catalog record shows each copy's origin, which is "not recorded" for existing and CSV-imported media until staff add it.
- One running budget balance in euro, exact to the cent: opening balance, fixed funding, money donations and supplier refunds in, media invoices out. A negative balance warns and never blocks.
- Copies can be retired in the catalog, one from its record or several selected in the list of all media, with a date, reason and optional note, and the retirement can be undone on the record. Retired copies cannot be borrowed and appear only in a separate "retired" catalog view.
- Invoices can carry files (any type, 20 MB each) stored inside the library, so the single-file backup stays complete.
- A yearly summary can be saved as PDF, without donor names or free-text notes. Dates of records lie between 1900 and today.
- Finished years can be closed, which locks their budget, donation and retirement records and keeps their summary exactly as it was, and reopened latest first. The opening balance can only be changed while no year is closed.
- A copy on an invoice or counted in a closed year can no longer be deleted.
- The library schema moves from version 3 to 4 with a safety copy. Version 3 backups stay restorable.
- **BREAKING**: a backup made after this change cannot be restored by an earlier version of the application.
- **BREAKING**: legacy import now also removes all acquisitions data, after a warning and the existing safety copy.

Out of scope: orders, supplier management, non-media expenses, sale proceeds, donations that are not kept, donation receipts, value of donated media, spreadsheet export, other currencies.

## Capabilities

### New Capabilities

- `acquisitions`: invoices and their files, donated media, origin of copies, the media budget, yearly summary and year closing.
- `retirement`: selecting and retiring copies in the catalog and undoing it, how retired copies appear and circulate, and which copies can be deleted.
- `library-data`: what schema upgrade, backup, restore and legacy import guarantee for the stored library.

### Modified Capabilities

- `staff-navigation`: Management gains the Acquisitions tool and the shared media workspace gains the view of retired media.

## Impact

- Desktop main process: schema migration, backup validation and restore, legacy replacement, catalog deletion and checkout rules, new IPC operations, file dialogs, PDF generation.
- Renderer: Acquisitions screen, origin and retirement on the catalog record, selection and retirement in the media list, retired view, German and English texts. Browser mode gets no acquisitions functions.
- New development dependency `pdfjs-dist`, used only by the UI test that reads the generated PDF. No new runtime dependency.
- The legacy export format and the standalone exporter are unchanged.

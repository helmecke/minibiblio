<div align="center">

# MiniBiblio

*Run a small library from one Windows PC*

[![Latest release](https://img.shields.io/github/v/release/helmecke/minibiblio?style=flat-square&label=Release)](https://github.com/helmecke/minibiblio/releases/latest)
![Platform: Windows x64](https://img.shields.io/badge/Platform-Windows_x64-294b7a?style=flat-square)
![Languages: German and English](https://img.shields.io/badge/Languages-German_%7C_English-2f6b4a?style=flat-square)

[Features](#features) • [Get started](#get-started) • [Your data](#your-data) • [User guide](docs/user-guide.md)

![The catalog in MiniBiblio with fictional media, their category, status and inventory number](docs/catalog.png)

</div>

MiniBiblio is a desktop application for the everyday work of a small library:
the catalog, the people who borrow, loans, acquisitions and the yearly stocktake.
It needs no account and no server, and keeps the library in one file on your
computer.

> [!WARNING]
> MiniBiblio is a **preview**, not a production release. Try it with fictional
> data only, and do not use it to replace a library system in use.

## Features

**Every day**

- **Catalog:** search, filter and sort media, edit several at once, and look up
  details and covers by ISBN.
- **Loans:** see every open loan with overdue ones first, renew loans, and take
  media back with one click and an Undo.
- **Patrons:** see a person's current and past loans, and lend them several media
  at once.

**Looking after the collection**

- **Labels:** print spine labels and barcode labels on A4 label sheets.
- **Stocktake:** compare the shelves with the catalog by typing inventory numbers
  or scanning barcode labels.
- **Acquisitions:** keep track of the budget, invoices, donated media and the
  yearly closing.
- **Reports:** see a person's loan history and the statistics of a year.

**Moving data**

- **CSV files:** export the catalog for a spreadsheet, or import media from one.
- **Migration:** import an [export](legacy-export/README.md) of the earlier
  MiniBiblio web application.

The [user guide](docs/user-guide.md) describes the features in detail.

## Get started

You need a 64-bit Windows PC; MiniBiblio is developed for Windows 11.

### Install

1. Download `MiniBiblio-Setup-<version>.exe` and its `.sha256` file from the
   [latest release](https://github.com/helmecke/minibiblio/releases/latest).
2. The installer is unsigned, so check it before you start it. Run this in
   PowerShell in the download folder and compare the result with the content of
   the `.sha256` file:

   ```powershell
   Get-FileHash .\MiniBiblio-Setup-*.exe -Algorithm SHA256
   ```

3. If the values match, start the installer. Windows may warn about an unknown
   publisher.

### First steps

1. Open MiniBiblio. It starts in German with an empty library. To change the
   language, select **English** at the bottom of the sidebar.
2. In **Settings**, set the inventory number format and the loan periods.
3. Add your first medium in **Catalog** and your first person in **Patrons**.
4. To lend a medium, open it in **Catalog** and select **Check out item**.

## Your data

The library is stored in `%APPDATA%\MiniBiblio\MiniBiblio.sqlite`. MiniBiblio goes
online only to look up an ISBN and to show covers, at the German National
Library, Open Library and the Internet Archive. It sends the ISBN, but no data
about your patrons or loans.

> [!IMPORTANT]
> Create backups regularly with **Create backup** in **Settings**, and keep them
> on another drive. Backups are not encrypted and contain personal data.

Covers belong to their publishers. Do not publish or pass them on.

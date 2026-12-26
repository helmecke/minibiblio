# Design

## Context

See `proposal.md` for the motivation. What shapes the approach:

- The renderer is sandboxed and its Content-Security-Policy allows images only from `'self'` and `data:`. The main process answers `minibiblio://app/…` and owns SQLite. Nothing contacts the internet today.
- `listBooks()` returns the whole catalog, so covers must not travel with it.
- Migration, restore, and safety copies compare exact table and column lists per version. Version 4 is current; restore accepts versions 3 and 4.
- Forms hold one draft object that `useUnsaved` compares serialized.
- `NewCopy` carries title, author, type, ISBN, and language only.

Observed on 2026-12-25 with a few public ISBNs:

| Source | Observation |
| --- | --- |
| DNB SRU, `MARC21-xml` | Found 4 of 4 German ISBNs, not the English one. An ISBN-10 also matches. One ISBN returned 25 records. Titles contain non-sorting marks (U+0098, U+009C), and years can be bracketed (`[2020]`). |
| Open Library, `api/books` | Found 3 of 5. `jscmd=data` has author names but no language; `jscmd=details` has the language but may lack authors. |
| Open Library covers | 3 of 5. `default=false` gives 404 instead of a blank picture. Answers redirect to `archive.org` and then to `*.us.archive.org`. |
| DNB covers, `portal.dnb.de/opac/mvb/cover` | 4 of 4 German ISBNs as JPEG; 404 with an HTML body otherwise. |

## Goals / Non-Goals

**Goals:**

- One place that talks to the internet, with a fixed list of hosts, testable without it.
- A DNB picture that can reach the screen but has no path to storage.
- One lookup behaviour shared by the catalog and acquisitions forms.

**Non-Goals:**

- A general provider or plug-in mechanism, or a setting for sources.
- Sharing covers between copies, or refreshing covers later.
- Any lookup in browser mode, which has no catalog editing.

## Decisions

### All requests run in the main process through one restricted session

`electron/lookup.ts` receives a `fetch` function and contains the source logic, so headless tests pass a stub. `electron/main.ts` supplies the `fetch` of a separate in-memory session created with `cache: false`, so nothing it loads reaches the disk cache.

A `webRequest.onBeforeRequest` filter on that session cancels every address that is not HTTPS on `services.dnb.de`, `portal.dnb.de`, `openlibrary.org`, `covers.openlibrary.org`, `archive.org`, or a subdomain of `archive.org`. The filter also sees redirects, so they need no separate handling. It also keeps a redirect with the service that was asked, the DNB or Open Library with the archive: otherwise a redirected Open Library cover could bring DNB bytes that would be stored. The session sends no cookies and a generic user agent without library or user details. Each answer has a size limit (512 KB for data, which leaves room for 25 full records, and 5 MB for pictures), and the whole lookup shares one 15-second deadline. Each request has its own abort signal, and every answer that is not read to its end (404, another refusal, too large) is aborted: in Electron, cancelling a body leaves the connection waiting, and six of those would block a host.

*Alternative:* requests from the renderer. That would need a wider CSP and depend on each service's CORS rules.

### Details are merged field by field, DNB first

Both catalogues are asked in parallel. For Open Library, `data` and `details` are requested together.

- **DNB fields:** title from MARC 245 `$a` with `$n` and `$p` for volumes, author from 100 `$a` (otherwise 700 with the author role), publisher from 264 `$b` (260 in older records), year from 264 or 260 `$c`, language from 041 `$a`, otherwise field 008.
- **Subtitles:** 245 `$b` is dropped. There is no field for it, and it is often only "Roman". Some records put a statement of responsibility behind " / " inside `$n` or `$p`, which is cut off there; in `$a` a " / " belongs to the title, as in "AC / DC".
- **Normalisation:** non-sorting marks are removed, text is normalised to NFC, "Last, First" becomes "First Last", and a year is the first four-digit number. Languages use the stored English names ("German", "English"), others through `Intl.DisplayNames`. Values longer than the catalog limits are cut.
- **Several records:** only records whose 020 `$a` holds the ISBN count. The first is used; if their titles differ, the result carries a flag for the message.

The MARC XML is read by a small function for `datafield`, `subfield`, and `controlfield` with entity decoding, because Node has no XML parser and this format is flat. The reader takes each part of an answer once, and every value is cut to 1,000 characters before it is normalised, so that no answer can hold up the main process, where the deadline cannot act. A malformed answer counts as a failed source. Real answers, trimmed, serve as test fixtures.

*Alternative:* DNB's `oai_dc` format. It puts title, subtitle, and responsibility into one string that would have to be split by guessing.

### The lookup result keeps the two cover kinds apart

`lookup.find(isbn)` returns details, the flags `several`, `incomplete` and `unreachable`, and one of:

- `{ source: "openlibrary", image }` with the picture bytes, or
- `{ source: "dnb", isbn }` without bytes. The main process has loaded the picture only to check that it exists.

`incomplete` says that a catalogue failed, which includes its cover request; `unreachable` says that both catalogues failed and nothing was found, so that the message can tell "could not be reached" from "nothing found". The German National Library is asked for a cover only when Open Library has none; if the Open Library request fails, the result has no cover and is incomplete, so that staff can look up again. Its cover address refuses ISBN-10 (status 400), so the request and the stored reference use the 13-digit form of the same ISBN.

DNB bytes therefore never reach the form or a save call. A draft holds a cover as `{ source, image }` with the picture as a base64 string, which `useUnsaved` can compare, or as `{ source: "dnb", isbn }`.

### Pictures are decoded and re-encoded in the renderer

Open Library pictures and own files take the same path: `createImageBitmap` with the orientation from the file, drawn on a canvas with at most 600 px on the longer side, exported as JPEG. This turns phone photos upright, removes embedded information such as a location, keeps the library small, and leaves decoding of foreign files to the sandboxed process. The form shows the result as a `data:` address, which the CSP already permits.

The main process does not trust the result: it accepts at most 1 MB that starts as a JPEG, and only for the sources `openlibrary` and `file`.

*Alternative:* `nativeImage` in the main process. It would decode foreign files outside the sandbox and does not read WebP.

### Version 5 adds one table

```sql
CREATE TABLE item_covers (
  catalog_item_id TEXT PRIMARY KEY NOT NULL REFERENCES parity_catalog_items(id),
  source TEXT NOT NULL CHECK (source IN ('openlibrary', 'file', 'dnb')),
  isbn TEXT, image BLOB, updated_at TEXT NOT NULL,
  CHECK ((source = 'dnb') = (image IS NULL)),
  CHECK (source <> 'dnb' OR isbn IS NOT NULL)
);
```

The first check makes a stored DNB picture impossible at the lowest level. Covers live in the library file, like invoice files, so one backup stays complete.

- **Migration** follows version 4: a `before-v5` safety copy, a second name if an unlike copy exists, and a checkpoint before commit. The comparison with an existing copy covers the acquisitions tables too, and compares file contents by hash.
- **Restore** accepts versions 3, 4, and 5, each with its exact tables, and clears the tables a source does not have.
- **Deleting** a medium and legacy import delete covers too.

*Alternative:* picture files beside the library. Backup and restore would no longer be one file and could get out of step.

### A cover is saved with its medium

`saveCatalog` accepts an optional `cover`: absent keeps the current one, `null` removes it, and a value replaces it, in the same transaction as the record. `NewCopy` gains `publisher`, `year`, and an optional `cover`, which `addCopy` passes on inside the invoice or donation transaction. The IPC checks list the new fields explicitly.

Changing the ISBN alone does not touch the cover; staff see it in the form and can remove it.

### Pictures are shown through the application's own address

`Book` and `Catalog` gain `cover?: { source, version }` without contents. The renderer uses:

- `minibiblio://app/cover/item/<id>?v=<version>` for a medium. The main process answers with the stored picture, or loads a DNB picture and passes it on with `no-store`.
- `minibiblio://app/cover/dnb/<isbn>` for the preview in a form. The ISBN must be valid.

DNB pictures are kept in memory only, up to a fixed number, until the application closes, so scrolling back does not ask again. At most four are loaded for display at once. After a refusal or a network failure, no further DNB picture is loaded for display for five minutes and rows show the spine. This limits the load on a service whose limits are unknown. Neither limit applies to a lookup that staff start: it asks for the DNB cover also during the pause.

### One cover component decides between picture and spine

`src/Cover.tsx` shows the picture, or the spine when there is no cover or loading fails. An `IntersectionObserver` sets the address when a row comes into view; the browser's own lazy loading starts far outside the view and would request many more pictures.

In the media list both variants occupy the same slot of about 22 by 32 px, so titles align and row height stays. The item page shows the cover up to about 120 by 180 px. In the list the picture is decorative because the title is beside it; on the item page it has a text alternative. Lending, Loans, and person lists keep the spine. The frame uses colours from `src/theme.css`.

### Both forms share the lookup logic

`src/isbn-lookup.ts` holds pure functions: check an ISBN, and merge a result into a draft, returning the filled draft and the offers. `src/screens/LookupField.tsx` holds the ISBN field, button, status, and offers for `CatalogEditor` and `CopyLines`. A request carries the ISBN it was started for; an answer for another ISBN, a removed line, or a closed form is dropped. Merging uses the draft at the time of the answer, so typing meanwhile is respected.

The offers and the "language untouched" mark are state outside the draft, because they are not input to be saved. In `CopyLines` the lookup button is not a submit button, and publisher and year become visible fields.

### Tests never contact the real services

In a test profile, and only there, `MINIBIBLIO_TEST_LOOKUP` names a folder of recorded answers that replaces the network, including failures and delays. A test profile without it refuses all outgoing requests. The recorded answers are served by intercepting `https` in the lookup session, so the host filter stays in front of them, and each request is noted in `lookup-requests.log` in the test profile. With a filter attached, Electron keeps the status of an intercepted redirect, so the test handler follows permitted redirects itself and leaves any other to the filter; followed redirects over the real network report the final status. A separate manual check against the real services belongs to acceptance.

## Risks / Trade-offs

- [DNB's cover address changes, is limited, or its use is objected to] → Display falls back to the spine, load is limited, and the source can be removed without a format change. VLB can clarify the terms at any time.
- [Rights to stored covers remain with publishers] → Pictures are small, used inside the library's own application, and included only in its backups. `README.md` states this.
- [A reused ISBN gives details of another book] → Nothing is saved unseen, and differing titles trigger a message.
- [Backups grow] → At most 600 px per cover. The actual size is measured with 1,000 covers and recorded in `DESKTOP.md`.
- [Version 0.4.0 cannot open an upgraded library] → As with version 4, the safety copy is the way back; `DESKTOP.md` describes it.
- [The first internet access of the application surprises staff or a firewall] → Nothing is requested without a lookup or a DNB cover, and `README.md` and `DESKTOP.md` name the hosts.
- [Titles entered by hand and found titles differ in style] → Found values are only offered where something is entered.

## Migration Plan

1. The first start of the new version writes `MiniBiblio.sqlite.before-v5.bak` and adds the table in one transaction.
2. To go back, close the application, put the safety copy in place of the library, and install the previous version. Changes made since the upgrade are lost, as with version 4.

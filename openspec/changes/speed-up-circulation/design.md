# Design

## Context

See `proposal.md` for motivation and dependency. The relevant current state:

- `electron/library.ts` holds `checkout`, `returnBook`, and `extendLoan`, each in `records.transaction`, which nests (savepoints). `returnBook` appends `Return note: ...` to the loan notes, sets the loan to `returned`, and the medium to `available`.
- `electron/main.ts` checks IPC arguments and passes only error codes to the renderer. `src/browser-api.ts` is the in-memory counterpart without notes.
- `listBooks` gives each medium its history with borrower names, but no patron id. Names are not unique. A patron report with loans exists, without item ids.
- `src/main.tsx` holds navigation, the media list with its on-loan view, the item page, and the checkout and return dialog. The borrower `select` is preset to the first person. There is one `notice` string, cleared on navigation and shown inside the scrolling `#main`.
- `src/screens/Patrons.tsx` is a list plus an edit form below it. It is desktop only.

`apply-paper-design` changes these files first: one screen value for navigation, scroll restoring, Ctrl+F, `useUnsaved` with a discard dialog, theme tokens, the compact item page, and `Status` deciding overdue from the loan history. Re-read them before starting and build on what is there. New screens take colours from its theme tokens only.

## Goals / Non-Goals

**Goals:**

- One return path, one Undo, and one set of Extend and Return behaviour for Loans, the person page, and the item page.
- Every lending rule stays in the library layer, unchanged, and every way of lending goes through it.

**Non-Goals:**

- A database schema change, an audit log of returns, an Undo history, or Undo for anything but a return.
- A person page or lending several media in browser mode.
- Lending several media from Catalog, or per-medium periods or notes.

## Decisions

### Undo is a receipt held by the library, not a schema change

`returnBook` returns an opaque return id. `Library` keeps one receipt in memory for the latest return: the loan id, medium id, the loan's previous stored status and notes, the medium's previous status, the loan's `updated_at` as written by the return, the number of loans of the medium, and the borrower's status. `undoReturn(id)` runs in one transaction and refuses with the new code `ERR_UNDO` unless all of these hold:

- the id is that of the kept receipt;
- the loan exists and its `updated_at` is the one the return wrote;
- the medium exists, is not retired, is `available`, has no open loan, and has no further loan;
- the borrower's status is the one they had at the return.

It then sets the return date to empty, restores the loan status and notes exactly, and restores the medium status. Due and checkout date were never touched. No trace of the return remains, so history, patron report, and yearly statistics show none. The receipt is dropped after success or refusal, by legacy import, and by restore. Closed years lock acquisitions records, not loans, so they need no check.

"Changed" means changes that concern lending. Correcting a title or a location does not block Undo; this is why the medium's `updated_at` is not compared.

The renderer sends only the id. Alternative: the renderer holds the previous notes and status and sends them back. Rejected: it would let the renderer write arbitrary loan data. Alternative: a column or table for undone returns. Rejected: it needs a migration and changes backup and import checks, for a correction that matters for seconds.

### Undo stays until it is replaced or dismissed

The offer has no timer: a timer punishes slow and keyboard users and is hard to test. It survives changing screens, so staff can go and look before undoing. It ends when staff dismiss it, another return replaces it, the library is restored or imported, or the application closes (a reload in browser mode). Only the latest return can be undone; a stack of notices takes too much of a small screen.

The return notice is its own state, separate from `notice`, holding the return id and the title, so a language switch retranslates it. It renders outside the scrolling area so it is visible in a long list. Focus moves to Undo, so a keyboard user can reverse a slip and no second Enter lands on another row's Return. Return buttons ignore clicks with `event.detail > 1` and are disabled while busy, so a double click cannot return the next row's loan after the list closes up.

### The return note sits with the actions on the item page

A borrowed medium's page shows an optional "Return note" field, one row high so that the head still fits a small screen, beside Extend and Return in the page head. The page's Return uses its content. Rows in Loans and on the person page have no note field: their title opens the item page. Alternatives: a note dialog (brings the removed step back) and a field in the loan section below the fold (the button and its input would be apart).

### Extend and Return appear in Loans, on the person page, and on the item page

The item page keeps them as today. Current loans on the person page get them because a person at the desk often returns and borrows at once. One shared handler and one row component serve all of them. Media opened from Loans or the person page offer loan actions but no edit, delete, or retire, as media opened from the on-loan view do today.

### Loans is built from the data already loaded

The Loans screen uses `listBooks`: media with an open loan, their due date and borrower. It works in browser mode unchanged. Search reuses `searchMedia` for matching; the order stays by due date, then title, so overdue loans come first without a separate grouping. Opening Loans reloads, as the on-loan view does, so the overdue state is current. The Catalog view switch is hidden in browser mode, where only "all" would remain.

### The person page is a page, the edit form stays a form

Selecting a name in Patrons opens the person page; the row's Edit and Delete and the Add button stay. Edit on the page opens the existing form, and Save or Cancel returns to the page. Alternative: merge form and loans into one page. Rejected: an always-editable form invites accidental changes and makes every visit "form input". The page is rendered by Patrons; a medium opened from it shows the item page, and Back returns to the same person with the list state kept.

The page needs loans by patron id: add `listPatronLoans(patronId)`, sharing the query of the patron report and adding the item id.

### Lending several media is one transaction over the existing checkout

`checkoutMany(bookIds, patronId, { dueDays, notes })` accepts 1 to `MAX_COPIES` distinct ids and calls `checkout` for each inside one outer transaction, so no rule is written twice. An error for a medium rolls everything back and is returned as `{ itemId, code }`; a patron, period, or input error is thrown as today. This keeps "only codes cross IPC": the renderer already knows the id, and takes title and current status (on loan, damaged, lost, reserved, retired) from a reload to word the reason. Alternative: check all media first, then lend. Rejected: it duplicates the rules.

The media picker lists matches by title, author, inventory number, or ISBN with their status; only available, unretired ones can be added.

### The borrower is chosen with a Base UI combobox

`@base-ui/react` is already a dependency. The combobox starts with no value and is reset each time the checkout dialog opens. Typing highlights the first match, and Enter chooses it; editing the text clears the choice. Matching requires every typed word in the name or membership number. `listBorrowers` still returns active patrons only, now with the membership number to tell equal names apart, ordered by name.

### Unsaved input uses the existing Ctrl+F question

The return note, and on the person page the chosen media and note, register with `useUnsaved`. As `apply-paper-design` decides, only Ctrl+F asks; sidebar entries drop input as before. The person page's lending draft (person, chosen media, period, note) is held above the page, so that opening a medium from it and going Back, or editing the person, keeps it. Leaving for another person or screen drops it.

### Widths follow the existing rule

On the person page the loan tables span the workspace like other lists, and the details and lending form keep the reading width.

## Risks / Trade-offs

- [Return without confirmation invites slips] → Undo, focus on Undo, double-click guard.
- [Two quick returns, the first one wrong] → Only the latest can be undone; the medium is lent again from its page or the person page, which starts a new loan with a new due date.
- [Undo is lost when the application closes] → Accepted; the same as any unchanged return today.
- [Extend reorders the Loans list and the focused row may lose focus] → Restore focus to that row's Extend after the reload.
- [Many existing tests use the on-loan view, the drop-down, or the return dialog] → Each screen task updates the affected tests in the same commit.

## Acceptance without a spec scenario

"Existing suites pass and tests change only where a spec changed" (AC16) constrains how the change is delivered, not what a user can observe. It has no scenario; tasks verify it.

## Migration Plan

No data migration. Rollback reverts the commits; loans written by this change are ordinary loans.

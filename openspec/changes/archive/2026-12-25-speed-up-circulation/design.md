# Design

## Context

See `proposal.md` for motivation and dependency. The relevant current state:

- `electron/library.ts` holds `checkout`, `returnBook`, and `extendLoan`, each in `records.transaction`, which nests (savepoints). `returnBook` appends `Return note: ...` to the loan notes, sets the loan to `returned`, and the medium to `available`.
- `electron/main.ts` checks IPC arguments and passes only error codes to the renderer. `src/browser-api.ts` is the in-memory counterpart without notes.
- `listBooks` gives each medium its history with borrower names, but no patron id. Names are not unique. A patron report with loans exists, without item ids.
- `src/main.tsx` holds navigation, the media list with its on-loan view, the item page, and the checkout and return dialog. The borrower `select` is preset to the first person. There is one `notice` string, cleared on navigation and shown inside the scrolling `#main`.
- `src/screens/Patrons.tsx` shows the edit form above the list, between the search toolbar and the table. It is desktop only and keeps its query and form in its own state.

`apply-paper-design` is built and this change builds on it: one `screen` value in `src/main.tsx` for navigation; `listScroll`, which restores the scroll position of the Catalog list only, while every other screen starts at its top; Ctrl+F; `useUnsaved(draft, baseline)` with a discard dialog; the tokens in `src/theme.css`; the compact item page, rendered inline in `src/main.tsx`; `Status` deciding overdue from the loan history; and a coloured spine by category (`src/spine.ts`) before each title in the media list and on the item page. New screens take colours from those tokens only.

## Goals / Non-Goals

**Goals:**

- One return path, one Undo, and one set of Extend and Return behaviour for Loans, the person page, and the item page.
- Every lending rule stays in the library layer, unchanged, and every way of lending goes through it.

**Non-Goals:**

- A database schema change, an audit log of returns, Undo after the application was closed, or Undo for anything but a return.
- A person page or lending several media in browser mode.
- Lending several media from Catalog, or per-medium periods or notes.

## Decisions

### Undo is a receipt held by the library, not a schema change

`returnBook` returns an opaque return id. `Library` keeps in memory one receipt per medium, for its latest return since the application was opened: the return id, loan id, the loan's previous stored status and notes, the medium's previous status, the loan's `updated_at` as written by the return, the number of loans of the medium, and the borrower's status. One per medium is enough: an older return of the same medium is ruled out by the later loan. A receipt passes when all of these hold now:

- the loan exists and its `updated_at` is the one the return wrote;
- the medium exists, is not retired, is `available`, has no open loan, and has no further loan;
- the borrower's status is the one they had at the return.

The checks look at the current state only, so a medium marked damaged and then available again, a retirement that was undone, or a borrower reactivated passes. `undoReturn(id)` runs in one transaction and refuses with the new code `ERR_UNDO` when no receipt has that id or it does not pass. Otherwise it sets the return date to empty, restores the loan status and notes exactly, restores the medium status, and drops the receipt. Due and checkout date were never touched. No trace of the return remains in history, patron report, or yearly statistics. A refusal keeps the receipt. All receipts are dropped after a successful legacy import or restore; a cancelled or failed one keeps them. Closed years lock acquisitions records, not loans, so they need no check.

"Changed" means changes that concern lending. Correcting a title or a location does not block Undo; this is why the medium's `updated_at` is not compared.

The renderer sends only the id. Alternative: the renderer holds the previous notes and status and sends them back. Rejected: it would let the renderer write arbitrary loan data. Alternative: a column or table for undone returns. Rejected: it needs a migration and changes backup and import checks, for a correction made within one session.

### `listBooks` tells the item page whether Undo is possible

A medium whose receipt passes carries `undoReturn: <return id>` in `listBooks`, on desktop and in browser mode. The item page shows "Undo return" when it is present. The books are reloaded after every change already, so the button does not outlive its conditions and needs no call of its own. Alternative: a `canUndo(mediumId)` call. Rejected: a second state to keep in step.

### The notice names the latest return

The notice is its own state, separate from `notice`, holding the return id and the title, so a language switch retranslates it. It renders outside the scrolling area so it is visible in a long list, below it so that appearing moves no row under the pointer. A refused Undo turns it into the message naming the medium. It has no timer: a timer punishes slow and keyboard users. It survives changing screens and goes when dismissed, replaced by a newer return, used, undone from the item page, after a refusal, or after restore or import. After it goes, the item page is the way to undo. It does not fall back to an earlier return.

`SettingsScreen` restores without telling the app today. It gets an `onRestored` callback, called only when `restore()` returns true; `LegacyImport` already has `onImported`. Both remove the notice and reload the books.

### Every change to loans refreshes screens with their own data

The app keeps a loan revision number and raises it after each successful return, Undo, extension, and multiple lending. The person page loads `listPatronLoans` again when the number changes, and the books are reloaded as today. So Undo from the notice updates whichever screen is open. Alternative: remount the screen with a new key. Rejected: it loses scroll position and focus.

### Guards against accidental activation

Focus moves to Undo after a return, so that a keyboard user can reverse a slip and no further Enter lands on another row's Return. That makes a held or doubled Enter dangerous:

- Return and Undo ignore repeated key events (`event.repeat`).
- Undo ignores keyboard activation during the first 500 ms after the return moved focus to it. A double press falls well within that; reading which medium was returned takes longer, so deliberate Undo stays one Enter, with no extra key. Pointer clicks are not delayed. Alternative: focus the notice text so that Undo needs Tab first. Rejected: an extra key every time.
- Return ignores clicks with `event.detail > 1`, so a double click cannot return the next row's loan after the list closes up.
- Return and Undo are disabled while busy.

After an Undo, focus goes to something that changes nothing, such as the medium's title or the page, never to Return.

### The return note sits with the actions on the item page

A borrowed medium's page shows an optional "Return note" field, one row high so that the head still fits a small screen, beside Extend and Return in the page head, in browser mode too, although the test data keeps no notes. The page's Return uses its content. Rows in Loans and on the person page have no note field: their title opens the item page. Alternatives: a note dialog (brings the removed step back) and a field in the loan section below the fold (the button and its input would be apart).

### Extend and Return appear in Loans, on the person page, and on the item page

The item page keeps them as today. Current loans on the person page get them because a person at the desk often returns and borrows at once. One shared handler and one row component serve all of them. Media opened from Loans or the person page offer loan actions, "Undo return" included, but no edit, delete, retire, or "Undo retirement". For Ctrl+F such an item page is outside Catalog: it opens the view for all media with an empty search.

### Loans is built from the data already loaded

The Loans screen uses `listBooks`: media with an open loan, their due date and borrower. Its rows name the medium like the media list, with the spine of its category. It works in browser mode unchanged. Search reuses `searchMedia` for matching, and the result is sorted afterwards by local due date (`localDate`), then title. So exact number or ISBN hits do not jump the order, stored time zone offsets do not affect it, and overdue loans come first without a separate grouping. Opening Loans reloads, as the on-loan view does, so the overdue state is current. The Catalog view switch is hidden in browser mode, where only "all" would remain.

### The person page is a page, the edit form stays a form

Selecting a name in Patrons opens the person page; the row's Edit and Delete and the Add button stay. Edit on the page opens the existing form, and Save or Cancel returns to the page. Alternative: merge form and loans into one page. Rejected: an always-editable form invites accidental changes and makes every visit "form input". The page is rendered by Patrons; a medium opened from a current or past loan shows the item page, and Back returns to the same person with the list state kept. The item page replaces Patrons on screen, so the selected person, the list's query, and its scroll position are held by the app, not by Patrons. Delete on the page returns to Patrons.

The page needs loans by patron id: add `listPatronLoans(patronId)`, sharing the query of the patron report and adding the item id.

### Lending several media is one transaction over the existing checkout

`checkoutMany(bookIds, patronId, { dueDays, notes })` accepts 1 to `MAX_COPIES` distinct ids and calls `checkout` for each inside one outer transaction, so no rule is written twice. Calls run in the order of the collected list, so the first failing medium is the one reported. An error for a medium rolls everything back and is returned as `{ itemId, code }`; a patron, period, or input error is thrown as today. This keeps "only codes cross IPC": the renderer already knows the id, and takes title and current status (on loan, damaged, lost, reserved, retired) from a reload to word the reason. Alternative: check all media first, then lend. Rejected: it duplicates the rules.

The media picker lists matches by title, author, inventory number, or ISBN with their status; only available, unretired ones can be added. After a successful lending the collected list and note are cleared and a notice confirms how many media were lent.

### The borrower is chosen with a Base UI combobox

`@base-ui/react` is already a dependency. The combobox starts with no value and is reset each time the checkout dialog opens. Typing highlights the first match, and Enter chooses it; editing the text clears the choice. Matching requires every typed word in the name or membership number. `listBorrowers` still returns active patrons only, now with the membership number to tell equal names apart, ordered by name.

### Unsaved input uses the existing Ctrl+F question

The return note, and on the person page the chosen media and note, register with `useUnsaved`. As `apply-paper-design` decides, only Ctrl+F asks; sidebar entries drop input as before. The person page's lending draft (person, chosen media, period, note) is held above the page, so that opening a medium from it and going Back, or editing the person, keeps it. Leaving for another person or screen drops it.

### Widths follow the existing rule

On the person page the loan tables span the workspace like other lists, and the details and lending form keep the reading width.

## Risks / Trade-offs

- [Return without confirmation invites slips] → Undo from the notice or the item page, and the guards above.
- [An earlier slip is noticed only after further returns] → The medium's item page offers Undo; staff find it by title, or through the person's past loans.
- [Keyboard Undo within half a second is ignored] → Accepted; pressing again works.
- [Undo is lost when the application closes] → Accepted; the same as any unchanged return today.
- [Extend reorders the Loans list and the focused row may lose focus] → Restore focus to that row's Extend after the reload.
- [Many existing tests use the on-loan view, the drop-down, or the return dialog] → Each screen task updates the affected tests in the same commit.

## Acceptance without a spec scenario

"Existing suites pass and tests change only where a spec changed" (AC16) constrains how the change is delivered, not what a user can observe. It has no scenario; tasks verify it.

## Migration Plan

No data migration. Rollback reverts the commits; loans written by this change are ordinary loans.

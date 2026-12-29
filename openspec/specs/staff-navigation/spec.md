# staff-navigation Specification

## Purpose

Give library staff direct access to everyday workspaces and a coherent location for administrative tools.

## Requirements

### Requirement: Staff have one persistent primary navigation
The application SHALL provide one persistent primary sidebar with Catalog, Loans, and Patrons, followed by a Management group with Acquisitions, Reports, Stocktake, CSV files, Settings, and Migration, in that order. The Catalog entry SHALL open the shared media workspace with views for all media in the collection and, on desktop, retired media. The sidebar SHALL indicate the active workspace or tool, and there SHALL be no second persistent sidebar.

#### Scenario: Navigate between workspaces
- **WHEN** a staff member selects one of the sidebar entries
- **THEN** the selected workspace or tool opens and its entry is indicated as active
- **AND** it is shown from its top

#### Scenario: Switch media views
- **GIVEN** a staff member is in the shared media workspace on desktop
- **WHEN** they select the view for all media or retired media
- **THEN** the shared list shows the corresponding media without navigating to a separate primary workspace
- **AND** no view for media on loan is offered in Catalog

#### Scenario: Open an administrative tool
- **WHEN** a staff member selects a tool in the Management group, from any screen
- **THEN** the tool opens directly and its own sidebar entry is indicated as active
- **AND** no second persistent sidebar appears

#### Scenario: Display German translations
- **WHEN** a staff member selects German
- **THEN** the sidebar shows "Katalog", "Ausleihe", and "Personen", then the group "Verwaltung" with "Erwerbung", "Berichte", "Inventur", "CSV-Dateien", "Einstellungen", and "Migration"
- **AND** the active entry is indicated

#### Scenario: Display English translations
- **WHEN** a staff member selects English
- **THEN** the sidebar shows "Catalog", "Loans", and "Patrons", then the group "Management" with "Acquisitions", "Reports", "Stocktake", "CSV files", "Settings", and "Migration"
- **AND** the active entry is indicated

### Requirement: Catalog work is available in Catalog
The application SHALL let staff find, add, edit, and delete catalog records from the all-media view in the shared media workspace, subject to existing validation and deletion restrictions. Staff SHALL be able to edit the record already open without navigating to a separate management workspace.

#### Scenario: Edit the open catalog record
- **GIVEN** a catalog record is open in the all-media view
- **WHEN** a staff member chooses to edit it and saves valid changes
- **THEN** the record is updated without switching to a separate management destination

#### Scenario: Add or delete a catalog record
- **WHEN** a staff member adds or deletes a record from the all-media view
- **THEN** the existing validation, confirmation, and restrictions apply

### Requirement: Person work is available in Patrons
The application SHALL let staff find, add, edit, and delete person records directly in Patrons, subject to existing validation and deletion restrictions, without a separate management mode. On desktop, selecting a person SHALL open that person's page, from which staff can edit and delete the record. Browser mode SHALL offer no person page.

#### Scenario: Manage a person
- **WHEN** a staff member finds a person in Patrons and edits the record
- **THEN** the staff member can save valid changes there without switching to a separate management destination

#### Scenario: Delete a person with loan history
- **WHEN** a staff member confirms deletion of a person with linked loan history
- **THEN** the application rejects the deletion under the existing restriction

#### Scenario: Open a person
- **WHEN** a staff member selects a person's name in Patrons
- **THEN** the person page shows their name, membership number, status, and contact details

#### Scenario: Edit from the person page
- **GIVEN** a person page is open
- **WHEN** a staff member chooses Edit and then saves or cancels
- **THEN** the same person page is shown with the current details

#### Scenario: Patrons in browser mode
- **WHEN** a staff member opens Patrons in browser mode
- **THEN** no person records or person page are offered

### Requirement: Circulation remains available in relevant workspaces
The application SHALL support checkout in the shared media workspace and on the person page, and return and renewal there and in Loans, without a separate management mode. A medium opened from Loans or a person page SHALL offer its loan actions but no catalog editing, deletion, retirement, or undoing of a retirement.

#### Scenario: Manage an existing loan
- **WHEN** a staff member opens Loans
- **THEN** each open loan can be renewed or returned there

#### Scenario: Circulate from a catalog record
- **WHEN** a staff member opens a catalog record in the shared media workspace
- **THEN** the existing applicable checkout, return, and renewal actions remain available
- **AND** existing availability checks, loan periods, and notes continue to apply

#### Scenario: Open a medium from Loans
- **WHEN** a staff member selects a medium's title in Loans
- **THEN** its page offers Return and Extend, and no Edit, Delete, or Retire

#### Scenario: Delete from the person page
- **GIVEN** the page of a person without loan history
- **WHEN** a staff member chooses Delete and confirms
- **THEN** the person is deleted and Patrons is shown

### Requirement: Existing safety and capability boundaries remain intact
The application SHALL preserve existing migration notices and behavior, backup and restore safeguards, and desktop versus browser capability boundaries when navigating to relocated functions.

#### Scenario: Open legacy migration
- **WHEN** a staff member opens Migration in the desktop application
- **THEN** the existing privacy, export-format, replacement, backup, preview, and confirmation notices and behavior remain available

#### Scenario: Use browser mode
- **WHEN** a staff member opens a workspace or tool in browser mode
- **THEN** desktop-only functions do not become available through the browser
- **AND** existing fictional-data identification and circulation behavior remain intact

### Requirement: Administrative tools open directly from the sidebar
The application SHALL open each administrative tool from its sidebar entry without an intermediate overview page. Migration SHALL remain distinct from CSV files, and backup and restore SHALL remain in Settings.

#### Scenario: Move between tools
- **GIVEN** a staff member has a tool open
- **WHEN** they select another tool in the sidebar
- **THEN** that tool opens without an overview page in between

#### Scenario: Find backup and legacy migration
- **WHEN** a staff member looks at the Management group
- **THEN** Migration is a separate entry from CSV files
- **AND** backup and restore are available within Settings

### Requirement: The application starts ready to search the catalog
The application SHALL start in the view for all media with the catalog search field focused.

#### Scenario: Search immediately after start
- **WHEN** a staff member starts the application and types without clicking
- **THEN** the typed text appears in the catalog search field and filters the list

### Requirement: A keyboard shortcut opens catalog search
The application SHALL move to the catalog search field and select its text when a staff member presses Ctrl+F on any screen with no dialog open. If an open form or editor holds changed input, the application SHALL first ask whether to discard it. Declining SHALL keep the screen, the input, and the focus.

#### Scenario: Use the shortcut outside Catalog
- **GIVEN** a staff member is in Loans, Patrons, a person page, or an administrative tool and has changed no input
- **WHEN** they press Ctrl+F
- **THEN** the view for all media opens with an empty, focused search field

#### Scenario: Use the shortcut on an item page
- **GIVEN** a staff member opened a record from a searched Catalog list
- **WHEN** they press Ctrl+F
- **THEN** the list returns in the same media view with the search text kept and selected

#### Scenario: Use the shortcut on a medium opened from Loans or a person page
- **GIVEN** a staff member searched the Catalog, then opened a medium from Loans or from a person page
- **WHEN** they press Ctrl+F
- **THEN** the view for all media opens with an empty, focused search field

#### Scenario: Use the shortcut in the list
- **GIVEN** the media list is scrolled down
- **WHEN** a staff member presses Ctrl+F
- **THEN** the search field is visible and focused with its text selected
- **AND** the media view and filters are unchanged

#### Scenario: Decline to discard changed input
- **GIVEN** the catalog editor, patron form, settings, CSV files, or an acquisitions form holds changed input and a field has focus
- **WHEN** a staff member presses Ctrl+F and declines to discard
- **THEN** the same screen is shown with the input unchanged
- **AND** the same field has focus

#### Scenario: Discard changed input
- **GIVEN** an open form or editor holds changed input
- **WHEN** a staff member presses Ctrl+F and confirms discarding
- **THEN** the input is discarded and the catalog search field is focused

#### Scenario: Unsaved lending input
- **GIVEN** a typed return note on an item page, or media collected on a person page whose person may borrow
- **WHEN** a staff member presses Ctrl+F
- **THEN** the application asks whether to discard the input

#### Scenario: Use the shortcut with unchanged input
- **GIVEN** a form or editor is open and its input is unchanged
- **WHEN** a staff member presses Ctrl+F
- **THEN** the catalog search field is focused without a question

#### Scenario: Use the shortcut while a dialog is open
- **WHEN** a staff member presses Ctrl+F while a checkout, retirement, or discard dialog is open
- **THEN** the dialog stays open and the screen does not change

### Requirement: Returning from a record restores the list
The application SHALL return from a record to where it was opened: the media list, Loans, or a person page. It SHALL restore the media view, search text, availability filter, and scroll position, and likewise when returning from a person page to Patrons.

#### Scenario: Go back from a record far down the list
- **GIVEN** a staff member searched and filtered the list, scrolled down, and opened a record
- **WHEN** they choose Back
- **THEN** the same view, search text, and filter are shown at the same scroll position

#### Scenario: Open a record from a scrolled list
- **WHEN** a staff member opens a record from a scrolled list
- **THEN** the item page starts at its top

#### Scenario: Go back to Loans
- **GIVEN** a staff member searched Loans, scrolled, and opened a medium
- **WHEN** they choose Back
- **THEN** Loans is shown with the same search text at the same scroll position

#### Scenario: Go back to a person
- **GIVEN** a staff member collected media on a person page and opened one of the person's current loans
- **WHEN** they choose Back
- **THEN** the same person page is shown with the media still collected

#### Scenario: Go back to Patrons
- **WHEN** a staff member leaves a person page with Back
- **THEN** Patrons is shown with the same search text at the same scroll position

# Spec Delta

## MODIFIED Requirements

### Requirement: Staff have one persistent primary navigation
The application SHALL provide one persistent primary sidebar with Catalog, Loans, and Patrons, followed by a Management group with Acquisitions, Reports, CSV files, Settings, and Migration, in that order. The Catalog entry SHALL open the shared media workspace with views for all media in the collection and, on desktop, retired media. The sidebar SHALL indicate the active workspace or tool, and there SHALL be no second persistent sidebar.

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
- **THEN** the sidebar shows "Katalog", "Ausleihe", and "Personen", then the group "Verwaltung" with "Erwerbung", "Berichte", "CSV-Dateien", "Einstellungen", and "Migration"
- **AND** the active entry is indicated

#### Scenario: Display English translations
- **WHEN** a staff member selects English
- **THEN** the sidebar shows "Catalog", "Loans", and "Patrons", then the group "Management" with "Acquisitions", "Reports", "CSV files", "Settings", and "Migration"
- **AND** the active entry is indicated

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

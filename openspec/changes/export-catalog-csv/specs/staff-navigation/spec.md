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

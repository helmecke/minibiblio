# Spec Delta

## MODIFIED Requirements

### Requirement: Staff have one persistent primary navigation
The application SHALL provide one persistent primary sidebar with Catalog, Loans, and Patrons, followed by a Management group with Acquisitions, Reports, Stocktake, CSV import, Settings, and Migration, in that order. The Catalog entry SHALL open the shared media workspace with views for all media in the collection and, on desktop, retired media. The sidebar SHALL indicate the active workspace or tool, and there SHALL be no second persistent sidebar.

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
- **THEN** the sidebar shows "Katalog", "Ausleihe", and "Personen", then the group "Verwaltung" with "Erwerbung", "Berichte", "Inventur", "CSV-Import", "Einstellungen", and "Migration"
- **AND** the active entry is indicated

#### Scenario: Display English translations
- **WHEN** a staff member selects English
- **THEN** the sidebar shows "Catalog", "Loans", and "Patrons", then the group "Management" with "Acquisitions", "Reports", "Stocktake", "CSV import", "Settings", and "Migration"
- **AND** the active entry is indicated

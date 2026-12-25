# Spec Delta

## MODIFIED Requirements

### Requirement: Staff have one persistent primary navigation
The application SHALL provide one persistent primary sidebar with Catalog, Patrons, and Management in that order. The Catalog entry SHALL open the shared media workspace, which SHALL provide views for all catalog media in the current collection, for media currently on loan, and, in the desktop application, for retired media. The sidebar SHALL indicate the active workspace and SHALL NOT display a second persistent sidebar.

#### Scenario: Navigate between workspaces
- **WHEN** a staff member selects one of the primary entries
- **THEN** the selected workspace opens and its primary entry is indicated as active

#### Scenario: Switch media views
- **GIVEN** a staff member is in the shared media workspace
- **WHEN** they select the view for all media, media currently on loan, or retired media
- **THEN** the shared list shows the corresponding media without navigating to a separate primary workspace

#### Scenario: Open an administrative tool
- **WHEN** a staff member opens an administrative tool
- **THEN** Management remains selected in the primary sidebar
- **AND** no second persistent sidebar appears

#### Scenario: Display German translations
- **WHEN** a staff member selects German
- **THEN** the primary labels include "Katalog", "Personen", and "Verwaltung"
- **AND** the administrative tool labels are "Berichte", "Erwerbung", "CSV-Import", "Einstellungen", and "Migration"

### Requirement: Management presents administrative tools
The application SHALL provide a full-width Management overview linking to Reports, Acquisitions, CSV import, Settings, and Migration. Migration SHALL remain distinct from CSV import, and backup and restore SHALL remain in Settings.

#### Scenario: Open and return from a tool
- **WHEN** a staff member opens any tool from Management
- **THEN** the tool occupies the workspace with Management selected
- **AND** the existing header or breadcrumb provides a way back to the Management overview

#### Scenario: Find backup and legacy migration
- **WHEN** a staff member visits the Management overview
- **THEN** Migration is a separate choice from CSV import
- **AND** backup and restore are available within Settings

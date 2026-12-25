# staff-navigation Specification

## Purpose

Give library staff direct access to everyday workspaces and a coherent location for administrative tools.

## Requirements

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
The application SHALL let staff find, add, edit, and delete person records directly in Patrons, subject to existing validation and deletion restrictions, without a separate management mode.

#### Scenario: Manage a person
- **WHEN** a staff member finds a person in Patrons and edits the record
- **THEN** the staff member can save valid changes there without switching to a separate management destination

#### Scenario: Delete a person with loan history
- **WHEN** a staff member confirms deletion of a person with linked loan history
- **THEN** the application rejects the deletion under the existing restriction

### Requirement: Circulation remains available in relevant workspaces
The application SHALL support existing checkout, return, and renewal workflows in the shared media workspace, including loan management in the view for media currently on loan, without a separate management mode.

#### Scenario: Manage an existing loan
- **WHEN** a staff member opens an active loan in the view for media currently on loan
- **THEN** the staff member can renew it or record its return using the existing workflow

#### Scenario: Circulate from a catalog record
- **WHEN** a staff member opens a catalog record in the shared media workspace
- **THEN** the existing applicable checkout, return, and renewal actions remain available
- **AND** existing availability checks, loan periods, notes, and confirmations continue to apply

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

### Requirement: Existing safety and capability boundaries remain intact
The application SHALL preserve existing migration notices and behavior, backup and restore safeguards, and desktop versus browser capability boundaries when navigating to relocated functions.

#### Scenario: Open legacy migration
- **WHEN** a staff member opens Migration in the desktop application
- **THEN** the existing privacy, export-format, replacement, backup, preview, and confirmation notices and behavior remain available

#### Scenario: Use browser mode
- **WHEN** a staff member opens a workspace or tool in browser mode
- **THEN** desktop-only functions do not become available through the browser
- **AND** existing fictional-data identification and circulation behavior remain intact

# Spec Delta

## MODIFIED Requirements

### Requirement: Staff have one persistent primary navigation
The application SHALL provide one persistent primary sidebar with Catalog, Patrons, and Management in that order. The Catalog entry SHALL open the shared media workspace, which SHALL provide views for all catalog media and for media currently on loan. The sidebar SHALL indicate the active workspace and SHALL NOT display a second persistent sidebar.

#### Scenario: Navigate between workspaces
- **WHEN** a staff member selects one of the primary entries
- **THEN** the selected workspace opens and its primary entry is indicated as active

#### Scenario: Switch media views
- **GIVEN** a staff member is in the shared media workspace
- **WHEN** they select the view for all media or media currently on loan
- **THEN** the shared list shows the corresponding media without navigating to a separate primary workspace

#### Scenario: Open an administrative tool
- **WHEN** a staff member opens an administrative tool
- **THEN** Management remains selected in the primary sidebar
- **AND** no second persistent sidebar appears

#### Scenario: Display German translations
- **WHEN** a staff member selects German
- **THEN** the primary labels include "Katalog", "Personen", and "Verwaltung"
- **AND** the administrative tool labels are "Berichte", "CSV-Import", "Einstellungen", and "Migration"

### Requirement: Catalog work is available in Catalog
The application SHALL let staff find, add, edit, and delete catalog records from the all-media view in the shared media workspace, subject to existing validation and deletion restrictions. Staff SHALL be able to edit the record already open without navigating to a separate management workspace.

#### Scenario: Edit the open catalog record
- **GIVEN** a catalog record is open in the all-media view
- **WHEN** a staff member chooses to edit it and saves valid changes
- **THEN** the record is updated without switching to a separate management destination

#### Scenario: Add or delete a catalog record
- **WHEN** a staff member adds or deletes a record from the all-media view
- **THEN** the existing validation, confirmation, and restrictions apply

### Requirement: Circulation remains available in relevant workspaces
The application SHALL support existing checkout, return, and renewal workflows in the shared media workspace, including loan management in the view for media currently on loan, without a separate management mode.

#### Scenario: Manage an existing loan
- **WHEN** a staff member opens an active loan in the view for media currently on loan
- **THEN** the staff member can renew it or record its return using the existing workflow

#### Scenario: Circulate from a catalog record
- **WHEN** a staff member opens a catalog record in the shared media workspace
- **THEN** the existing applicable checkout, return, and renewal actions remain available
- **AND** existing availability checks, loan periods, notes, and confirmations continue to apply

## REMOVED Requirements

### Requirement: Loans is a separate primary navigation entry
**Reason**: Loans becomes a filter/view within the shared media workspace rather than a separate primary destination.
**Migration**: Staff select the on-loan view within Catalog to see and manage active loans.

# Spec Delta

## MODIFIED Requirements

### Requirement: Existing libraries upgrade without changing records
The desktop application SHALL upgrade an existing library to support acquisitions, covers and shelving details after making a safety copy, without changing existing records. If the safety copy or the upgrade fails, every record SHALL remain as it was, in the last library format that was completed.

#### Scenario: Open an existing library
- **GIVEN** a library from before shelving details, with acquisitions data and covers
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records including acquisitions data and covers are unchanged and no copy has a call number, recommended age, series or volume

#### Scenario: Open a library from before acquisitions
- **GIVEN** a library from an application version without acquisitions
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records are unchanged, every copy's origin is not recorded, no copy is retired, no medium has a cover and no copy has shelving details

#### Scenario: Interrupted upgrade
- **WHEN** the upgrade is interrupted and the application is started again
- **THEN** the upgrade completes without overwriting the safety copy

#### Scenario: Failed upgrade
- **GIVEN** a library from the last format before shelving details
- **WHEN** the upgrade fails before it is finished
- **THEN** the library is still in that format with unchanged records

#### Scenario: Failure late in a long upgrade
- **GIVEN** a library from before acquisitions or covers
- **WHEN** the step that adds shelving details fails
- **THEN** all records are unchanged, the library is in the format completed before that step
- **AND** once the cause of the failure is gone, the next start finishes the upgrade

## ADDED Requirements

### Requirement: Shelving details follow backup, restore and import
A backup SHALL contain every copy's call number, recommended age, series and volume, and restoring it SHALL bring them back. Restoring a backup from before shelving details and importing a legacy export SHALL leave them empty.

#### Scenario: Back up and restore
- **GIVEN** copies with shelving details
- **WHEN** a backup is made, the details are changed and the backup is restored
- **THEN** every copy has the details it had at backup time

#### Scenario: Restore a backup from before shelving details
- **GIVEN** a library with shelving details
- **WHEN** a staff member restores a backup from before shelving details
- **THEN** a safety copy is made, the backup's records and covers are restored and no copy has shelving details

#### Scenario: Legacy import
- **WHEN** a staff member imports a legacy export
- **THEN** no imported copy has shelving details

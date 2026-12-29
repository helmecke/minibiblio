# Spec Delta

## MODIFIED Requirements

### Requirement: Existing libraries upgrade without changing records
The desktop application SHALL upgrade an existing library to support acquisitions, covers, shelving details and stocktakes after making a safety copy, without changing existing records. If the safety copy or the upgrade fails, every record SHALL remain as it was, in the last library format that was completed.

#### Scenario: Open an existing library
- **GIVEN** a library from before shelving details, with acquisitions data and covers
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records including acquisitions data and covers are unchanged, no copy has a call number, recommended age, series or volume, and there is no stocktake

#### Scenario: Open a library from before stocktaking
- **GIVEN** a library from before stocktaking, with shelving details
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records including shelving details are unchanged and there is no stocktake

#### Scenario: Open a library from before acquisitions
- **GIVEN** a library from an application version without acquisitions
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records are unchanged, every copy's origin is not recorded, no copy is retired, no medium has a cover, no copy has shelving details and there is no stocktake

#### Scenario: Interrupted upgrade
- **WHEN** the upgrade is interrupted and the application is started again
- **THEN** the upgrade completes without overwriting the safety copy

#### Scenario: Failed upgrade
- **GIVEN** a library from the last format before shelving details
- **WHEN** the step that adds shelving details fails
- **THEN** the library is still in that format with unchanged records

#### Scenario: Safety copy cannot be written
- **WHEN** the safety copy before the step that adds shelving details cannot be written
- **THEN** the library is unchanged and, once it can be written, the next start finishes the upgrade

#### Scenario: Unusable safety copy from an earlier attempt
- **GIVEN** a safety copy of a step that cannot be read or does not match the library
- **WHEN** the new version opens the library
- **THEN** that copy is kept unchanged, a second one is written and the upgrade completes

#### Scenario: Failure late in a long upgrade
- **GIVEN** a library from before acquisitions or covers
- **WHEN** the step that adds shelving details fails
- **THEN** all records are unchanged, the library is in the format completed before that step
- **AND** once the cause of the failure is gone, the next start finishes the upgrade

#### Scenario: Failure of the stocktaking step
- **GIVEN** a library from before shelving details
- **WHEN** the step that adds stocktakes fails
- **THEN** all records are unchanged, the library is in the format with shelving details
- **AND** once the cause of the failure is gone, the next start finishes the upgrade

## ADDED Requirements

### Requirement: Stocktakes belong to the library
Backup and restore SHALL include the running and the finished stocktakes, with the kept entries of the running one. Restoring a backup from before stocktaking, and a legacy import, SHALL leave none, and legacy import SHALL say so beforehand. A backup with stocktake data the application cannot show SHALL be refused before anything is replaced.

#### Scenario: Backup with damaged stocktake data
- **GIVEN** a backup whose finished result or a date is missing or of the wrong kind, or that holds two running stocktakes
- **WHEN** a staff member restores it
- **THEN** it is refused and the library is unchanged

#### Scenario: Back up and restore
- **GIVEN** a library with a finished and a running stocktake with a kept entry
- **WHEN** a backup is made, the stocktake is continued and the backup is restored
- **THEN** both stocktakes are as they were at backup time

#### Scenario: Restore a backup from before stocktaking
- **GIVEN** a library with a running stocktake
- **WHEN** a staff member restores a backup from before stocktaking
- **THEN** a safety copy is made, everything the backup holds is restored and there is no stocktake

#### Scenario: Restore fails
- **GIVEN** a library with a running stocktake
- **WHEN** a restore fails
- **THEN** the records and the stocktake are unchanged

#### Scenario: Legacy import
- **GIVEN** a library with stocktakes
- **WHEN** a staff member confirms a legacy import
- **THEN** the safety copy holds them and the imported library has none

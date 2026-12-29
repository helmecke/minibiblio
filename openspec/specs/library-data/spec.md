# library-data Specification

## Purpose

State what happens to stored library data on application upgrade, backup, restore and legacy import.

## Requirements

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

### Requirement: An upgrade never replaces an earlier safety copy
If a safety copy from an earlier upgrade exists and does not match the library being upgraded, the application SHALL write an additional safety copy under a new name, keep the earlier one unchanged and complete the upgrade.

#### Scenario: Upgrade, roll back, upgrade again
- **GIVEN** a library that was upgraded, put back to its safety copy and then changed with the previous version
- **WHEN** the new version opens it
- **THEN** a second safety copy holds the changed records, the first is unchanged and the upgrade completes

### Requirement: Backups contain all library data
A backup SHALL be one file containing all acquisitions records, invoice files, retirements, closed years with their summaries and stored covers together with the other library data, and restoring it SHALL bring all of them back. For a cover from the German National Library it SHALL contain only the reference.

#### Scenario: Back up and restore
- **GIVEN** a library with invoices and files, donations, money entries, a retirement, a closed year and covers from every source
- **WHEN** a backup is made, the data is changed and the backup is restored
- **THEN** the data equals the state at backup time, and the files and stored covers have identical contents

### Requirement: Earlier backups remain restorable
The application SHALL restore backups made by earlier versions with or without acquisitions data. Data a backup's version did not know SHALL be absent from the restored library.

#### Scenario: Restore an earlier backup
- **GIVEN** a library with acquisitions data and covers
- **WHEN** a staff member restores a backup from a version without acquisitions
- **THEN** a safety copy is made, the backup's records are restored and there are no acquisitions records, retirements, closed years or covers

#### Scenario: Restore a backup from before covers
- **GIVEN** a library with covers
- **WHEN** a staff member restores a backup from the version with acquisitions but without covers
- **THEN** a safety copy is made, the backup's records and acquisitions data are restored and no medium has a cover

### Requirement: Legacy import replaces acquisitions data
Legacy import SHALL warn that acquisitions data, invoice files, retirements, closed years and covers are removed, make the existing safety copy, and then replace the whole library. The accepted legacy export format SHALL NOT gain the retired state.

#### Scenario: Import over acquisitions data
- **GIVEN** a library with acquisitions data, a closed year and covers
- **WHEN** a staff member confirms a legacy import
- **THEN** the safety copy holds the earlier data and the imported library has no acquisitions records, retirements, closed years or covers

#### Scenario: Export with a retired status
- **WHEN** a legacy export contains a copy with the status "retired"
- **THEN** the import is refused as an unknown status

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

### Requirement: A backup that cannot be restored is refused before anything changes
The application SHALL refuse, as an invalid backup and before it makes a safety copy or replaces anything, a file that is no database, a truncated or damaged database, and a backup whose call number, series or volume is neither empty nor text, or whose recommended age is neither empty nor a whole number from 0 to 99.

#### Scenario: Invalid shelving details
- **GIVEN** a backup holding the age 1.5 or a call number that is not text
- **WHEN** a staff member restores it
- **THEN** it is refused as invalid, no safety copy is made and the library is unchanged

#### Scenario: Truncated or foreign file
- **WHEN** a staff member restores a truncated backup or a file that is no database
- **THEN** it is refused as invalid and the library is unchanged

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

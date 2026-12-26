# library-data Specification

## Purpose

State what happens to stored library data on application upgrade, backup, restore and legacy import.

## Requirements

### Requirement: Existing libraries upgrade without changing records
The desktop application SHALL upgrade an existing library to support acquisitions and covers after making a safety copy, without changing existing records. If the safety copy or the upgrade fails, the library SHALL remain as it was.

#### Scenario: Open an existing library
- **GIVEN** a library from the previous application version, with acquisitions data
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records including acquisitions data are unchanged and no medium has a cover

#### Scenario: Open a library from before acquisitions
- **GIVEN** a library from an application version without acquisitions
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records are unchanged, every copy's origin is not recorded, no copy is retired and no medium has a cover

#### Scenario: Interrupted upgrade
- **WHEN** the upgrade is interrupted and the application is started again
- **THEN** the upgrade completes without overwriting the safety copy

#### Scenario: Failed upgrade
- **WHEN** the upgrade fails before it is finished
- **THEN** the library is still in the previous version with unchanged records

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

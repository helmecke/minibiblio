# library-data Specification

## Purpose

State what happens to stored library data on application upgrade, backup, restore and legacy import.

## Requirements

### Requirement: Existing libraries upgrade without changing records
The desktop application SHALL upgrade an existing library to support acquisitions after making a safety copy, without changing existing records. If the safety copy or the upgrade fails, the library SHALL remain as it was.

#### Scenario: Open an existing library
- **GIVEN** a library from the previous application version
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records are unchanged, every copy's origin is not recorded and no copy is retired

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
A backup SHALL be one file containing all acquisitions records, invoice files, retirements and closed years with their summaries together with the other library data, and restoring it SHALL bring all of them back.

#### Scenario: Back up and restore
- **GIVEN** a library with invoices and files, donations, money entries, a retirement and a closed year
- **WHEN** a backup is made, the data is changed and the backup is restored
- **THEN** the data equals the state at backup time, and the files have identical contents

### Requirement: Earlier backups remain restorable
The application SHALL restore backups made by the previous version. Because they hold no acquisitions data, the restored library SHALL have none.

#### Scenario: Restore an earlier backup
- **GIVEN** a library with acquisitions data
- **WHEN** a staff member restores a backup from the previous version
- **THEN** a safety copy is made, the backup's records are restored and there are no acquisitions records, retirements or closed years

### Requirement: Legacy import replaces acquisitions data
Legacy import SHALL warn that acquisitions data, invoice files, retirements and closed years are removed, make the existing safety copy, and then replace the whole library. The accepted legacy export format SHALL NOT gain the retired state.

#### Scenario: Import over acquisitions data
- **GIVEN** a library with acquisitions data and a closed year
- **WHEN** a staff member confirms a legacy import
- **THEN** the safety copy holds the earlier data and the imported library has no acquisitions records, retirements or closed years

#### Scenario: Export with a retired status
- **WHEN** a legacy export contains a copy with the status "retired"
- **THEN** the import is refused as an unknown status

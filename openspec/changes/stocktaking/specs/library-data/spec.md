# Spec Delta

## ADDED Requirements

### Requirement: Stocktakes belong to the library
The application SHALL upgrade an existing library to support stocktakes after making a safety copy, without changing its records. Backup and restore SHALL include the running and the finished stocktakes. A restored earlier backup and a legacy import SHALL leave none, and legacy import SHALL say so beforehand.

#### Scenario: Upgrade
- **GIVEN** a library from the previous application version
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records are unchanged and there is no stocktake

#### Scenario: Back up and restore
- **GIVEN** a library with a finished and a running stocktake
- **WHEN** a backup is made, the stocktake is continued and the backup is restored
- **THEN** both stocktakes are as they were at backup time

#### Scenario: Restore an earlier backup
- **GIVEN** a library with stocktakes
- **WHEN** a staff member restores a backup from an earlier version
- **THEN** a safety copy is made and there is no stocktake

#### Scenario: Legacy import
- **GIVEN** a library with stocktakes
- **WHEN** a staff member confirms a legacy import
- **THEN** the safety copy holds them and the imported library has none

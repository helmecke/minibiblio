# Spec Delta

## ADDED Requirements

### Requirement: Stocktakes belong to the library
The application SHALL upgrade an existing library to support stocktakes after making a safety copy, without changing its records. Backup and restore SHALL include the running and the finished stocktakes. Restoring a backup from before stocktaking, and a legacy import, SHALL leave none, and legacy import SHALL say so beforehand.

#### Scenario: Upgrade
- **GIVEN** a library from the previous application version
- **WHEN** the new version opens it
- **THEN** a safety copy of the previous state exists, all records are unchanged and there is no stocktake

#### Scenario: Back up and restore
- **GIVEN** a library with a finished and a running stocktake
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

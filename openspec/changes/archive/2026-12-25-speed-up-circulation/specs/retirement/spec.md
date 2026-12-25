# Spec Delta

## MODIFIED Requirements

### Requirement: The selection survives search and filtering
Changing the search or the availability filter SHALL keep the selection. The application SHALL show how many selected copies are currently not displayed. Opening a record and returning SHALL keep it. Leaving for another media view or workspace SHALL clear it, as SHALL retiring the selection.

#### Scenario: Search between selections
- **GIVEN** one selected copy
- **WHEN** a staff member searches for another copy and selects it
- **THEN** two copies are selected, one of them reported as not displayed, and the dialog lists both

#### Scenario: Open a record and return
- **GIVEN** selected copies
- **WHEN** a staff member opens a record and goes back to the list
- **THEN** the same copies are selected

#### Scenario: Switch view
- **GIVEN** selected copies
- **WHEN** a staff member switches to Loans or the retired view and back to all media
- **THEN** no copy is selected

# Spec Delta

## ADDED Requirements

### Requirement: A copy can record where it belongs and for whom
The desktop catalog form SHALL let staff enter for each copy an optional call number (at most 50 characters), recommended minimum age (whole years from 0 to 99), series (at most 255 characters) and volume (at most 20 characters), in the selected language. Surrounding spaces SHALL be removed. Other copies SHALL NOT change.

#### Scenario: Enter the details
- **WHEN** a staff member saves a book with call number "Kri Lin", age 12, series "Kalle Blomquist" and volume "2"
- **THEN** the copy keeps all four, also after restarting the application

#### Scenario: Leave them empty
- **WHEN** a staff member saves a medium without any of the four
- **THEN** it is saved

#### Scenario: Age that is not allowed
- **WHEN** a staff member tries to save an age of 100, a negative age or an age with decimals
- **THEN** nothing is saved and the form keeps the input

#### Scenario: Volume that is no number
- **WHEN** a staff member saves the volume "3a"
- **THEN** the copy shows "3a"

#### Scenario: CSV update without these values
- **WHEN** a CSV import in update mode matches a copy with shelving details and supplies no values for them
- **THEN** the details stay as they were

### Requirement: The item page shows the shelving details that are filled
The desktop item page SHALL show the call number, recommended age, series and volume of a copy among its details when filled, and SHALL show nothing, not even a label, for an empty one.

#### Scenario: Some details filled
- **GIVEN** a copy with a call number and no age, series or volume
- **WHEN** a staff member opens it
- **THEN** the call number is shown and there is no entry for age, series or volume

#### Scenario: Age zero
- **GIVEN** a copy with the recommended age 0
- **WHEN** a staff member opens it
- **THEN** the age 0 is shown

### Requirement: The form suggests call numbers and series in use
The catalog form SHALL suggest, while staff type a call number or a series, values already recorded on copies in the current collection, and SHALL accept any other value. It SHALL NOT make up a call number.

#### Scenario: Reuse a series
- **GIVEN** a copy in the series "Die drei ???"
- **WHEN** a staff member types "Die" as the series of another medium
- **THEN** "Die drei ???" is offered and can be chosen

#### Scenario: New call number
- **WHEN** a staff member types a call number no copy has
- **THEN** it is saved as typed

### Requirement: A further copy keeps the shelving details
"Add another copy" SHALL take over the call number, recommended age, series and volume of the copy it starts from, and staff SHALL be able to change them before saving.

#### Scenario: Second copy of a volume
- **GIVEN** a copy with all four details
- **WHEN** a staff member chooses "Add another copy" on it
- **THEN** the form for the new copy holds the same four values

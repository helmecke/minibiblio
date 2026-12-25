# Spec Delta

## MODIFIED Requirements

### Requirement: Lists show current result context in their header
The shared media list SHALL show the number of displayed media, and the Loans list the number of displayed loans, in its content header rather than a table footer.

#### Scenario: Filter a list
- **WHEN** a user filters the shared media list by view, search terms, or availability
- **THEN** its content header shows the number of media matching the active filters
- **AND** no separate table footer displays that count

#### Scenario: Search the loans
- **WHEN** a user searches the Loans list
- **THEN** its content header shows the number of matching loans

### Requirement: Browser test data is identified
The shared media list and the Loans list SHALL identify their contents as fictional when using browser test data.

#### Scenario: View a list in browser mode
- **WHEN** a user opens the shared media list or Loans in browser mode
- **THEN** the content header identifies the displayed records as fictional

### Requirement: Screen content avoids redundant introductions
The application SHALL omit separate introductory page-heading blocks and the browser demo banner while preserving functional headings, detail actions, and safety notices.

#### Scenario: Open the catalog or loans list
- **WHEN** a user opens the shared media list or Loans
- **THEN** the list content appears without a separate introductory page-heading block or browser demo banner
- **AND** the list retains its functional heading and search control

### Requirement: Catalog and loans list panel has square corners
The shared media list panel and the Loans list panel SHALL have square outer corners.

#### Scenario: View a media list
- **WHEN** a user opens the shared media list or Loans
- **THEN** the list panel has square outer corners

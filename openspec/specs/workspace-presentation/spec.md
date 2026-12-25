# workspace-presentation Specification

## Purpose

Provide a space-efficient library workspace with persistent navigation and clear catalog and loan list context.

## Requirements

### Requirement: Workspace content uses available width
The application SHALL present screen content across the available workspace width without outer main-content padding or margins.

#### Scenario: Open a library screen
- **WHEN** a user opens a library screen
- **THEN** its main content area spans the workspace width without an outer main-content margin or padding

### Requirement: Workspace chrome remains visible during content scrolling
The application SHALL keep the main header, footer, and sidebar in place while the main content scrolls.

#### Scenario: Scroll a long catalog
- **GIVEN** catalog content is taller than the available main content area
- **WHEN** the user scrolls through the catalog
- **THEN** the main header, footer, and sidebar remain in place
- **AND** the catalog content remains reachable by scrolling

#### Scenario: Sidebar content exceeds the window height
- **WHEN** the sidebar content does not fit within the available height
- **THEN** the user can scroll the sidebar independently to reach its controls

### Requirement: Lists show current result context in their header
The shared media list SHALL show the number of displayed media in its content header rather than a table footer.

#### Scenario: Filter a list
- **WHEN** a user filters the shared media list by view, search terms, or availability
- **THEN** its content header shows the number of media matching the active filters
- **AND** no separate table footer displays that count

### Requirement: Browser test data is identified
The shared media list SHALL identify its contents as fictional when using browser test data.

#### Scenario: View a list in browser mode
- **WHEN** a user opens the shared media list in browser mode
- **THEN** the content header identifies the displayed inventory as fictional

### Requirement: Screen content avoids redundant introductions
The application SHALL omit separate introductory page-heading blocks and the browser demo banner while preserving functional headings, detail actions, and safety notices.

#### Scenario: Open the catalog or loans list
- **WHEN** a user opens the catalog or on-loan view in the shared media list
- **THEN** the list content appears without a separate introductory page-heading block or browser demo banner
- **AND** the list retains its functional heading and search control

### Requirement: Catalog and loans list panel has square corners
The shared media list panel SHALL have square outer corners.

#### Scenario: View a media list
- **WHEN** a user opens the catalog or on-loan view in the shared media list
- **THEN** the list panel has square outer corners

### Requirement: Search field omits the extra trailing icon
The shared media search field SHALL NOT display a trailing decorative keyboard icon.

#### Scenario: View the list search field
- **WHEN** a user views the shared media search field
- **THEN** no decorative keyboard icon appears at its trailing edge

### Requirement: Search matches each query word across searchable fields
The shared media search SHALL match every non-empty query word against the existing searchable media and borrower fields, regardless of word order or which searchable field contains a word.

#### Scenario: Match words in different fields and order
- **GIVEN** a medium has "Pippi Longstocking" as its title and "Astrid Lindgren" as its author
- **WHEN** a staff member searches for "astrid pippi"
- **THEN** that medium appears in the results

#### Scenario: Require every query word
- **GIVEN** a medium matches only some of the query words
- **WHEN** a staff member searches for multiple words
- **THEN** that medium is not included in the results

### Requirement: Exact inventory number and ISBN matches rank first
The shared media search SHALL rank exact inventory-number and ISBN matches ahead of other matching media. ISBN comparison SHALL ignore spaces and hyphens.

#### Scenario: Exact inventory number match
- **GIVEN** multiple media match a query and one medium's inventory number exactly matches the complete query
- **WHEN** the results are displayed
- **THEN** that medium appears before other matching media

#### Scenario: ISBN match ignores separators
- **GIVEN** a medium's ISBN matches the complete query after spaces and hyphens are removed from both
- **WHEN** the results are displayed
- **THEN** that medium appears before other matching media

### Requirement: Availability filter limits results to available media
The shared media list SHALL provide an initially-off filter that limits results to media whose status is available.

#### Scenario: Availability filter is initially off
- **WHEN** a staff member opens the shared media list
- **THEN** media of every status remain eligible for display

#### Scenario: Filter to available media
- **GIVEN** the shared media list contains media with different availability statuses
- **WHEN** a staff member turns on the availability filter
- **THEN** only media with available status remain in the results

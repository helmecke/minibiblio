# workspace-presentation Specification

## Purpose

Provide a space-efficient library workspace with persistent navigation and clear catalog and loan list context.

## Requirements

### Requirement: Workspace content uses available width
The application SHALL present lists and result tables across the available workspace width, without an outer main-content margin or padding around them. Item pages and data entry forms SHALL be limited to a comfortable reading width.

#### Scenario: Open a library screen
- **WHEN** a user opens a list, such as the media list or the patron list, in a wide window
- **THEN** the list spans the workspace width without an outer main-content margin or padding

#### Scenario: Open an item page or a form
- **WHEN** a user opens an item page or a data entry form in a wide window
- **THEN** its content stops at a limited reading width instead of spanning the workspace

#### Scenario: View a table beside a narrow form
- **WHEN** a screen shows both a data entry form and a table in a wide window
- **THEN** the form is limited to the reading width and the table spans the workspace

#### Scenario: Use a narrow window
- **WHEN** the workspace is narrower than the reading width
- **THEN** the item page or form fits the workspace and stays reachable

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

### Requirement: Search field omits the extra trailing icon
The shared media search field SHALL NOT display a trailing decorative keyboard icon.

#### Scenario: View the list search field
- **WHEN** a user views the shared media search field
- **THEN** no decorative keyboard icon appears at its trailing edge

### Requirement: Search matches each query word across searchable fields
The shared media search SHALL match every non-empty query word against title, author, inventory number (and the record identifier that stands in for a missing one), ISBN, borrower, call number, series, category, location and publisher, regardless of word order or which of these fields contains a word.

#### Scenario: Match words in different fields and order
- **GIVEN** a medium has "Pippi Longstocking" as its title and "Astrid Lindgren" as its author
- **WHEN** a staff member searches for "astrid pippi"
- **THEN** that medium appears in the results

#### Scenario: Require every query word
- **GIVEN** a medium matches only some of the query words
- **WHEN** a staff member searches for multiple words
- **THEN** that medium is not included in the results

#### Scenario: Find by shelving details
- **GIVEN** a medium of the category "Krimi" at the location "Jugendregal" with the call number "Kri Lin"
- **WHEN** a staff member searches for "jugendregal kri"
- **THEN** that medium appears in the results

#### Scenario: Find by series or publisher
- **GIVEN** a medium with a series and a publisher
- **WHEN** a staff member searches for words of either
- **THEN** that medium appears in the results

### Requirement: Exact inventory number and ISBN matches rank first
In the catalog and the short pickers, search SHALL apply view, filters and eligibility first. Of what is left it SHALL list first the medium whose inventory number equals the entry exactly, or else all whose number matches ignoring case and surrounding spaces; then ISBN matches, ignoring spaces and hyphens; then the other matches, ordered by the existing rules. Matches of one kind SHALL keep the active order. Loans SHALL keep their own order.

#### Scenario: Exact inventory number match
- **GIVEN** multiple media match a query and one medium's inventory number exactly matches the complete query
- **WHEN** the results are displayed
- **THEN** that medium appears before other matching media

#### Scenario: ISBN match ignores separators
- **GIVEN** a medium's ISBN matches the complete query after spaces and hyphens are removed from both
- **WHEN** the results are displayed
- **THEN** that medium appears before other matching media that have no matching inventory number

#### Scenario: Exact number beats a case variant
- **GIVEN** media numbered "a1" and "A1"
- **WHEN** a staff member enters "A1"
- **THEN** "A1" appears first

#### Scenario: Ambiguous entry
- **GIVEN** media numbered "Ab1" and "aB1"
- **WHEN** a staff member enters "ab1"
- **THEN** both appear before other matching media, in the active order

#### Scenario: Inventory number before ISBN
- **GIVEN** one medium's inventory number and another medium's ISBN both match the query
- **WHEN** the results are displayed
- **THEN** the medium with the inventory number appears first

#### Scenario: Exact match hidden by a filter
- **GIVEN** media numbered "A1" and "a1", of which a filter shows only "a1"
- **WHEN** a staff member enters "A1"
- **THEN** "a1" appears first and "A1" is not listed

#### Scenario: Longest unused first
- **GIVEN** the catalog is ordered by longest unused
- **WHEN** a staff member enters a query that matches one inventory number, one ISBN and other media
- **THEN** the inventory number match comes first, the ISBN match second, and the others follow longest unused first

#### Scenario: Loans
- **WHEN** a staff member enters an exact inventory number in Loans that also matches an earlier due loan
- **THEN** the loans stay ordered by due date

### Requirement: Availability filter limits results to available media
The shared media list SHALL provide an initially-off filter that limits results to media whose status is available.

#### Scenario: Availability filter is initially off
- **WHEN** a staff member opens the shared media list
- **THEN** media of every status remain eligible for display

#### Scenario: Filter to available media
- **GIVEN** the shared media list contains media with different availability statuses
- **WHEN** a staff member turns on the availability filter
- **THEN** only media with available status remain in the results

### Requirement: All screens share one visual theme
The application SHALL use the same colours and typefaces on every screen and every dialog drawn by the application in the selected light or dark theme, with serif titles and sans-serif text elsewhere.

#### Scenario: Switch the theme
- **WHEN** a user switches between light and dark and visits each screen and each dialog drawn by the application
- **THEN** all of them follow the selected theme with the same colours and typefaces

### Requirement: The interface has a paper look
The application SHALL look like ink on paper: an off-white page with white panels, near-black text, a single ink-blue accent, serif titles, and thin rules. The dark theme SHALL be its counterpart: a near-black page with slightly lighter panels, off-white text, a light ink-blue accent, the same serif titles, and thin rules.

#### Scenario: View a screen in the light theme
- **WHEN** a user views a screen in the light theme
- **THEN** white panels with thin rules sit on an off-white page
- **AND** text is near-black, titles are serif, and actions and the active entry use the ink-blue accent

#### Scenario: View a screen in the dark theme
- **WHEN** a user views a screen in the dark theme
- **THEN** slightly lighter panels with thin rules sit on a near-black page
- **AND** text is off-white, titles are serif, and actions and the active entry use the light ink-blue accent

### Requirement: Typefaces work offline
The application SHALL display its typefaces from files delivered with the application, without any network request.

#### Scenario: Start without a network connection
- **WHEN** a user starts the desktop application on a computer without a network connection
- **THEN** titles and text appear in the application's own typefaces

### Requirement: Text and focus are readable
The application SHALL show text with at least WCAG 2.1 level AA contrast in both themes, and SHALL show a visible indicator on the control that has keyboard focus.

#### Scenario: Read text in either theme
- **WHEN** a user views any screen in the light or dark theme
- **THEN** text, including muted text and status labels, meets AA contrast against its background

#### Scenario: Move with the keyboard
- **WHEN** a user moves focus with the keyboard in either theme
- **THEN** the focused control is clearly outlined

### Requirement: The catalog list is compact
The application SHALL show at least eight media completely in the view for all media in a maximized window on a 1366 by 768 screen at 100 % scaling, when their titles fit on one line. Long titles SHALL still wrap and be shown in full.

#### Scenario: Browse the catalog on a small laptop
- **WHEN** a user opens a catalog with more than eight media on such a screen
- **THEN** at least eight rows are completely visible without scrolling

#### Scenario: Show a long title
- **WHEN** a medium's title is too long for one line
- **THEN** the whole title is shown on several lines without being cut off

### Requirement: An item opens as a compact page
The application SHALL show an opened medium as a full page with its serif title, current status, and available actions first, followed by its details as label and value rows and its loan history. The details SHALL include publisher, language, and location.

#### Scenario: Open a medium
- **WHEN** a user opens a medium from the media list
- **THEN** its title, status, actions, details, and loan history are shown on one page

#### Scenario: Open a medium on a small laptop
- **WHEN** a user opens a medium, with or without a cover, in a maximized window on a 1366 by 768 screen at 100 % scaling
- **THEN** its cover or coloured spine, serif title, status, and actions are visible without scrolling
- **AND** they come before the label and value rows and the loan history

#### Scenario: View where a medium belongs
- **GIVEN** a medium with a publisher, language, and location
- **WHEN** a staff member opens it in the desktop application
- **THEN** all three are shown among its details

### Requirement: Media are marked by a cover or a coloured spine
The application SHALL mark each medium in the media list and on its item page with its cover, or with a small coloured spine if it has no cover or the cover cannot be shown. Other lists SHALL show the spine. The colour SHALL follow the medium's category, and a medium without a category SHALL have a neutral spine.

#### Scenario: View a medium
- **WHEN** a user views a medium without a cover in the list or on its page
- **THEN** a small coloured spine is shown beside it

#### Scenario: View a medium with a cover
- **WHEN** a user views a medium with a cover
- **THEN** the media list shows it small in place of the spine, and the item page shows it larger

#### Scenario: Browse media with and without covers
- **GIVEN** a media list in which only some media have a cover
- **WHEN** a user views it
- **THEN** all titles start at the same position and rows are no taller than without covers

#### Scenario: Recognise a category
- **GIVEN** two media of the same category, one of them added in the application, and one without a category, all without a cover
- **WHEN** a user views them, also after restarting the application
- **THEN** the two have the same spine colour as before
- **AND** the medium without a category has a neutral spine

### Requirement: Display choices survive a restart
The application SHALL keep the selected language and light or dark theme until the user changes them. A new installation SHALL start in German with the light theme.

#### Scenario: Restart after changing both
- **GIVEN** a user selected English and the dark theme
- **WHEN** they close and reopen the application
- **THEN** it starts in English with the dark theme

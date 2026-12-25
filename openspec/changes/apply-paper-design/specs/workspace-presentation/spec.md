# Spec Delta

## MODIFIED Requirements

### Requirement: Workspace content uses available width
The application SHALL present lists and result tables across the available workspace width, without an outer main-content margin around them. Item pages and data entry forms SHALL be limited to a comfortable reading width.

#### Scenario: Open a library screen
- **WHEN** a user opens a list, such as the media list or the patron list, in a wide window
- **THEN** the list spans the workspace width without an outer main-content margin

#### Scenario: Open an item page or a form
- **WHEN** a user opens an item page or a data entry form in a wide window
- **THEN** its content stops at a limited reading width instead of spanning the workspace

#### Scenario: Use a narrow window
- **WHEN** the workspace is narrower than the reading width
- **THEN** the item page or form fits the workspace and stays reachable

## ADDED Requirements

### Requirement: All screens share one visual theme
The application SHALL use the same colours and typefaces on every screen and dialog in the selected light or dark theme, with serif titles and sans-serif text elsewhere.

#### Scenario: Switch the theme
- **WHEN** a user switches between light and dark and visits each screen and dialog
- **THEN** all of them follow the selected theme with the same colours and typefaces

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
The application SHALL show an opened medium as a full page with its serif title, current status, and available actions first, followed by its details as label and value rows and its loan history.

#### Scenario: Open a medium
- **WHEN** a user opens a medium from the media list
- **THEN** its title, status, actions, details, and loan history are shown on one page

### Requirement: Media are marked by a coloured spine
The application SHALL mark each medium in the media list and on its item page with a small coloured spine and SHALL NOT show cover pictures.

#### Scenario: View a medium
- **WHEN** a user views a medium in the list or on its page
- **THEN** a small coloured spine is shown beside it and no cover picture appears

### Requirement: Display choices survive a restart
The application SHALL keep the selected language and light or dark theme until the user changes them. A new installation SHALL start in German with the light theme.

#### Scenario: Restart after changing both
- **GIVEN** a user selected English and the dark theme
- **WHEN** they close and reopen the application
- **THEN** it starts in English with the dark theme

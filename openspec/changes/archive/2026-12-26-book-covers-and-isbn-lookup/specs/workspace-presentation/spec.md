# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: Media are marked by a coloured spine`
- TO: `### Requirement: Media are marked by a cover or a coloured spine`

## MODIFIED Requirements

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

# circulation Specification

## Purpose

Defines the visible association between a borrowed library copy and its borrower across application restarts.

## Requirements

### Requirement: Checkout remains visible after reopening
The desktop application SHALL show the borrower associated with an available copy after a successful checkout and retain that loan when the same library is reopened.

#### Scenario: Checkout an available copy and reopen the library
- **GIVEN** a borrower and an available copy in the library
- **WHEN** a staff member selects the copy and borrower in the shared media workspace and confirms the checkout
- **THEN** the copy is shown as checked out to that borrower
- **WHEN** the application is closed and reopened on the same library
- **THEN** the same copy is still shown as checked out to the same borrower

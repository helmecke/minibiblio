# Circulation Spec Delta

## Purpose

Defines the visible association between a borrowed library copy and its borrower across application restarts.

## ADDED Requirements

### Requirement: Checkout remains visible after reopening
The desktop application SHALL show the borrower associated with an available copy after a successful checkout and retain that loan when the same library is reopened.

#### Scenario: Checkout an available copy and reopen the library
- **GIVEN** a fictional borrower and an available fictional copy in a disposable library
- **WHEN** a staff member selects the copy and borrower and confirms the checkout
- **THEN** the copy is shown as checked out to that borrower
- **WHEN** the application is closed and reopened on the same library
- **THEN** the same copy is still shown as checked out to the same borrower

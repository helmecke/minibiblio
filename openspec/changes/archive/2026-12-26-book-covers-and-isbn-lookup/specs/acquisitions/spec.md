# Spec Delta

## ADDED Requirements

### Requirement: New copies can be completed by ISBN lookup
The invoice and donation forms SHALL offer the ISBN lookup for each new copy, with the same rules as in the catalog form. They SHALL show the found publisher, year and cover, and the created copy SHALL have them.

#### Scenario: Record a purchase with a lookup
- **GIVEN** an invoice with a new copy for which only a known ISBN and the price are entered
- **WHEN** a staff member looks it up and saves the invoice
- **THEN** the new catalog record has the found title, author, publisher, year, language and cover

#### Scenario: Record a donation with a lookup
- **WHEN** a staff member looks up a new copy in the donation form and saves
- **THEN** the new catalog record has the found details and cover, and its origin is the donation

#### Scenario: Several new copies
- **GIVEN** an invoice with two new copies
- **WHEN** a staff member looks up one of them
- **THEN** only that copy is filled and the prices stay as entered

#### Scenario: Invoice is rejected
- **WHEN** an invoice with looked-up copies is rejected on saving
- **THEN** no copy or cover is stored and the found details stay in the form

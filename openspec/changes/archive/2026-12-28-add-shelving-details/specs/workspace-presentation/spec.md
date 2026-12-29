# Spec Delta

## MODIFIED Requirements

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

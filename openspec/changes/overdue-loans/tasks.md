# Tasks

## 1. Overdue rule and desktop data

- [ ] 1.1 Add the shared overdue rule and local due-date formatting described in design.md; verify with headless checks run by CI covering due yesterday, today and tomorrow, times just before and after local midnight, a missing due date, and returned and lost loans.
- [ ] 1.2 Apply the rule to desktop item history and patron report reads and count all open loans as active; verify headlessly that imported `active` and `overdue` loans with past and future due dates report the correct state, stored rows are unchanged, and extension clears the state only when the new due date is today or later.

## 2. Staff views

- [ ] 2.1 Show the overdue label in the loans list and item history and use local due dates; verify in an isolated desktop profile in German and English that catalog list and item status badge are unchanged and an imported overdue loan can be extended and returned.
- [ ] 2.2 Show localized loan statuses and local due dates in the patron report; verify in the isolated desktop profile in both languages that an overdue loan is marked and counted as active.

## 3. Browser mode

- [ ] 3.1 Apply the rule to browser mode loans, with one initial loan past due and one not yet due; verify that `npm run test:browser` passes and that the loans list and item history show and clear the overdue state on extension.

## 4. Integration

- [ ] 4.1 Run `npm run build`, `npm test`, `npm run test:desktop` and `openspec validate overdue-loans --strict`; verify all pass.

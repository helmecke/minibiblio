# Design

## Context

The renderer in `src/main.tsx` models Catalog and Loans as separate `View` values and chooses the visible records with `(view === "catalog" || item.patron)`. Both lists operate on the same in-memory `Book[]`, but render distinct headings and columns. Search is a lowercased substring match over concatenated fields, and filtering preserves API order. The shared workspace can therefore use the existing record set and circulation APIs without a data migration.

## Goals / Non-Goals

**Goals:**
- Keep one media workspace and make the all-media and on-loan selections filters within it.
- Keep catalog editing available only in the all-media view and preserve loan actions for active loans.
- Apply one search and availability-filter pipeline to the current media view.

**Non-Goals:**
- Change the media or loan data model, persistence, or API contracts.
- Add new availability statuses or alter checkout/return/renewal rules.
- Change Patron or Management workspaces.

## Decisions

### Represent the selected media view separately from primary navigation

Keep the primary navigation state for Catalog, Patrons, and Management, and add local state for all media versus currently on-loan media. This avoids treating a filter selection as a different workspace while keeping the on-loan list's task context available in its heading and columns.

An alternative is to keep the current `catalog` and `loans` view states but remove one navigation entry. That preserves the existing conditional rendering with fewer changes, but continues to model the loan filter as a separate destination and makes active navigation semantics less direct.

### Filter, then search, then rank

Derive the visible set in a clear order: apply the selected all-media/on-loan view and availability filter, match all query words across the current searchable fields, then sort exact full-query inventory-number and normalized ISBN matches ahead of other results. Preserve the existing relative order for results within the same rank.

This keeps exact-match priority deterministic without discarding matches. Ranking a single exact number token while unrelated query terms are present is not included; exact priority applies to the complete normalized query as agreed.

### Keep ISBN normalization limited to exact comparison

For exact ISBN ranking only, remove spaces and hyphens and compare the normalized full query with the normalized stored ISBN. General word matching continues to use the current case-insensitive searchable fields. This avoids changing partial-match behavior for every field.

### Keep availability as a list-only filter

Default the availability filter to off and apply it in the shared list pipeline. Opening a medium retains the existing details and circulation actions, including status checks.

## Risks / Trade-offs

- [Combining workspace and filter state can make back/navigation behavior ambiguous] -> Keep list-view selection explicit and verify returning from details restores the selected filter.
- [Word matching can return more results than the existing phrase match] -> Require all words and retain exact identifier ranking; add browser coverage for reordered, cross-field terms.
- [On-loan records may have statuses beyond `borrowed`] -> Define the on-loan view by the existing patron association, matching current Loans behavior, rather than assuming a status enum.

## Migration Plan

No persisted data migration is needed. Replace the separate navigation destination with the shared media workspace and a local view selector. Rollback consists of restoring the prior navigation and list rendering; media and loan records remain unchanged.

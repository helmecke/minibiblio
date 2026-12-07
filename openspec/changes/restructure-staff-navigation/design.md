# Design

## Context

The renderer currently owns catalog and loan detail navigation in `src/main.tsx`. `src/Parity.tsx` embeds another sidebar and header for catalog, persons, reports, CSV, and settings; `src/LegacyImport.tsx` is a separate top-level destination. Catalog and patron mutations and the administrative tools use the desktop parity bridge, whereas browser development mode supplies only fictional in-memory circulation. The existing circulation spec requires checkout persistence across desktop restarts; workspace presentation requirements continue to apply.

## Goals / Non-Goals

**Goals:**

- Make navigation state and selected workspace consistent across record details and administrative tools.
- Reuse existing operations and safety checks while refreshing displayed data after changes.
- Preserve keyboard access, translations, layout constraints, and desktop/browser boundaries.

**Non-Goals:**

- Introduce roles, business operations, a database migration, or a new browser management API.
- Change the validation rules, import formats, or backup and restore semantics.

## Decisions

### One shell, task-oriented workspace content

The main shell owns primary workspace and nested Management tool state. Extract or adapt the existing parity screens so they render as workspace content without their own persistent navigation or duplicate application header. On Management, display the four tool choices across the available workspace; in a tool, use the existing header breadcrumb to return to the overview. This replaces both the nested management sidebar and a second management landing for catalog or persons; keeping those would perpetuate the context switch.

### Keep actions alongside the relevant records

Combine the current catalog browsing/detail flow with its existing desktop editing actions, including editing the selected record, and expose existing person operations in Patrons. Keep checkout, return, and renewal in applicable catalog and loan detail contexts, including their existing confirmations, notes, and availability rules. Reuse the current bridge operations and refresh lists/details after mutations and imports so the selected record and borrower information do not become stale. A parallel read-only catalog plus edit-only destination was rejected because it requires switching context.

### Retain desktop-only capabilities

In browser development mode, retain the fictional catalog and circulation and communicate when desktop-only person management or administrative functions are unavailable. Do not extend the fixture API to simulate desktop management. In Electron, continue to use existing preload and main-process validation and persistence. Legacy import remains separate from CSV and retains its privacy, preview, replacement, backup, and confirmation behavior; backup and restore stay in settings.

## Risks / Trade-offs

- [Moving views can hide existing actions or break focus and translation] → Inventory existing controls, preserve their validation and confirmation paths, and exercise both languages and keyboard navigation.
- [Shared views can show stale catalog, patron, or loan state] → Refresh affected data after edits, circulation, import, restore, and workspace navigation; test reopened desktop data.
- [Relocating sensitive tools could weaken safeguards] → Reuse existing tool flows and test the migration and restore notices, confirmations, and failure paths.
- [Browser fixtures differ from Electron] → Test browser circulation separately from real-bridge desktop management and persistence; do not claim browser support for desktop-only operations.

## Migration Plan

Ship as a renderer navigation change using the existing database and bridge. No data migration is planned. Roll back by restoring the prior application version; library data and export formats are unchanged.

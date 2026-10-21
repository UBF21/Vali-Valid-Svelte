# Changelog

All notable changes to vali-valid-svelte are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)

## [2.0.0] — 2026-10-21

### Breaking
- `createValiValid` (Svelte 4 stores) and `useValiValid` (Svelte 5 runes) — full rewrite on top
  of `vali-valid` v4's schema-first `FormController`, replacing the removed v3 engine
  (`ValiValid`/`FieldValidationConfig`). Breaking change vs. the previous `1.0.2` release (which
  targeted `vali-valid@^3.1.0`):
  - `initial` + `validations: FieldValidationConfig<T>[]` → `schema: ObjectSchema<S>` + `initial`.
  - No automatic per-field value sanitization — `form`/`$state` always hold the raw value passed
    to `handleChange`/`setValues`.
  - Dynamic rule mutation (`addFieldValidation`/`removeFieldValidation`/`setFieldValidations`/
    `clearFieldValidations`) is gone — use `.when()` on the schema for conditional validation.
  - Adds `criteriaMode`/`locale` options, forwarded to `FormController` (v4.3.0+).
  - Adds `isSubmitting` to both adapters' return value (new, was not present in the v3-era API).

### Added
- Both adapters now share one framework-agnostic internal core (`src/internal/core.ts`) — no
  Svelte imports, wraps `FormController` plus debounce/epoch-staleness/submission-lifecycle, and
  exposes Svelte's own store contract (`subscribe(run)`) over a single combined snapshot.
- `useValiValid.svelte.ts` is now type-checked by `svelte-check` — previously excluded from
  `tsconfig.json` entirely and marked `@ts-nocheck`.

### Notes
- `peerDependencies.vali-valid` requires `>=4.3.0`.
- Not yet published — this release lives on `release/2.0.0`, merged locally to `main`, pending
  the publish PR.

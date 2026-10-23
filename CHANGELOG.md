# Changelog

All notable changes to vali-valid-svelte are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)

## [2.2.0] — 2026-10-23

### Added
- `ruleSets?: string[]` option on both `createValiValid` and `useValiValid` — restricts which
  `.refine()`/`.superRefine()` checks tagged with `{ ruleSet: '...' }` actually run during a parse
  (e.g. a multi-step wizard validating only the current step's rules). Threaded straight into the
  `ParseOptions` object passed to every `FormController` call, same as `criteriaMode`/`locale`.
  Untagged checks always run regardless of this option (`vali-valid@4.7.2`'s existing convention).
- `warnings` on both adapters' return value (`Readable<FormWarnings<T>>` on `createValiValid`,
  a reactive getter on `useValiValid`) — per-field non-blocking (`'warning'`/`'info'`-severity)
  messages, populated from `FormController.validateFieldWithWarnings()`/
  `validateFieldWithWarningsAsync()` (one parse per field, same as before — these just also
  return the non-blocking subset instead of discarding it). Whole-form `validate()` also fills
  `warnings` for every field via `FormController.flattenWarnings()`, including on a successful
  submit. A field's warnings default to `[]` once validated at least once, never `null`.

### Notes
- `peerDependencies.vali-valid` requires `>=4.7.2`.

## [2.1.0] — 2026-10-22

### Added
- `fieldMeta(field)` on both `createValiValid` and `useValiValid` — returns whatever was passed
  to that field's `.meta({...})` call (or `undefined` if it never called `.meta()`), via
  `FormController.fieldMeta()` (`vali-valid@4.4.0`). Lets a form UI auto-render a label/
  placeholder/widget without reaching into schema internals.
- `validateArrayItem(field, value)` / `validateArrayItemAsync(field, value)` on both adapters —
  validates one array element against the field's item schema in isolation (e.g. live feedback on
  an "add tag" input before it's pushed into the array), without re-running the whole array's own
  `.min()`/`.max()`/`.arrayUnique()` checks. Throws if `field` isn't a `vv.array()` field. Both are
  thin passthroughs to `FormController.validateArrayItem()`/`validateArrayItemAsync()`.

### Notes
- `peerDependencies.vali-valid` requires `>=4.4.0`.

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

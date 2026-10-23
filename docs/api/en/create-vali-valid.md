# API reference — `createValiValid`

```ts
import { createValiValid } from 'vali-valid-svelte';
```

Svelte-store-based entry point. Works with Svelte 3, 4, and 5 (legacy/store mode). For the
Svelte 5 runes entry point, see [use-vali-valid-svelte.md](use-vali-valid-svelte.md).

```ts
function createValiValid<S extends Shape>(
  options: CreateValiValidOptions<S>
): CreateValiValidReturn<ObjectSchema<S>['_output']>
```

## Options

| Option | Type | Default | Description |
|---|---|---|---|
| `schema` | `ObjectSchema<S>` | required | The form's schema, built with `vv.object({...})`. |
| `initial` | `ObjectSchema<S>['_output']` | required | Initial form values. Stored and compared as-is — no automatic sanitization or coercion. |
| `validateOnBlur` | `boolean` | `false` | Validate a field when it loses focus (`handleBlur`). |
| `validateOnSubmit` | `boolean` | `false` | Suppress per-keystroke/per-blur validation until the first `handleSubmit()` call. |
| `debounceMs` | `number` | `0` | Debounce delay (ms) before running async validators after a change. |
| `criteriaMode` | `'all' \| 'firstError'` | `'all'` | `'all'` returns every failing rule per field; `'firstError'` stops at the first. |
| `locale` | `string` | global locale | Per-instance locale override (`'en'`, `'es'`, `'pt'`, `'fr'`, `'de'`). Does not mutate the global default. |
| `validateOnMount` | `boolean` | `false` | Run full validation once, right after construction. |
| `asyncTimeout` | `number` | `10000` | Timeout (ms) for async validators. A validator that doesn't resolve in time is treated as rejected. |
| `ruleSets` | `string[]` | all tagged checks run | Restricts which `{ ruleSet: '...' }`-tagged `.refine()`/`.superRefine()`/`.check()` calls run. Untagged checks always run. Read once at construction — not reactive (see [rulesets-wizards.md](../../guides/en/rulesets-wizards.md)). |

## Return value

Every state property is a Svelte store. Read with `$` in templates, `get()` elsewhere.

| Property | Type | Description |
|---|---|---|
| `form` | `Writable<T>` | Current form values. |
| `errors` | `Readable<FormErrors<T>>` | Per-field errors. `undefined` = untouched, `null` = valid, `string[]` = failing messages. |
| `warnings` | `Readable<FormWarnings<T>>` | Per-field non-blocking (`'warning'`/`'info'`) messages. `undefined` = untouched, `[]` = validated with no warnings, `string[]` = has warnings. Never blocks `isValid`. |
| `isValid` | `Readable<boolean>` | `true` when every validated field is `null` or `undefined` in `errors`. |
| `isValidating` | `Readable<boolean>` | `true` while any debounce timer or async request is pending. |
| `isSubmitted` | `Readable<boolean>` | `true` after the first `handleSubmit()` call. |
| `isSubmitting` | `Readable<boolean>` | `true` while the function returned by `handleSubmit()` is running. |
| `submitCount` | `Readable<number>` | Number of times `handleSubmit()`'s returned function has been invoked. |
| `touchedFields` | `Readable<Set<keyof T>>` | Fields that have fired `handleBlur()` at least once. |
| `dirtyFields` | `Readable<Set<keyof T>>` | Fields whose current value differs from the initial value, by reference equality (not deep equality — a new-but-deep-equal object/array/Date still counts as dirty). |

| Method | Signature | Description |
|---|---|---|
| `handleChange` | `<K extends keyof T>(field: K, value: T[K]) => void` | Updates the field's value and, unless `validateOnBlur`/pre-submit `validateOnSubmit` suppresses it, runs validation for that field (and any fields that `.when()` depends on it). |
| `handleBlur` | `(field: keyof T) => void` | Marks the field touched and, if `validateOnBlur` or (`validateOnSubmit` + already submitted), validates it. |
| `validate` | `() => Promise<FormErrors<T>>` | Runs full validation (sync + async) on every field, cancelling any in-flight per-field async checks first. Returns the resulting errors. |
| `reset` | `(newInitial?: Partial<T>) => void` | Resets `form` to the original `initial` (merged with `newInitial` if given), clears `errors`/`warnings`, `touchedFields`, `dirtyFields`, and resets submit state. Cancels in-flight async work. |
| `handleSubmit` | `(onSubmit: (form: T) => void \| Promise<void>) => (e?: Event) => Promise<void>` | Returns an event handler: calls `e.preventDefault()` if available, marks the form submitted, runs full `validate()`, and calls `onSubmit` with the form snapshot taken *before* validation only if the result is valid. Re-entrant calls while one submit is still running are ignored (submit lock). |
| `setServerErrors` | `(serverErrors: Partial<FormErrors<T>>) => void` | Merges server-returned errors into the current `errors` state (e.g. after a 422 response). |
| `setValues` | `(values: Partial<T>) => void` | Programmatically sets one or more field values, updates `dirtyFields` accordingly, and (unless suppressed) validates each changed field. |
| `trigger` | `(field?: keyof T) => Promise<FormErrors<T>>` | Manually validates one field (or, if omitted, the whole form via `validate()`). On async rejection/timeout for a single field, keeps that field's last known error state rather than throwing. |
| `clearErrors` | `(field?: keyof T) => void` | Clears one field's `errors`/`warnings` (setting `errors[field]` back to `null`, `warnings[field]` to `[]`), or all fields' if omitted. |
| `getValues` | `() => T` | Returns a deep clone of the current form state. |
| `fieldMeta` | `(field: keyof T) => Record<string, unknown> \| undefined` | Returns whatever was passed to that field's `.meta({...})` call on the schema, or `undefined` if it never called `.meta()`. |
| `validateArrayItem` | `(field: keyof T, value: unknown) => string[] \| null` | Validates one candidate value against an array field's item schema in isolation — does not run the array's own `.min()`/`.max()`/`.arrayUnique()` checks. Throws if `field` isn't a `vv.array()` field. |
| `validateArrayItemAsync` | `(field: keyof T, value: unknown) => Promise<string[] \| null>` | Async counterpart of `validateArrayItem`, for an item schema with async rules. |
| `destroy` | `() => void` | Cancels all pending async/debounce work and stops the internal subscription. Called automatically via `onDestroy` when invoked inside a component's lifecycle; call it yourself if `createValiValid` was called outside one (module-level store, test setup). |

## `FormErrors<T>` / `FormWarnings<T>`

```ts
type FormErrors<T> = { [K in keyof T]?: string[] | null };
type FormWarnings<T> = { [K in keyof T]?: string[] };
```

See [warnings.md](../../guides/en/warnings.md) for the semantic difference between the two shapes.

# API reference — `useValiValid`

```ts
import { useValiValid } from 'vali-valid-svelte/svelte5';
```

Svelte 5 runes-based entry point. Requires a runes-aware bundler (SvelteKit or Vite +
`@sveltejs/vite-plugin-svelte`). For the stores-based entry point (Svelte 3/4/5-legacy), see
[create-vali-valid.md](create-vali-valid.md).

```ts
function useValiValid<S extends Shape>(
  options: UseValiValidOptions<S>
): UseValiValidReturn<ObjectSchema<S>['_output']>
```

Must be called inside a component's setup (the top level of a `.svelte`/`.svelte.ts` file's
script), same constraint as any other rune (`$state`, `$effect`) — it uses `$effect` internally to
subscribe to the shared engine and clean up on unmount.

## Options

Identical to `createValiValid`'s options — see the
[options table in create-vali-valid.md](create-vali-valid.md#options). `UseValiValidOptions<S>`
and `CreateValiValidOptions<S>` are the same shape (`FormCoreOptions<S>`).

| Option | Type | Default |
|---|---|---|
| `schema` | `ObjectSchema<S>` | required |
| `initial` | `ObjectSchema<S>['_output']` | required |
| `validateOnBlur` | `boolean` | `false` |
| `validateOnSubmit` | `boolean` | `false` |
| `debounceMs` | `number` | `0` |
| `criteriaMode` | `'all' \| 'firstError'` | `'all'` |
| `locale` | `string` | global locale |
| `validateOnMount` | `boolean` | `false` |
| `asyncTimeout` | `number` | `10000` |
| `ruleSets` | `string[]` | all tagged checks run |

## Return value

**Never destructure this return value** — see
[stores-vs-runes.md](../../guides/en/stores-vs-runes.md). Every state property below is a `get`
accessor backed by a shared `$state` snapshot; read them off the returned object directly
(`vvForm.form`, not `const { form } = vvForm`).

| Property | Type | Description |
|---|---|---|
| `form` | `T` | Current form values. |
| `errors` | `FormErrors<T>` | Per-field errors. `undefined` = untouched, `null` = valid, `string[]` = failing messages. |
| `warnings` | `FormWarnings<T>` | Per-field non-blocking (`'warning'`/`'info'`) messages. `undefined` = untouched, `[]` = validated with no warnings, `string[]` = has warnings. Never blocks `isValid`. |
| `isValid` | `boolean` | `true` when every validated field is `null` or `undefined` in `errors`. |
| `isValidating` | `boolean` | `true` while any debounce timer or async request is pending. |
| `isSubmitted` | `boolean` | `true` after the first `handleSubmit()` call. |
| `isSubmitting` | `boolean` | `true` while the function returned by `handleSubmit()` is running. |
| `submitCount` | `number` | Number of times `handleSubmit()`'s returned function has been invoked. |
| `touchedFields` | `Set<keyof T>` | Fields that have fired `handleBlur()` at least once. |
| `dirtyFields` | `Set<keyof T>` | Fields whose current value differs from the initial value, by reference equality. |

| Method | Signature | Description |
|---|---|---|
| `handleChange` | `<K extends keyof T>(field: K, value: T[K]) => void` | Same behavior as `createValiValid`'s `handleChange`. |
| `handleBlur` | `(field: keyof T) => void` | Same behavior as `createValiValid`'s `handleBlur`. |
| `validate` | `() => Promise<FormErrors<T>>` | Runs full validation (sync + async) on every field. |
| `reset` | `(newInitial?: Partial<T>) => void` | Resets form/errors/warnings/touched/dirty/submit state, cancelling in-flight async work. |
| `handleSubmit` | `(onSubmit: (form: T) => void \| Promise<void>) => (e?: Event) => Promise<void>` | Returns a submit handler with the same validate-then-call-if-valid contract as `createValiValid`. |
| `setServerErrors` | `(serverErrors: Partial<FormErrors<T>>) => void` | Merges server-returned errors into `errors`. |
| `setValues` | `(values: Partial<T>) => void` | Programmatically sets one or more field values. |
| `trigger` | `(field?: keyof T) => Promise<FormErrors<T>>` | Manually validates one field or the whole form. |
| `clearErrors` | `(field?: keyof T) => void` | Clears one field's or all fields' errors/warnings. |
| `getValues` | `() => T` | Returns a deep clone of the current form state. |
| `fieldMeta` | `(field: keyof T) => Record<string, unknown> \| undefined` | Returns that field's `.meta({...})` payload, if any. |
| `validateArrayItem` | `(field: keyof T, value: unknown) => string[] \| null` | Validates one candidate value against an array field's item schema, in isolation. |
| `validateArrayItemAsync` | `(field: keyof T, value: unknown) => Promise<string[] \| null>` | Async counterpart of `validateArrayItem`. |
| `destroy` | `() => void` | Cancels pending async/debounce work and unsubscribes. Called automatically on component unmount via `$effect`'s cleanup — you don't normally call this yourself. |

## `FormErrors<T>` / `FormWarnings<T>`

```ts
type FormErrors<T> = { [K in keyof T]?: string[] | null };
type FormWarnings<T> = { [K in keyof T]?: string[] };
```

See [warnings.md](../../guides/en/warnings.md) for the semantic difference between the two shapes.

## Type-checking note

`useValiValid.svelte.ts` uses Svelte 5 rune syntax (`$state`, `$effect`), which plain `tsc` cannot
parse — it's marked `// @ts-nocheck` and type-checked separately via `svelte-check`
(`npm run check:svelte`), not via `npm run typecheck`. This doesn't affect consumers — the
published `.d.ts`/type definitions for this entry point are fully typed; it only means this one
source file is excluded from the plain TypeScript compiler pass inside this repo.

# Stores vs. runes

This adapter is unique among the four `vali-valid` framework adapters: it ships **two** entry
points on top of the exact same internal engine (`createFormCore`, in
`src/internal/core.ts`/`core-async.ts`/`core-state.ts`). Same options, same method names, same
validation behavior — only how you *read* the resulting state differs.

## `createValiValid` — Svelte stores

```ts
import { createValiValid } from 'vali-valid-svelte';

const { form, errors, warnings, isValid, isValidating, handleChange } = createValiValid({
  schema,
  initial,
});
```

`form`, `errors`, `warnings`, `isValid`, `isValidating`, `isSubmitted`, `isSubmitting`,
`submitCount`, `touchedFields`, `dirtyFields` are all Svelte **`Readable`/`Writable` stores**.

- In a `.svelte` template, prefix with `$` to auto-subscribe: `$form.email`, `$errors.email`.
- In plain script/TS code (outside a component, e.g. a test), use `get()` from `svelte/store`:

```ts
import { get } from 'svelte/store';
console.log(get(form).email);
```

- Destructuring is safe here — each store is its own independent subscribable object, so
  `const { form, errors } = createValiValid(...)` works fine, same as with any other Svelte store.
- Cleanup is automatic when called inside a component's lifecycle (it registers `onDestroy`
  internally). Outside a component (module scope, tests), call the returned `destroy()` yourself.

## `useValiValid` — Svelte 5 runes

```ts
import { useValiValid } from 'vali-valid-svelte/svelte5';

const vvForm = useValiValid({ schema, initial });
```

Internally, `useValiValid` holds one `$state` snapshot and exposes every field as a `get`
accessor on the returned object (`vvForm.form`, `vvForm.errors`, ...). Read directly off that
object — no `$` prefix needed, it's plain Svelte 5 reactivity.

**Do not destructure the return value.** `$state`/`$derived` bindings only stay reactive within
the file the Svelte compiler instruments — a `get` accessor crossing a module boundary behaves
like any other object property once read. This works:

```svelte
<input value={vvForm.form.email} oninput={(e) => vvForm.handleChange('email', e.target.value)} />
```

This silently breaks (reads the accessor once, freezes the value forever, no error, no warning):

```svelte
<script>
  const { form, errors } = vvForm; // DON'T — snapshot frozen at this instant
</script>
<input value={form.email} /> <!-- never updates again -->
```

Keep the object whole and always read through it, the same way you'd use `this` on a class
instance.

Cleanup runs automatically via `$effect`'s returned cleanup function when the component unmounts.
There's no separate lifecycle registration to think about — `useValiValid` must be called inside
component initialization (top level of a `.svelte`/`.svelte.ts` file's setup), same constraint as
any other rune.

## Side-by-side

| | `createValiValid` | `useValiValid` |
|---|---|---|
| Svelte version | 3, 4, or 5 (legacy mode) | 5 with runes |
| Import path | `'vali-valid-svelte'` | `'vali-valid-svelte/svelte5'` |
| Returned state shape | Stores (`Readable`/`Writable`) | Plain object with `get` accessors |
| Read in template | `$form.email` | `vvForm.form.email` |
| Read in script | `get(form).email` | `vvForm.form.email` |
| Safe to destructure? | Yes | **No** |
| Cleanup | Automatic via `onDestroy` (manual `destroy()` outside components) | Automatic via `$effect` cleanup |

Everything else — options, method signatures, validation semantics (debounce, epoch guard,
`ruleSets`, warnings, array items) — is identical. Pick based on which reactivity model your
component already uses, not based on features.

# vali-valid-svelte

Svelte adapter for [vali-valid](https://www.npmjs.com/package/vali-valid) — a zero-dependency,
Zod-style schema validator. Two entry points, one shared engine: `createValiValid` (Svelte 4/5
stores) and `useValiValid` (Svelte 5 runes).

[![npm](https://img.shields.io/npm/v/vali-valid-svelte)](https://www.npmjs.com/package/vali-valid-svelte)
[![license](https://img.shields.io/npm/l/vali-valid-svelte)](LICENSE)

🇬🇧 English | [🇪🇸 Español](./README.es.md)

---

## Why this adapter

Writing form validation by hand in Svelte means wiring up `form`, `errors`, `isValid`,
`isValidating`, touched/dirty tracking, debounced async checks, and submit-lock logic yourself —
every time, for every form. `vali-valid-svelte` does all of that once, on top of a
[`vali-valid`](https://www.npmjs.com/package/vali-valid) schema you already trust:

- Define the shape once with `vv.object({...})` — sync and async rules, conditionals (`.when()`),
  warnings, array item schemas, all in the same schema.
- Get a ready-to-bind `form`/`errors`/`warnings`/`isValid` state back, reactive in whichever Svelte
  flavor your project uses.
- Debounced async validation (think "is this username taken?") with a built-in staleness guard —
  a slow response for an old value never clobbers a newer one.
- `ruleSets` for multi-step wizards, so one schema covers every step instead of juggling several.

---

## Which entry point do I use?

| Your project | Use |
|---|---|
| Svelte 5, writing `.svelte`/`.svelte.ts` files with runes (`$state`, `$derived`, `$effect`) | **`useValiValid`** — `import { useValiValid } from 'vali-valid-svelte/svelte5'` |
| Svelte 3, Svelte 4, or Svelte 5 in legacy/store mode (no runes) | **`createValiValid`** — `import { createValiValid } from 'vali-valid-svelte'` |

Both wrap the exact same internal engine — same options, same method names, same validation
behavior. The only difference is how you *read* the state back:

- `createValiValid` returns **Svelte stores** — read with the `$` prefix in templates (`$form`,
  `$errors`) or `get()` in script.
- `useValiValid` returns **plain reactive properties** backed by runes — read directly off the
  returned object (`vvForm.form`, `vvForm.errors`), no `$` prefix, and never destructure it (see
  [stores-vs-runes.md](docs/guides/en/stores-vs-runes.md) for why).

---

## Installation

```bash
npm install vali-valid-svelte vali-valid
```

`vali-valid` is a **peer dependency** — install it alongside the adapter. Minimum versions:
`vali-valid` ≥ 4.7.2, `svelte` ≥ 4.0.0 (`useValiValid` additionally requires Svelte 5 with a
runes-aware bundler — SvelteKit or Vite + `@sveltejs/vite-plugin-svelte`).

---

## Quick start

Same login form, both entry points, so the contrast is obvious.

### `createValiValid` (stores)

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';
  import { vv } from 'vali-valid';

  const loginSchema = vv.object({
    email: vv.string().required().email(),
    password: vv.string().required().minLength(8),
  });

  const { form, errors, isValid, handleChange, handleSubmit } = createValiValid({
    schema: loginSchema,
    initial: { email: '', password: '' },
  });

  const onSubmit = handleSubmit((values) => console.log('Submit:', values));
</script>

<form on:submit|preventDefault={onSubmit}>
  <input placeholder="Email" value={$form.email}
    on:input={(e) => handleChange('email', e.target.value)} />
  {#each ($errors.email || []) as msg}<p>{msg}</p>{/each}

  <input type="password" placeholder="Password" value={$form.password}
    on:input={(e) => handleChange('password', e.target.value)} />
  {#each ($errors.password || []) as msg}<p>{msg}</p>{/each}

  <button type="submit" disabled={!$isValid}>Login</button>
</form>
```

### `useValiValid` (runes)

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';
  import { vv } from 'vali-valid';

  const loginSchema = vv.object({
    email: vv.string().required().email(),
    password: vv.string().required().minLength(8),
  });

  const vvForm = useValiValid({
    schema: loginSchema,
    initial: { email: '', password: '' },
  });

  const onSubmit = vvForm.handleSubmit((values) => console.log('Submit:', values));
</script>

<form onsubmit={(e) => { e.preventDefault(); onSubmit(); }}>
  <input placeholder="Email" value={vvForm.form.email}
    oninput={(e) => vvForm.handleChange('email', e.target.value)} />
  {#each (vvForm.errors.email || []) as msg}<p>{msg}</p>{/each}

  <input type="password" placeholder="Password" value={vvForm.form.password}
    oninput={(e) => vvForm.handleChange('password', e.target.value)} />
  {#each (vvForm.errors.password || []) as msg}<p>{msg}</p>{/each}

  <button type="submit" disabled={!vvForm.isValid}>Login</button>
</form>
```

Same `schema`, same `initial`, same options object, same method names — only the `$`-prefix (store)
vs. direct property (rune) read differs.

---

## Features

### RuleSets — one schema for a multi-step wizard

Tag checks with a `ruleSet` and restrict which ones run via the `ruleSets` option, instead of
maintaining a separate schema per step:

```ts
const schema = vv.object({
  email: vv.string().required().email().refine((v) => v.length > 0, 'Required', { ruleSet: 'step1' }),
  plan: vv.string().refine((v) => v.length > 0, 'Required', { ruleSet: 'step2' }),
});

const vvForm = useValiValid({ schema, initial: { email: '', plan: '' }, ruleSets: ['step1'] });
```

`ruleSets` is read once at construction — switching steps means creating a new instance. Full
walkthrough: [rulesets-wizards.md](docs/guides/en/rulesets-wizards.md).

### Warnings alongside errors

A `.refine()` tagged `{ severity: 'warning' }` never fails validation — it surfaces in `warnings`,
never in `errors`, and never flips `isValid` to `false`:

```ts
password: vv.string().required().minLength(8)
  .refine((v) => v.length >= 12, 'Consider a longer password', { severity: 'warning' })
```

```svelte
{#each ($warnings.password || []) as msg}<p style="color:orange">{msg}</p>{/each}
```

Details: [warnings.md](docs/guides/en/warnings.md).

### Async validation, safely

`.refine(async (value) => ...)` runs server-side checks (username availability, etc.), debounced
via `debounceMs` and guarded by an internal epoch so a slow response for a now-stale value never
overwrites a newer result. `isValidating` tracks it for you. Details:
[async-validation.md](docs/guides/en/async-validation.md).

### Array fields — validate one item before it's committed

`validateArrayItem()` (sync) / `validateArrayItemAsync()` (async) check one candidate value
against an array field's item schema — handy for "add tag" inputs — without running the array's
own `.min()`/`.max()` checks:

```ts
let tagInput = '';
$: tagError = validateArrayItem('tags', tagInput);
```

Details: [array-fields.md](docs/guides/en/array-fields.md).

---

## Documentation

📖 **Live docs site:** [vali-valid-docs.netlify.app/docs/adapters/svelte/guides/quickstart](https://vali-valid-docs.netlify.app/docs/adapters/svelte/guides/quickstart)

- **Guides** (concepts, walkthroughs): [live](https://vali-valid-docs.netlify.app/docs/adapters/svelte/guides/quickstart) · [`docs/guides/en/`](docs/guides/en/) · [`docs/guides/es/`](docs/guides/es/)
- **API reference** (every option, every returned property/method): [live](https://vali-valid-docs.netlify.app/docs/adapters/svelte/api/create-vali-valid) · [`docs/api/en/`](docs/api/en/) · [`docs/api/es/`](docs/api/es/)

| Guide | |
|---|---|
| [Quickstart](docs/guides/en/quickstart.md) | Install + first form, both entry points |
| [Stores vs. runes](docs/guides/en/stores-vs-runes.md) | When to use which, and how reading/writing state differs |
| [Async validation](docs/guides/en/async-validation.md) | Debounce + staleness guard |
| [RuleSets for wizards](docs/guides/en/rulesets-wizards.md) | Full multi-step wizard example |
| [Warnings](docs/guides/en/warnings.md) | Non-blocking severity alongside errors |
| [Array fields](docs/guides/en/array-fields.md) | Live validation of array items |

| API reference | |
|---|---|
| [createValiValid](docs/api/en/create-vali-valid.md) | Full store-based API |
| [useValiValid](docs/api/en/use-vali-valid-svelte.md) | Full runes-based API |

---

## Contributing

Issues and pull requests are welcome on
[GitHub](https://github.com/UBF21/Vali-Valid-Svelte). Run `npm test` before opening a PR.

## License

MIT

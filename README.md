# vali-valid-svelte

Svelte adapter for [vali-valid](https://www.npmjs.com/package/vali-valid) v4 — `createValiValid` for Svelte 4 stores and `useValiValid` for Svelte 5 runes, both built on `vali-valid/form`'s `FormController`.

[![npm](https://img.shields.io/npm/v/vali-valid-svelte)](https://www.npmjs.com/package/vali-valid-svelte)
[![license](https://img.shields.io/npm/l/vali-valid-svelte)](LICENSE)

---

## Installation

```bash
npm install vali-valid-svelte vali-valid
```

> **Note:** `vali-valid` must be version **≥ 4.4.0**.

> **Breaking change vs. 1.x:** this release targets `vali-valid` v4's schema-first API
> (`vv.object({...})`), not the v3 array-of-rules API (`validations: [...]`,
> `rule().build()`). There is no automatic per-field value sanitization anymore (`form` always
> holds raw values), and dynamic rule mutation (`addFieldValidation`/`removeFieldValidation`/
> `setFieldValidations`/`clearFieldValidations`) is gone — use `.when()` on the schema for
> conditional validation instead.

---

## Two APIs

| Adapter | Import path | Reactivity model |
|---|---|---|
| Svelte 4 | `vali-valid-svelte` | Svelte writable stores (`$form`, `$errors`) |
| Svelte 5 | `vali-valid-svelte/svelte5` | Svelte 5 `$state`/`$derived` runes (requires a Svelte-aware bundler — SvelteKit or Vite + `@sveltejs/vite-plugin-svelte`) |

Both wrap the same framework-agnostic internal core (`FormController` from `vali-valid/form`, plus
debounce/submission-lifecycle handling) — identical options, identical method names. The only
difference is how the returned state is exposed: writable stores (`$`-prefixed in templates) for
`createValiValid`, plain reactive getters (no `$` prefix) for `useValiValid`.

---

## Svelte 4 — `createValiValid`

### Quick start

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
  <div>
    <input placeholder="Email" value={$form.email}
      on:input={(e) => handleChange('email', e.target.value)} />
    {#each ($errors.email || []) as msg}
      <p style="color:red">{msg}</p>
    {/each}
  </div>

  <div>
    <input type="password" placeholder="Password" value={$form.password}
      on:input={(e) => handleChange('password', e.target.value)} />
    {#each ($errors.password || []) as msg}
      <p style="color:red">{msg}</p>
    {/each}
  </div>

  <button type="submit" disabled={!$isValid}>Login</button>
</form>
```

`createValiValid` returns Svelte writable stores. Subscribe with the `$` prefix in templates or
`get()` in script.

### Async validation

Use `.refine(async (value) => ...)` for server-side checks like username availability. `isValidating`
is `true` while the async rule is pending, debounced via `debounceMs`.

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';
  import { vv } from 'vali-valid';

  const registerSchema = vv.object({
    username: vv.string().required().minLength(3).maxLength(20).refine(
      async (value) => {
        const res = await fetch(`/api/users/check?username=${value}`);
        const { available } = await res.json();
        return available; // true = valid, false = invalid
      },
      'Username is already taken.'
    ),
    email: vv.string().required().email(),
  });

  const { form, errors, isValidating, handleChange } = createValiValid({
    schema: registerSchema,
    initial: { username: '', email: '' },
    debounceMs: 400, // debounce async validators to avoid a request per keystroke
  });
</script>

<div>
  <input placeholder="Username" value={$form.username}
    on:input={(e) => handleChange('username', e.target.value)} />
  {#if $isValidating}<span>Checking…</span>{/if}
  {#each ($errors.username || []) as msg}<p style="color:red">{msg}</p>{/each}
</div>
```

### Conditional validation — `.when()`

Dynamic rule mutation (`addFieldValidation`, etc.) is gone in v4 — express conditional fields
directly on the schema instead:

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';
  import { vv } from 'vali-valid';

  const schema = vv.object({
    country: vv.string().required(),
    state: vv.string().when('country', { is: 'US', then: vv.string().required() }),
  });

  const { form, errors, handleChange } = createValiValid({
    schema,
    initial: { country: '', state: '' },
  });
</script>
```

### i18n — runtime locale switching

`vali-valid` ships with built-in error messages in **EN, ES, PT, FR and DE**. Pass a per-instance
`locale`, or call `setLocale()` on the core package to change the global default.

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';
  import { vv } from 'vali-valid';

  const schema = vv.object({
    name: vv.string().required().minLength(3),
    email: vv.string().required().email(),
  });

  const { form, errors, handleChange, validate } = createValiValid({
    schema,
    initial: { name: '', email: '' },
    locale: 'es', // per-instance override — does not mutate the global locale
  });
</script>

<div>
  <input placeholder="Name" value={$form.name}
    on:input={(e) => handleChange('name', e.target.value)} />
  {#each ($errors.name || []) as msg}<p>{msg}</p>{/each}

  <button on:click={() => validate()}>Validate</button>
</div>
```

### criteriaMode

Control whether all failing rules are returned or only the first one per field.

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';
  import { vv } from 'vali-valid';

  // Default: 'all' — all failing rules returned as string[]
  // 'firstError' — only the first failing rule returned

  const { errors } = createValiValid({
    schema: vv.object({ password: vv.string().required().minLength(8) }),
    initial: { password: '' },
    criteriaMode: 'firstError', // stops at the first failing rule
  });
</script>
```

### ruleSets — validate a subset of checks

Useful for a multi-step wizard that needs only the current step's rules active, without
maintaining separate schema instances per step:

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';
  import { vv } from 'vali-valid';

  const schema = vv.object({
    email: vv.string().required().email()
      .refine((v) => v.length > 0, 'Email is required', { ruleSet: 'step1' }),
    plan: vv.string()
      .refine((v) => v.length > 0, 'Plan is required', { ruleSet: 'step2' }),
  });

  const { validate } = createValiValid({
    schema,
    initial: { email: '', plan: '' },
    ruleSets: ['step1'], // only step1-tagged checks run; untagged checks always run too
  });
</script>
```

### warnings — non-blocking messages

A `.refine()`/`.superRefine()` tagged with `{ severity: 'warning' }` (or `'info'`) never fails
validation — it shows up in `warnings`, not `errors`, and never flips `isValid` to `false`:

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';
  import { vv } from 'vali-valid';

  const schema = vv.object({
    password: vv.string().required().minLength(8)
      .refine((v) => v.length >= 12, 'Consider a longer password', { severity: 'warning' }),
  });

  const { form, errors, warnings, handleChange } = createValiValid({
    schema,
    initial: { password: '' },
  });
</script>

<input value={$form.password} on:input={(e) => handleChange('password', e.target.value)} />
{#each ($errors.password || []) as msg}<p style="color:red">{msg}</p>{/each}
{#each ($warnings.password || []) as msg}<p style="color:orange">{msg}</p>{/each}
```

### Server-side errors

After a form submission that returns a 422 from the API, merge server errors directly into the
adapter's state:

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';

  const { form, setServerErrors } = createValiValid({ schema, initial });

  async function onSubmit() {
    const res = await api.register($form);
    if (res.status === 422) {
      setServerErrors({
        email: ['Email is already in use.'],
        username: ['Username is reserved.'],
      });
    }
  }
</script>
```

### Field metadata and array-item validation

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';
  import { vv } from 'vali-valid';

  const schema = vv.object({
    email: vv.string().required().email().meta({ label: 'Email', widget: 'email' }),
    tags: vv.array(vv.string().minLength(2)).min(3, 'Need at least 3 tags'),
  });

  const { fieldMeta, validateArrayItem, validateArrayItemAsync } = createValiValid({
    schema,
    initial: { email: '', tags: [] },
  });

  // Auto-render a label/widget without reaching into the schema directly.
  const emailMeta = fieldMeta('email'); // { label: 'Email', widget: 'email' }

  // Live feedback on one "add tag" input before it's pushed into the array — doesn't
  // trigger the array's own min()/max() checks, which only make sense once committed.
  let tagInput = '';
  $: tagError = validateArrayItem('tags', tagInput);
</script>
```

---

## Svelte 5 — `useValiValid`

Import from the `vali-valid-svelte/svelte5` subpath. Requires a Svelte-aware bundler (SvelteKit or
Vite + `@sveltejs/vite-plugin-svelte`). Same options, same method names as `createValiValid` —
only the returned state is plain reactive properties instead of stores (no `$` prefix, no `get()`).

> **Never destructure the object `useValiValid()` returns.** It exposes its reactive state as
> `get` accessors on a single object (`vvForm.errors`, `vvForm.isValid`, ...) — this is how any
> Svelte 5 composable has to expose reactive state across a module boundary, since `$state`/
> `$derived` bindings only stay reactive within the file the compiler instruments them in. Writing
> `const { errors, isValid } = useValiValid({...})` reads each accessor exactly once and freezes
> the result at that instant — your template silently stops updating, with no error. Keep the
> returned object whole (`const vvForm = useValiValid({...})`) and always read through it
> (`vvForm.errors`, `vvForm.isValid`), the same way you'd use `this` on a class instance.

### Quick start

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
  <div>
    <input placeholder="Email" value={vvForm.form.email}
      oninput={(e) => vvForm.handleChange('email', e.target.value)} />
    {#each (vvForm.errors.email || []) as msg}
      <p style="color:red">{msg}</p>
    {/each}
  </div>

  <div>
    <input type="password" placeholder="Password" value={vvForm.form.password}
      oninput={(e) => vvForm.handleChange('password', e.target.value)} />
    {#each (vvForm.errors.password || []) as msg}
      <p style="color:red">{msg}</p>
    {/each}
  </div>

  <button type="submit" disabled={!vvForm.isValid}>Login</button>
</form>
```

`useValiValid` returns a single object whose properties are `get` accessors backed by `$state`/
`$derived` internally — read every property through the returned reference (`vvForm.form`,
`vvForm.errors`, ...), never destructure it (see the warning above).

### Async validation

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';
  import { vv } from 'vali-valid';

  const registerSchema = vv.object({
    username: vv.string().required().minLength(3).maxLength(20).refine(
      async (value) => {
        const res = await fetch(`/api/users/check?username=${value}`);
        const { available } = await res.json();
        return available;
      },
      'Username is already taken.'
    ),
    email: vv.string().required().email(),
  });

  const vvForm = useValiValid({
    schema: registerSchema,
    initial: { username: '', email: '' },
    debounceMs: 400,
  });
</script>

<div>
  <input placeholder="Username" value={vvForm.form.username}
    oninput={(e) => vvForm.handleChange('username', e.target.value)} />
  {#if vvForm.isValidating}<span>Checking…</span>{/if}
  {#each (vvForm.errors.username || []) as msg}<p style="color:red">{msg}</p>{/each}
</div>
```

### Conditional validation — `.when()`

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';
  import { vv } from 'vali-valid';

  const schema = vv.object({
    country: vv.string().required(),
    state: vv.string().when('country', { is: 'US', then: vv.string().required() }),
  });

  const vvForm = useValiValid({
    schema,
    initial: { country: '', state: '' },
  });
</script>
```

### i18n — runtime locale switching

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';
  import { vv } from 'vali-valid';

  const schema = vv.object({
    name: vv.string().required().minLength(3),
    email: vv.string().required().email(),
  });

  const vvForm = useValiValid({
    schema,
    initial: { name: '', email: '' },
    locale: 'es', // per-instance override — does not mutate the global locale
  });
</script>

<div>
  <input placeholder="Name" value={vvForm.form.name}
    oninput={(e) => vvForm.handleChange('name', e.target.value)} />
  {#each (vvForm.errors.name || []) as msg}<p>{msg}</p>{/each}

  <button onclick={() => vvForm.validate()}>Validate</button>
</div>
```

### criteriaMode

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';
  import { vv } from 'vali-valid';

  const vvForm = useValiValid({
    schema: vv.object({ password: vv.string().required().minLength(8) }),
    initial: { password: '' },
    criteriaMode: 'firstError', // stops at the first failing rule
  });
</script>
```

### Server-side errors

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';

  const vvForm = useValiValid({ schema, initial });

  async function onSubmit() {
    const res = await api.register(vvForm.form);
    if (res.status === 422) {
      vvForm.setServerErrors({
        email: ['Email is already in use.'],
        username: ['Username is reserved.'],
      });
    }
  }
</script>
```

### Field metadata and array-item validation

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';
  import { vv } from 'vali-valid';

  const schema = vv.object({
    email: vv.string().required().email().meta({ label: 'Email', widget: 'email' }),
    tags: vv.array(vv.string().minLength(2)).min(3, 'Need at least 3 tags'),
  });

  const vvForm = useValiValid({ schema, initial: { email: '', tags: [] } });

  // Auto-render a label/widget without reaching into the schema directly.
  const emailMeta = vvForm.fieldMeta('email'); // { label: 'Email', widget: 'email' }

  // Live feedback on one "add tag" input before it's pushed into the array — doesn't
  // trigger the array's own min()/max() checks, which only make sense once committed.
  let tagInput = $state('');
  let tagError = $derived(vvForm.validateArrayItem('tags', tagInput));
</script>
```

---

## Options

Both `createValiValid` and `useValiValid` accept the same options object.

| Option | Type | Default | Description |
|---|---|---|---|
| `schema` | `ObjectSchema<S>` | required | The form's schema — built with `vv.object({...})` |
| `initial` | `ObjectSchema<S>['_output']` | required | Initial form values (stored as-is, no sanitization) |
| `locale` | `string` | global locale | Per-instance locale override (`'en'`, `'es'`, `'pt'`, `'fr'`, `'de'`) |
| `criteriaMode` | `'all' \| 'firstError'` | `'all'` | Return all errors or stop at first |
| `ruleSets` | `string[]` | all checks run | Restricts validation to `.refine()`/`.superRefine()` checks tagged with a matching `{ ruleSet: '...' }`. Untagged checks always run |
| `validateOnMount` | `boolean` | `false` | Run full validation immediately on mount |
| `validateOnBlur` | `boolean` | `false` | Validate a field when it loses focus |
| `validateOnSubmit` | `boolean` | `false` | Suppress per-keystroke validation until first submit |
| `debounceMs` | `number` | `0` | Debounce delay for async validators (ms) |
| `asyncTimeout` | `number` | `10000` | Timeout for async validators (ms) |

---

## Returned API

Both adapters expose the same properties/methods. For Svelte 4, state properties are writable
stores — use the `$` prefix in templates. For Svelte 5, they are plain reactive getters.

| Property / Method | Type | Description |
|---|---|---|
| `form` | `Writable<T>` / `T` | Current form values |
| `errors` | `Writable<FormErrors<T>>` / `FormErrors<T>` | Current validation errors per field |
| `warnings` | `Writable<FormWarnings<T>>` / `FormWarnings<T>` | Current non-blocking (`'warning'`/`'info'`-severity) messages per field — `[]` once validated, never blocks `isValid` |
| `isValid` | `Readable<boolean>` / `boolean` | `true` when all validated fields are null (valid) or untouched |
| `isValidating` | `Readable<boolean>` / `boolean` | `true` while async validation is in progress |
| `isSubmitted` | `Readable<boolean>` / `boolean` | `true` after the first `handleSubmit()` call |
| `isSubmitting` | `Readable<boolean>` / `boolean` | `true` while `handleSubmit()` is executing |
| `submitCount` | `Readable<number>` / `number` | Number of times `handleSubmit()` has been called |
| `touchedFields` | `Readable<Set<keyof T>>` / `Set<keyof T>` | Fields the user has blurred at least once |
| `dirtyFields` | `Readable<Set<keyof T>>` / `Set<keyof T>` | Fields whose value differs from the initial value |
| `handleChange(field, value)` | `void` | Update a field value and optionally trigger validation |
| `handleBlur(field)` | `void` | Mark a field as touched and optionally trigger blur validation |
| `validate()` | `Promise<FormErrors<T>>` | Run full validation (sync + async) on all fields |
| `reset(initial?)` | `void` | Reset form to initial values and clear all errors/state |
| `handleSubmit(onSubmit)` | `(e?) => Promise<void>` | Wraps a submit handler: validates first, calls handler only if valid |
| `setServerErrors(errors)` | `void` | Merge server-side errors into the error state |
| `setValues(values)` | `void` | Programmatically set one or more field values |
| `trigger(field?)` | `Promise<FormErrors<T>>` | Manually trigger validation for a field or all fields |
| `clearErrors(field?)` | `void` | Clear one field's error (or all errors) |
| `getValues()` | `T` | Deep clone of the current form state |
| `fieldMeta(field)` | `Record<string, unknown> \| undefined` | Whatever was passed to that field's `.meta({...})` call, or `undefined` if it never called `.meta()` |
| `validateArrayItem(field, value)` | `string[] \| null` | Validates one array element against the field's item schema in isolation, without re-running the array's own `.min()`/`.max()`/`.arrayUnique()` checks. Throws if `field` isn't a `vv.array()` field |
| `validateArrayItemAsync(field, value)` | `Promise<string[] \| null>` | Async counterpart of `validateArrayItem()`, for an item schema with async rules |
| `destroy()` | `void` | Cancel pending async work and unsubscribe (called automatically on component destroy) |

---

## Requirements

| Peer dependency | Minimum version |
|---|---|
| `svelte` | `4.0.0` |
| `vali-valid` | `4.7.2` |

---

## Links

- [Documentation](https://vali-valid.dev/svelte)
- [vali-valid core on npm](https://www.npmjs.com/package/vali-valid)
- [GitHub](https://github.com/UBF21/Vali-Valid-Svelte)

---

## License

MIT

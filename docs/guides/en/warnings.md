# Warnings

Not every validation message should block a form. A password that's *valid* but weak, or a field
that's technically fine but worth double-checking, belongs in a channel that's visible to the user
without preventing submission. `vali-valid`'s `severity` option on `.refine()`/`.superRefine()`
covers exactly that, and this adapter surfaces it as a separate `warnings` state.

## Tagging a check as a warning

```ts
import { vv } from 'vali-valid';

const schema = vv.object({
  password: vv.string().required().minLength(8)
    .refine((v) => v.length >= 12, 'Consider a longer password', { severity: 'warning' }),
});
```

`severity` accepts `'warning'` or `'info'`. Either value routes the message to `warnings`, never
to `errors`, and **never flips `isValid` to `false`** — a field with only warnings is still valid.

## Reading warnings

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';

  const { form, errors, warnings, handleChange } = createValiValid({ schema, initial: { password: '' } });
</script>

<input value={$form.password} on:input={(e) => handleChange('password', e.target.value)} />
{#each ($errors.password || []) as msg}<p style="color:red">{msg}</p>{/each}
{#each ($warnings.password || []) as msg}<p style="color:orange">{msg}</p>{/each}
```

With `useValiValid`, same thing without the `$` prefix: `vvForm.warnings.password`.

## `FormWarnings<T>` vs. `FormErrors<T>` — the one shape difference

They look similar but are not interchangeable:

| State | Untouched field | Valid field | Invalid/has messages |
|---|---|---|---|
| `errors[field]` | `undefined` | `null` | `string[]` |
| `warnings[field]` | `undefined` | `[]` | `string[]` |

`errors` uses `null` for "validated and clean" so callers can distinguish "never checked" from
"checked, no problems." `warnings` never uses `null` — a field with no warnings is always `[]`
once it's been validated at least once, so you can render `warnings.password.length > 0` or
`.map()` over it unconditionally without a null check. Keep this distinction in mind if you write
a shared rendering helper for both.

## Combined write path

Both errors and warnings for a field are written from the **same** validation result in a single
internal update (`setFieldResult()`), whether the check was sync or async — so you never observe
`errors` and `warnings` momentarily out of sync with each other for the same field.

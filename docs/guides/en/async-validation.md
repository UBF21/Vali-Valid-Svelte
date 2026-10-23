# Async validation

Use an async `.refine()`/`.superRefine()` rule for checks that need a round trip — username
availability, email-already-registered, etc. The adapter handles debouncing and protects against
out-of-order responses for you.

## Basic example

```ts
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
```

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';

  const { form, errors, isValidating, handleChange } = createValiValid({
    schema: registerSchema,
    initial: { username: '', email: '' },
    debounceMs: 400, // wait 400ms of silence before firing the async check
  });
</script>

<input value={$form.username} on:input={(e) => handleChange('username', e.target.value)} />
{#if $isValidating}<span>Checking…</span>{/if}
{#each ($errors.username || []) as msg}<p>{msg}</p>{/each}
```

Same shape with `useValiValid` — just read `vvForm.isValidating` / `vvForm.errors.username`
instead of the store-prefixed versions.

## What `debounceMs` does

`handleChange()` on a field with an async rule doesn't call the validator immediately. It starts
(or restarts) a timer of `debounceMs` milliseconds; only once the user stops typing for that long
does the validator actually run. Default is `0` — every keystroke fires a request, which is almost
never what you want for a network call. `400`–`600` ms is a reasonable starting point.

Fields *without* their own async rule, in a schema that has async rules *somewhere*, still resolve
immediately (no artificial delay) — the debounce only applies to the field(s) that actually need
the network round trip.

## The staleness guard

Async responses don't always arrive in the order they were sent. Say the user types `"al"`, then
quickly `"alice"` — two requests go out. If the `"al"` check happens to resolve *after* the
`"alice"` check, a naive implementation would overwrite the correct `"alice"` result with the
stale `"al"` result.

Internally, every scheduled async check is tagged with the current **field epoch** at schedule
time. When a response comes back, the adapter compares that tag against the field's *current*
epoch — if a newer call for the same field has since superseded it, the stale result is discarded
and never written to `errors`/`warnings`. Only the most recent in-flight check for a field can
ever win.

A separate **global epoch** does the same thing at the whole-form level: calling `validate()` or
`reset()` bumps it, so any async check still in flight from before that call is ignored once it
settles.

## Timeouts and failures

`asyncTimeout` (default `10000` ms) caps how long an async validator is allowed to run — if it
doesn't resolve in time, the check is treated as rejected.

On rejection or timeout, the adapter **keeps the field's last known-good error state** rather than
clearing it or throwing. This is deliberate: a flaky network blip shouldn't silently mark a
previously-invalid field as valid, and it shouldn't surface an unhandled promise rejection either.
`trigger(field)` follows the same contract when called manually.

## `isValidating`

`true` whenever there's a pending debounce timer or an in-flight async request for any field (or
during a whole-form `validate()`/`handleSubmit()`). Use it to show a "Checking…" indicator; it
automatically flips back to `false` once every pending check settles.

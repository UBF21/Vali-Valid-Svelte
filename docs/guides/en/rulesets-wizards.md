# RuleSets for multi-step wizards

A multi-step form usually needs to validate only the fields of the *current* step, while leaving
later steps' required-ness alone until the user actually gets there. `ruleSets` lets one schema
cover every step instead of juggling a separate schema instance per step.

## Tagging checks

Tag any `.refine()`/`.superRefine()`/`.check()` call with `{ ruleSet: '<name>' }`. Untagged checks
(built-ins like `.required()`, `.email()`, `.minLength()` included) always run, regardless of
`ruleSets` — only tagged checks are restricted.

```ts
import { vv } from 'vali-valid';

const wizardSchema = vv.object({
  email: vv.string().required().email(),
  plan: vv.string()
    .refine((v) => v.length > 0, 'Plan is required', { ruleSet: 'step2' }),
  billingAddress: vv.string()
    .refine((v) => v.length > 0, 'Address is required', { ruleSet: 'step3' }),
});
```

## Full wizard example (`useValiValid`)

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';
  import { vv } from 'vali-valid';

  const wizardSchema = vv.object({
    email: vv.string().required().email(),
    plan: vv.string().refine((v) => v.length > 0, 'Plan is required', { ruleSet: 'step2' }),
    billingAddress: vv.string().refine((v) => v.length > 0, 'Address is required', { ruleSet: 'step3' }),
  });

  let currentStep = $state(1);
  const stepRuleSets = { 1: [], 2: ['step2'], 3: ['step2', 'step3'] };

  // ruleSets is construction-time only — a new step means a new instance.
  let vvForm = $derived(useValiValid({
    schema: wizardSchema,
    initial: { email: '', plan: '', billingAddress: '' },
    ruleSets: stepRuleSets[currentStep],
  }));

  function next() {
    if (currentStep < 3) currentStep += 1;
  }
</script>

<input value={vvForm.form.email} oninput={(e) => vvForm.handleChange('email', e.target.value)} />
{#each (vvForm.errors.email || []) as msg}<p>{msg}</p>{/each}

{#if currentStep >= 2}
  <input value={vvForm.form.plan} oninput={(e) => vvForm.handleChange('plan', e.target.value)} />
  {#each (vvForm.errors.plan || []) as msg}<p>{msg}</p>{/each}
{/if}

<button onclick={next}>Next</button>
```

The same pattern works with `createValiValid` — rebuild the store instance (e.g. inside a
reactive `$:` block keyed on the step, or a small wrapper function) whenever the step changes.

## The construction-time-only caveat

`ruleSets` is read **once**, when `createValiValid()`/`useValiValid()` is called — it is not a
reactive option you can mutate on an existing instance after the fact. Changing which rule set is
active for a later step means constructing a **new** instance with the new `ruleSets` array (as
in the `$derived` example above), not calling some `setRuleSets()` method — there isn't one.

If your wizard needs to preserve already-entered values across that rebuild, pass them back in via
`initial` (or call `setValues()` on the new instance right after construction) — a fresh instance
starts from whatever `initial` you give it, it does not inherit the previous instance's `form`
state automatically.

## Reading the current step's validity

`isValid` reflects only the checks that are currently allowed to run (untagged checks + whichever
`ruleSets` are active) — a field whose only validation rule belongs to a *later* step's rule set is
treated as passing until that rule set is included.

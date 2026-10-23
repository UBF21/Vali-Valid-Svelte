# Array fields

For an array field (`vv.array(itemSchema)`), the array's own checks — `.min()`, `.max()`,
`.arrayUnique()`, etc. — only make sense once an item has actually been added to the array. But a
"add tag" / "add email" style input usually wants to validate the *candidate* value before the
user commits it. `validateArrayItem()` and its async counterpart `validateArrayItemAsync()` do
exactly that, in isolation.

## Setup

```ts
import { vv } from 'vali-valid';

const schema = vv.object({
  tags: vv.array(vv.string().minLength(2)).min(3, 'Need at least 3 tags'),
});
```

## Sync item validation

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';

  const { form, errors, handleChange, validateArrayItem } = createValiValid({
    schema,
    initial: { tags: [] },
  });

  let tagInput = '';
  $: tagError = validateArrayItem('tags', tagInput);

  function addTag() {
    if (tagError) return;
    handleChange('tags', [...$form.tags, tagInput]);
    tagInput = '';
  }
</script>

<input bind:value={tagInput} />
{#if tagError}<p>{tagError.join(', ')}</p>{/if}
<button on:click={addTag}>Add tag</button>

<ul>{#each $form.tags as tag}<li>{tag}</li>{/each}</ul>
{#each ($errors.tags || []) as msg}<p>{msg}</p>{/each}
```

`validateArrayItem(field, value)` returns `string[] | null` — `null` means the candidate value is
valid against the item schema, a non-empty array is the list of failing messages. It validates
**only** the item schema (`vv.string().minLength(2)` in this example) — it does not run the
array-level `.min(3, ...)` check, since that check is about the array's length, not any single
item's content.

## Async item validation

If the item schema itself has an async rule (e.g. checking each tag against a server-side
denylist), use `validateArrayItemAsync()` instead — same contract, returns a `Promise<string[] |
null>`:

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';

  const schema = vv.object({
    tags: vv.array(
      vv.string().minLength(2).refine(async (v) => !(await isBanned(v)), 'Tag not allowed')
    ).min(3),
  });

  const vvForm = useValiValid({ schema, initial: { tags: [] } });

  let tagInput = $state('');
  let tagError = $state(null);

  async function checkTag() {
    tagError = await vvForm.validateArrayItemAsync('tags', tagInput);
  }
</script>

<input bind:value={tagInput} oninput={checkTag} />
{#if tagError}<p>{tagError.join(', ')}</p>{/if}
```

Unlike field-level async validation (`handleChange` → debounced, epoch-guarded), calls to
`validateArrayItem(Async)` are **not** debounced and **not** tied into the field epoch machinery —
each call is an independent, one-off check against the item schema. Debounce it yourself (e.g.
with your own `setTimeout`) if you're calling it on every keystroke against a real backend.

## Errors if the field isn't an array

Both methods throw if `field` doesn't resolve to a `vv.array()` schema — they're meant to be
called against a field you already know is an array field, not used defensively to probe a
schema's shape.

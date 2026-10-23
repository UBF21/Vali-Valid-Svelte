# Campos de array

Para un campo array (`vv.array(itemSchema)`), los checks propios del array — `.min()`, `.max()`,
`.arrayUnique()`, etc. — solo tienen sentido una vez que un item ya se agregó al array. Pero un
input tipo "agregar tag" / "agregar email" normalmente quiere validar el valor *candidato* antes
de que el usuario lo confirme. `validateArrayItem()` y su contraparte async
`validateArrayItemAsync()` hacen exactamente eso, de forma aislada.

## Setup

```ts
import { vv } from 'vali-valid';

const schema = vv.object({
  tags: vv.array(vv.string().minLength(2)).min(3, 'Need at least 3 tags'),
});
```

## Validación sync de un item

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

`validateArrayItem(field, value)` devuelve `string[] | null` — `null` significa que el valor
candidato es válido contra el esquema de item, un array no vacío es la lista de mensajes que
fallan. Valida **solo** el esquema de item (`vv.string().minLength(2)` en este ejemplo) — no
corre el check a nivel array `.min(3, ...)`, ya que ese check es sobre la longitud del array, no
sobre el contenido de un item individual.

## Validación async de un item

Si el propio esquema de item tiene una regla async (por ejemplo, chequear cada tag contra una
lista negra del servidor), usá `validateArrayItemAsync()` en su lugar — mismo contrato, devuelve
una `Promise<string[] | null>`:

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

A diferencia de la validación async a nivel de campo (`handleChange` → con debounce y guard de
epoch), las llamadas a `validateArrayItem(Async)` **no** tienen debounce y **no** están ligadas
a la maquinaria de epoch de campo — cada llamada es un check independiente y puntual contra el
esquema de item. Hacele debounce vos mismo (por ejemplo con tu propio `setTimeout`) si lo llamás
en cada tecla contra un backend real.

## Errores si el campo no es un array

Ambos métodos lanzan una excepción si `field` no resuelve a un esquema `vv.array()` — están
pensados para llamarse contra un campo que ya sabés que es un campo array, no para usarse
defensivamente para sondear la forma de un esquema.

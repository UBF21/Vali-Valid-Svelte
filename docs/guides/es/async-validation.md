# Validación async

Usá una regla async `.refine()`/`.superRefine()` para checks que necesitan un round trip —
disponibilidad de username, email ya registrado, etc. El adaptador maneja el debounce y te
protege de respuestas fuera de orden automáticamente.

## Ejemplo básico

```ts
import { vv } from 'vali-valid';

const registerSchema = vv.object({
  username: vv.string().required().minLength(3).maxLength(20).refine(
    async (value) => {
      const res = await fetch(`/api/users/check?username=${value}`);
      const { available } = await res.json();
      return available; // true = válido, false = inválido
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
    debounceMs: 400, // esperá 400ms de silencio antes de disparar el check async
  });
</script>

<input value={$form.username} on:input={(e) => handleChange('username', e.target.value)} />
{#if $isValidating}<span>Checking…</span>{/if}
{#each ($errors.username || []) as msg}<p>{msg}</p>{/each}
```

Misma forma con `useValiValid` — solo leé `vvForm.isValidating` / `vvForm.errors.username` en
lugar de las versiones con prefijo de store.

## Qué hace `debounceMs`

`handleChange()` en un campo con una regla async no llama al validador inmediatamente. Arranca
(o reinicia) un timer de `debounceMs` milisegundos; solo una vez que el usuario deja de escribir
durante ese tiempo corre el validador de verdad. El default es `0` — cada tecla dispara un
request, que casi nunca es lo que querés para una llamada de red. `400`–`600` ms es un punto de
partida razonable.

Los campos *sin* su propia regla async, en un esquema que tiene reglas async *en algún lado*,
siguen resolviendo inmediatamente (sin demora artificial) — el debounce solo aplica al/los
campo(s) que efectivamente necesitan el round trip de red.

## El guard de staleness

Las respuestas async no siempre llegan en el orden en que se enviaron. Supongamos que el usuario
escribe `"al"`, y rápido después `"alice"` — salen dos requests. Si el check de `"al"` resuelve
*después* del check de `"alice"`, una implementación naive sobrescribiría el resultado correcto
de `"alice"` con el resultado desactualizado de `"al"`.

Internamente, cada check async programado se etiqueta con el **epoch del campo** vigente al
momento de programarse. Cuando llega una respuesta, el adaptador compara esa etiqueta contra el
epoch *actual* del campo — si una llamada más nueva para el mismo campo ya lo superó, el
resultado desactualizado se descarta y nunca se escribe en `errors`/`warnings`. Solo el check
más reciente en vuelo para un campo puede ganar.

Un **epoch global** separado hace lo mismo a nivel de todo el formulario: llamar a `validate()`
o `reset()` lo incrementa, así que cualquier check async que todavía esté en vuelo de antes de
esa llamada se ignora cuando resuelve.

## Timeouts y fallos

`asyncTimeout` (default `10000` ms) limita cuánto puede tardar un validador async — si no resuelve
a tiempo, el check se trata como rechazado.

Ante un rechazo o timeout, el adaptador **mantiene el último estado de error conocido del campo**
en vez de limpiarlo o lanzar una excepción. Esto es deliberado: un hiccup de red no debería marcar
en silencio como válido a un campo que antes era inválido, y tampoco debería surgir como una
promise rejection sin manejar. `trigger(field)` sigue el mismo contrato cuando se llama
manualmente.

## `isValidating`

`true` siempre que haya un timer de debounce pendiente o un request async en vuelo para
cualquier campo (o durante un `validate()`/`handleSubmit()` de todo el formulario). Usalo para
mostrar un indicador de "Checking…"; vuelve a `false` automáticamente una vez que todos los
checks pendientes resuelven.

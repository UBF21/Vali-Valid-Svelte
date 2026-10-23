# Warnings

No todos los mensajes de validación deberían bloquear un formulario. Una contraseña que es
*válida* pero débil, o un campo que técnicamente está bien pero vale la pena revisar, pertenece a
un canal visible para el usuario sin impedir el submit. La opción `severity` de `vali-valid` en
`.refine()`/`.superRefine()` cubre exactamente eso, y este adaptador la expone como un estado
`warnings` separado.

## Etiquetar un check como warning

```ts
import { vv } from 'vali-valid';

const schema = vv.object({
  password: vv.string().required().minLength(8)
    .refine((v) => v.length >= 12, 'Consider a longer password', { severity: 'warning' }),
});
```

`severity` acepta `'warning'` o `'info'`. Cualquiera de los dos valores enruta el mensaje a
`warnings`, nunca a `errors`, y **nunca pone `isValid` en `false`** — un campo que solo tiene
warnings sigue siendo válido.

## Leer warnings

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';

  const { form, errors, warnings, handleChange } = createValiValid({ schema, initial: { password: '' } });
</script>

<input value={$form.password} on:input={(e) => handleChange('password', e.target.value)} />
{#each ($errors.password || []) as msg}<p style="color:red">{msg}</p>{/each}
{#each ($warnings.password || []) as msg}<p style="color:orange">{msg}</p>{/each}
```

Con `useValiValid`, lo mismo sin el prefijo `$`: `vvForm.warnings.password`.

## `FormWarnings<T>` vs. `FormErrors<T>` — la única diferencia de forma

Se parecen pero no son intercambiables:

| Estado | Campo sin tocar | Campo válido | Inválido/con mensajes |
|---|---|---|---|
| `errors[field]` | `undefined` | `null` | `string[]` |
| `warnings[field]` | `undefined` | `[]` | `string[]` |

`errors` usa `null` para "validado y limpio" para que quien lo consume pueda distinguir "nunca
chequeado" de "chequeado, sin problemas." `warnings` nunca usa `null` — un campo sin warnings es
siempre `[]` una vez que se validó al menos una vez, así que podés renderizar
`warnings.password.length > 0` o hacer `.map()` sobre él sin chequeo de null. Tené esta
distinción en mente si escribís un helper de render compartido para ambos.

## Ruta de escritura combinada

Tanto los errors como los warnings de un campo se escriben desde el **mismo** resultado de
validación en una única actualización interna (`setFieldResult()`), sea el check sync o async —
así que nunca vas a observar `errors` y `warnings` momentáneamente desincronizados entre sí para
el mismo campo.

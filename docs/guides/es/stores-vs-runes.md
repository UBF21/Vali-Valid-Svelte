# Stores vs. runas

Este adaptador es único entre los cuatro adaptadores de framework de `vali-valid`: expone **dos**
puntos de entrada sobre exactamente el mismo motor interno (`createFormCore`, en
`src/internal/core.ts`/`core-async.ts`/`core-state.ts`). Mismas opciones, mismos nombres de
método, mismo comportamiento de validación — solo cambia cómo *leés* el estado resultante.

## `createValiValid` — stores de Svelte

```ts
import { createValiValid } from 'vali-valid-svelte';

const { form, errors, warnings, isValid, isValidating, handleChange } = createValiValid({
  schema,
  initial,
});
```

`form`, `errors`, `warnings`, `isValid`, `isValidating`, `isSubmitted`, `isSubmitting`,
`submitCount`, `touchedFields`, `dirtyFields` son todos **stores `Readable`/`Writable`** de
Svelte.

- En un template `.svelte`, prefijá con `$` para auto-suscribirte: `$form.email`, `$errors.email`.
- En código de script/TS plano (fuera de un componente, por ejemplo un test), usá `get()` de
  `svelte/store`:

```ts
import { get } from 'svelte/store';
console.log(get(form).email);
```

- Desestructurar es seguro aquí — cada store es un objeto suscribible independiente, así que
  `const { form, errors } = createValiValid(...)` funciona bien, igual que con cualquier otro
  store de Svelte.
- La limpieza es automática cuando se llama dentro del lifecycle de un componente (registra
  `onDestroy` internamente). Fuera de un componente (scope de módulo, tests), llamá vos mismo al
  `destroy()` devuelto.

## `useValiValid` — runas de Svelte 5

```ts
import { useValiValid } from 'vali-valid-svelte/svelte5';

const vvForm = useValiValid({ schema, initial });
```

Internamente, `useValiValid` mantiene un snapshot `$state` y expone cada campo como un accessor
`get` en el objeto devuelto (`vvForm.form`, `vvForm.errors`, ...). Leé directamente de ese objeto
— no se necesita prefijo `$`, es reactividad plana de Svelte 5.

**No desestructures el valor de retorno.** Los bindings `$state`/`$derived` solo se mantienen
reactivos dentro del archivo que el compilador de Svelte instrumenta — un accessor `get` que
cruza un límite de módulo se comporta como cualquier otra propiedad de objeto una vez leído. Esto
funciona:

```svelte
<input value={vvForm.form.email} oninput={(e) => vvForm.handleChange('email', e.target.value)} />
```

Esto se rompe en silencio (lee el accessor una sola vez, congela el valor para siempre, sin error,
sin warning):

```svelte
<script>
  const { form, errors } = vvForm; // NO — snapshot congelado en este instante
</script>
<input value={form.email} /> <!-- nunca se vuelve a actualizar -->
```

Mantené el objeto entero y leé siempre a través de él, de la misma forma que usarías `this` en
una instancia de clase.

La limpieza corre automáticamente vía la función de limpieza devuelta por `$effect` cuando el
componente se desmonta. No hay un registro de lifecycle separado del que preocuparse —
`useValiValid` debe llamarse dentro de la inicialización del componente (nivel superior del
script de un archivo `.svelte`/`.svelte.ts`), la misma restricción que cualquier otra runa.

## Comparación lado a lado

| | `createValiValid` | `useValiValid` |
|---|---|---|
| Versión de Svelte | 3, 4, o 5 (modo legacy) | 5 con runas |
| Import path | `'vali-valid-svelte'` | `'vali-valid-svelte/svelte5'` |
| Forma del estado devuelto | Stores (`Readable`/`Writable`) | Objeto plano con accessors `get` |
| Lectura en template | `$form.email` | `vvForm.form.email` |
| Lectura en script | `get(form).email` | `vvForm.form.email` |
| ¿Es seguro desestructurar? | Sí | **No** |
| Limpieza | Automática vía `onDestroy` (manual con `destroy()` fuera de componentes) | Automática vía cleanup de `$effect` |

Todo lo demás — opciones, firmas de método, semántica de validación (debounce, guard de epoch,
`ruleSets`, warnings, items de array) — es idéntico. Elegí según el modelo de reactividad que ya
usa tu componente, no según features.

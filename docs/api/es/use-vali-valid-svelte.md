# Referencia de API — `useValiValid`

```ts
import { useValiValid } from 'vali-valid-svelte/svelte5';
```

Punto de entrada basado en runas de Svelte 5. Requiere un bundler compatible con runas
(SvelteKit o Vite + `@sveltejs/vite-plugin-svelte`). Para el punto de entrada basado en stores
(Svelte 3/4/5-legacy), ver [create-vali-valid.md](create-vali-valid.md).

```ts
function useValiValid<S extends Shape>(
  options: UseValiValidOptions<S>
): UseValiValidReturn<ObjectSchema<S>['_output']>
```

Debe llamarse dentro del setup de un componente (nivel superior del script de un archivo
`.svelte`/`.svelte.ts`), la misma restricción que cualquier otra runa (`$state`, `$effect`) — usa
`$effect` internamente para suscribirse al motor compartido y limpiar al desmontar.

## Opciones

Idénticas a las opciones de `createValiValid` — ver la
[tabla de opciones en create-vali-valid.md](create-vali-valid.md#opciones). `UseValiValidOptions<S>`
y `CreateValiValidOptions<S>` son la misma forma (`FormCoreOptions<S>`).

| Opción | Tipo | Default |
|---|---|---|
| `schema` | `ObjectSchema<S>` | requerido |
| `initial` | `ObjectSchema<S>['_output']` | requerido |
| `validateOnBlur` | `boolean` | `false` |
| `validateOnSubmit` | `boolean` | `false` |
| `debounceMs` | `number` | `0` |
| `criteriaMode` | `'all' \| 'firstError'` | `'all'` |
| `locale` | `string` | locale global |
| `validateOnMount` | `boolean` | `false` |
| `asyncTimeout` | `number` | `10000` |
| `ruleSets` | `string[]` | corren todos los checks etiquetados |

## Valor de retorno

**Nunca desestructures este valor de retorno** — ver
[stores-vs-runes.md](../../guides/es/stores-vs-runes.md). Cada propiedad de estado de abajo es
un accessor `get` respaldado por un snapshot `$state` compartido; leelas directamente del objeto
devuelto (`vvForm.form`, no `const { form } = vvForm`).

| Propiedad | Tipo | Descripción |
|---|---|---|
| `form` | `T` | Valores actuales del formulario. |
| `errors` | `FormErrors<T>` | Errores por campo. `undefined` = sin tocar, `null` = válido, `string[]` = mensajes que fallan. |
| `warnings` | `FormWarnings<T>` | Mensajes no bloqueantes por campo (`'warning'`/`'info'`). `undefined` = sin tocar, `[]` = validado sin warnings, `string[]` = tiene warnings. Nunca bloquea `isValid`. |
| `isValid` | `boolean` | `true` cuando cada campo validado es `null` o `undefined` en `errors`. |
| `isValidating` | `boolean` | `true` mientras haya un timer de debounce o request async pendiente. |
| `isSubmitted` | `boolean` | `true` después de la primera llamada a `handleSubmit()`. |
| `isSubmitting` | `boolean` | `true` mientras corre la función devuelta por `handleSubmit()`. |
| `submitCount` | `number` | Cantidad de veces que se invocó la función devuelta por `handleSubmit()`. |
| `touchedFields` | `Set<keyof T>` | Campos que dispararon `handleBlur()` al menos una vez. |
| `dirtyFields` | `Set<keyof T>` | Campos cuyo valor actual difiere del valor inicial, por igualdad de referencia. |

| Método | Firma | Descripción |
|---|---|---|
| `handleChange` | `<K extends keyof T>(field: K, value: T[K]) => void` | Mismo comportamiento que el `handleChange` de `createValiValid`. |
| `handleBlur` | `(field: keyof T) => void` | Mismo comportamiento que el `handleBlur` de `createValiValid`. |
| `validate` | `() => Promise<FormErrors<T>>` | Corre la validación completa (sync + async) de cada campo. |
| `reset` | `(newInitial?: Partial<T>) => void` | Resetea form/errors/warnings/touched/dirty/estado de submit, cancelando trabajo async en vuelo. |
| `handleSubmit` | `(onSubmit: (form: T) => void \| Promise<void>) => (e?: Event) => Promise<void>` | Devuelve un manejador de submit con el mismo contrato validar-y-luego-llamar-si-es-válido que `createValiValid`. |
| `setServerErrors` | `(serverErrors: Partial<FormErrors<T>>) => void` | Combina errores devueltos por el servidor en `errors`. |
| `setValues` | `(values: Partial<T>) => void` | Setea programáticamente uno o más valores de campo. |
| `trigger` | `(field?: keyof T) => Promise<FormErrors<T>>` | Valida manualmente un campo o todo el formulario. |
| `clearErrors` | `(field?: keyof T) => void` | Limpia los errors/warnings de un campo o de todos. |
| `getValues` | `() => T` | Devuelve un clon profundo del estado actual del formulario. |
| `fieldMeta` | `(field: keyof T) => Record<string, unknown> \| undefined` | Devuelve el payload de `.meta({...})` de ese campo, si existe. |
| `validateArrayItem` | `(field: keyof T, value: unknown) => string[] \| null` | Valida un valor candidato contra el esquema de item de un campo array, de forma aislada. |
| `validateArrayItemAsync` | `(field: keyof T, value: unknown) => Promise<string[] \| null>` | Contraparte async de `validateArrayItem`. |
| `destroy` | `() => void` | Cancela trabajo async/debounce pendiente y se desuscribe. Se llama automáticamente al desmontar el componente vía el cleanup de `$effect` — normalmente no necesitás llamarlo vos mismo. |

## `FormErrors<T>` / `FormWarnings<T>`

```ts
type FormErrors<T> = { [K in keyof T]?: string[] | null };
type FormWarnings<T> = { [K in keyof T]?: string[] };
```

Ver [warnings.md](../../guides/es/warnings.md) para la diferencia semántica entre ambas formas.

## Nota sobre type-checking

`useValiValid.svelte.ts` usa sintaxis de runas de Svelte 5 (`$state`, `$effect`), que `tsc` plano
no puede parsear — está marcado `// @ts-nocheck` y se type-checkea por separado vía `svelte-check`
(`npm run check:svelte`), no vía `npm run typecheck`. Esto no afecta a quien consume el paquete —
las definiciones `.d.ts`/tipos publicados para este punto de entrada están completamente
tipados; solo significa que este archivo fuente en particular queda excluido del paso del
compilador TypeScript plano dentro de este repo.

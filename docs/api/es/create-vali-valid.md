# Referencia de API — `createValiValid`

```ts
import { createValiValid } from 'vali-valid-svelte';
```

Punto de entrada basado en stores de Svelte. Funciona con Svelte 3, 4 y 5 (modo legacy/stores).
Para el punto de entrada de runas de Svelte 5, ver
[use-vali-valid-svelte.md](use-vali-valid-svelte.md).

```ts
function createValiValid<S extends Shape>(
  options: CreateValiValidOptions<S>
): CreateValiValidReturn<ObjectSchema<S>['_output']>
```

## Opciones

| Opción | Tipo | Default | Descripción |
|---|---|---|---|
| `schema` | `ObjectSchema<S>` | requerido | El esquema del formulario, construido con `vv.object({...})`. |
| `initial` | `ObjectSchema<S>['_output']` | requerido | Valores iniciales del formulario. Se almacenan y comparan tal cual — sin sanitización ni coerción automática. |
| `validateOnBlur` | `boolean` | `false` | Valida un campo cuando pierde el foco (`handleBlur`). |
| `validateOnSubmit` | `boolean` | `false` | Suprime la validación por tecla/por blur hasta la primera llamada a `handleSubmit()`. |
| `debounceMs` | `number` | `0` | Delay de debounce (ms) antes de correr validadores async tras un cambio. |
| `criteriaMode` | `'all' \| 'firstError'` | `'all'` | `'all'` devuelve todas las reglas que fallan por campo; `'firstError'` se detiene en la primera. |
| `locale` | `string` | locale global | Override de locale por instancia (`'en'`, `'es'`, `'pt'`, `'fr'`, `'de'`). No muta el default global. |
| `validateOnMount` | `boolean` | `false` | Corre la validación completa una vez, justo después de construir. |
| `asyncTimeout` | `number` | `10000` | Timeout (ms) para validadores async. Un validador que no resuelve a tiempo se trata como rechazado. |
| `ruleSets` | `string[]` | corren todos los checks etiquetados | Restringe qué llamadas `.refine()`/`.superRefine()`/`.check()` etiquetadas con `{ ruleSet: '...' }` corren. Los checks sin etiqueta siempre corren. Se lee una sola vez al construir — no es reactiva (ver [rulesets-wizards.md](../../guides/es/rulesets-wizards.md)). |

## Valor de retorno

Cada propiedad de estado es un store de Svelte. Se lee con `$` en templates, `get()` en otro lado.

| Propiedad | Tipo | Descripción |
|---|---|---|
| `form` | `Writable<T>` | Valores actuales del formulario. |
| `errors` | `Readable<FormErrors<T>>` | Errores por campo. `undefined` = sin tocar, `null` = válido, `string[]` = mensajes que fallan. |
| `warnings` | `Readable<FormWarnings<T>>` | Mensajes no bloqueantes por campo (`'warning'`/`'info'`). `undefined` = sin tocar, `[]` = validado sin warnings, `string[]` = tiene warnings. Nunca bloquea `isValid`. |
| `isValid` | `Readable<boolean>` | `true` cuando cada campo validado es `null` o `undefined` en `errors`. |
| `isValidating` | `Readable<boolean>` | `true` mientras haya un timer de debounce o request async pendiente. |
| `isSubmitted` | `Readable<boolean>` | `true` después de la primera llamada a `handleSubmit()`. |
| `isSubmitting` | `Readable<boolean>` | `true` mientras corre la función devuelta por `handleSubmit()`. |
| `submitCount` | `Readable<number>` | Cantidad de veces que se invocó la función devuelta por `handleSubmit()`. |
| `touchedFields` | `Readable<Set<keyof T>>` | Campos que dispararon `handleBlur()` al menos una vez. |
| `dirtyFields` | `Readable<Set<keyof T>>` | Campos cuyo valor actual difiere del valor inicial, por igualdad de referencia (no igualdad profunda — un objeto/array/Date nuevo pero profundamente igual sigue contando como dirty). |

| Método | Firma | Descripción |
|---|---|---|
| `handleChange` | `<K extends keyof T>(field: K, value: T[K]) => void` | Actualiza el valor del campo y, salvo que `validateOnBlur`/`validateOnSubmit` pre-submit lo suprima, corre la validación de ese campo (y de cualquier campo que dependa de él vía `.when()`). |
| `handleBlur` | `(field: keyof T) => void` | Marca el campo como touched y, si `validateOnBlur` o (`validateOnSubmit` + ya enviado), lo valida. |
| `validate` | `() => Promise<FormErrors<T>>` | Corre la validación completa (sync + async) de cada campo, cancelando primero cualquier check async por campo en vuelo. Devuelve los errores resultantes. |
| `reset` | `(newInitial?: Partial<T>) => void` | Resetea `form` al `initial` original (combinado con `newInitial` si se da), limpia `errors`/`warnings`, `touchedFields`, `dirtyFields`, y resetea el estado de submit. Cancela trabajo async en vuelo. |
| `handleSubmit` | `(onSubmit: (form: T) => void \| Promise<void>) => (e?: Event) => Promise<void>` | Devuelve un manejador de evento: llama a `e.preventDefault()` si está disponible, marca el formulario como enviado, corre `validate()` completo, y llama a `onSubmit` con el snapshot del formulario tomado *antes* de validar solo si el resultado es válido. Llamadas re-entrantes mientras un submit sigue corriendo se ignoran (submit lock). |
| `setServerErrors` | `(serverErrors: Partial<FormErrors<T>>) => void` | Combina errores devueltos por el servidor en el estado `errors` actual (por ejemplo, tras una respuesta 422). |
| `setValues` | `(values: Partial<T>) => void` | Setea programáticamente uno o más valores de campo, actualiza `dirtyFields` en consecuencia, y (salvo que se suprima) valida cada campo cambiado. |
| `trigger` | `(field?: keyof T) => Promise<FormErrors<T>>` | Valida manualmente un campo (o, si se omite, todo el formulario vía `validate()`). Ante rechazo/timeout async de un campo individual, mantiene el último estado de error conocido de ese campo en vez de lanzar una excepción. |
| `clearErrors` | `(field?: keyof T) => void` | Limpia los `errors`/`warnings` de un campo (poniendo `errors[field]` de vuelta en `null`, `warnings[field]` en `[]`), o de todos los campos si se omite. |
| `getValues` | `() => T` | Devuelve un clon profundo del estado actual del formulario. |
| `fieldMeta` | `(field: keyof T) => Record<string, unknown> \| undefined` | Devuelve lo que se haya pasado a la llamada `.meta({...})` de ese campo en el esquema, o `undefined` si nunca llamó a `.meta()`. |
| `validateArrayItem` | `(field: keyof T, value: unknown) => string[] \| null` | Valida un valor candidato contra el esquema de item de un campo array, de forma aislada — no corre los checks propios del array (`.min()`/`.max()`/`.arrayUnique()`). Lanza una excepción si `field` no es un campo `vv.array()`. |
| `validateArrayItemAsync` | `(field: keyof T, value: unknown) => Promise<string[] \| null>` | Contraparte async de `validateArrayItem`, para un esquema de item con reglas async. |
| `destroy` | `() => void` | Cancela todo el trabajo async/debounce pendiente y detiene la suscripción interna. Se llama automáticamente vía `onDestroy` cuando se invoca dentro del lifecycle de un componente; llamalo vos mismo si `createValiValid` se llamó fuera de uno (store a nivel de módulo, setup de tests). |

## `FormErrors<T>` / `FormWarnings<T>`

```ts
type FormErrors<T> = { [K in keyof T]?: string[] | null };
type FormWarnings<T> = { [K in keyof T]?: string[] };
```

Ver [warnings.md](../../guides/es/warnings.md) para la diferencia semántica entre ambas formas.

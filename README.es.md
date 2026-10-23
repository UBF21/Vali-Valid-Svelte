# vali-valid-svelte

Adaptador de Svelte para [vali-valid](https://www.npmjs.com/package/vali-valid) — un validador de
esquemas estilo Zod, sin dependencias de runtime. Dos puntos de entrada, un solo motor
compartido: `createValiValid` (stores de Svelte 4/5) y `useValiValid` (runas de Svelte 5).

[![npm](https://img.shields.io/npm/v/vali-valid-svelte)](https://www.npmjs.com/package/vali-valid-svelte)
[![license](https://img.shields.io/npm/l/vali-valid-svelte)](LICENSE)

[🇬🇧 English](./README.md) | 🇪🇸 Español

---

## Por qué este adaptador

Escribir validación de formularios a mano en Svelte implica armar `form`, `errors`, `isValid`,
`isValidating`, tracking de touched/dirty, checks async con debounce y lógica de submit-lock por
tu cuenta — cada vez, en cada formulario. `vali-valid-svelte` hace todo eso una sola vez, sobre un
esquema de [`vali-valid`](https://www.npmjs.com/package/vali-valid) en el que ya confiás:

- Definís la forma una sola vez con `vv.object({...})` — reglas sync y async, condicionales
  (`.when()`), warnings, esquemas de item de array, todo en el mismo esquema.
- Recibís un estado `form`/`errors`/`warnings`/`isValid` listo para bindear, reactivo en el sabor
  de Svelte que uses en tu proyecto.
- Validación async con debounce (por ejemplo, "¿este username ya existe?") con guard de staleness
  incorporado — una respuesta lenta para un valor viejo nunca pisa un resultado más nuevo.
- `ruleSets` para wizards de varios pasos, así un solo esquema cubre todos los pasos en vez de
  mantener varios.

---

## ¿Qué punto de entrada uso?

| Tu proyecto | Usá |
|---|---|
| Svelte 5, escribiendo archivos `.svelte`/`.svelte.ts` con runas (`$state`, `$derived`, `$effect`) | **`useValiValid`** — `import { useValiValid } from 'vali-valid-svelte/svelte5'` |
| Svelte 3, Svelte 4, o Svelte 5 en modo legacy/stores (sin runas) | **`createValiValid`** — `import { createValiValid } from 'vali-valid-svelte'` |

Ambos envuelven exactamente el mismo motor interno — mismas opciones, mismos nombres de método,
mismo comportamiento de validación. La única diferencia es cómo *leés* el estado de vuelta:

- `createValiValid` devuelve **stores de Svelte** — se leen con el prefijo `$` en los templates
  (`$form`, `$errors`) o con `get()` en el script.
- `useValiValid` devuelve **propiedades reactivas simples** respaldadas por runas — se leen
  directamente del objeto devuelto (`vvForm.form`, `vvForm.errors`), sin prefijo `$`, y nunca se
  desestructura (ver [stores-vs-runes.md](docs/guides/es/stores-vs-runes.md) para el por qué).

---

## Instalación

```bash
npm install vali-valid-svelte vali-valid
```

`vali-valid` es una **peer dependency** — instalala junto al adaptador. Versiones mínimas:
`vali-valid` ≥ 4.7.2, `svelte` ≥ 4.0.0 (`useValiValid` además requiere Svelte 5 con un bundler
compatible con runas — SvelteKit o Vite + `@sveltejs/vite-plugin-svelte`).

---

## Inicio rápido

El mismo formulario de login, con ambos puntos de entrada, para que el contraste quede claro.

### `createValiValid` (stores)

```svelte
<script>
  import { createValiValid } from 'vali-valid-svelte';
  import { vv } from 'vali-valid';

  const loginSchema = vv.object({
    email: vv.string().required().email(),
    password: vv.string().required().minLength(8),
  });

  const { form, errors, isValid, handleChange, handleSubmit } = createValiValid({
    schema: loginSchema,
    initial: { email: '', password: '' },
  });

  const onSubmit = handleSubmit((values) => console.log('Submit:', values));
</script>

<form on:submit|preventDefault={onSubmit}>
  <input placeholder="Email" value={$form.email}
    on:input={(e) => handleChange('email', e.target.value)} />
  {#each ($errors.email || []) as msg}<p>{msg}</p>{/each}

  <input type="password" placeholder="Password" value={$form.password}
    on:input={(e) => handleChange('password', e.target.value)} />
  {#each ($errors.password || []) as msg}<p>{msg}</p>{/each}

  <button type="submit" disabled={!$isValid}>Login</button>
</form>
```

### `useValiValid` (runas)

```svelte
<script>
  import { useValiValid } from 'vali-valid-svelte/svelte5';
  import { vv } from 'vali-valid';

  const loginSchema = vv.object({
    email: vv.string().required().email(),
    password: vv.string().required().minLength(8),
  });

  const vvForm = useValiValid({
    schema: loginSchema,
    initial: { email: '', password: '' },
  });

  const onSubmit = vvForm.handleSubmit((values) => console.log('Submit:', values));
</script>

<form onsubmit={(e) => { e.preventDefault(); onSubmit(); }}>
  <input placeholder="Email" value={vvForm.form.email}
    oninput={(e) => vvForm.handleChange('email', e.target.value)} />
  {#each (vvForm.errors.email || []) as msg}<p>{msg}</p>{/each}

  <input type="password" placeholder="Password" value={vvForm.form.password}
    oninput={(e) => vvForm.handleChange('password', e.target.value)} />
  {#each (vvForm.errors.password || []) as msg}<p>{msg}</p>{/each}

  <button type="submit" disabled={!vvForm.isValid}>Login</button>
</form>
```

Mismo `schema`, mismo `initial`, mismo objeto de opciones, mismos nombres de método — solo cambia
la lectura: prefijo `$` (store) vs. propiedad directa (runa).

---

## Features

### RuleSets — un solo esquema para un wizard de varios pasos

Etiquetá checks con un `ruleSet` y restringí cuáles corren con la opción `ruleSets`, en vez de
mantener un esquema separado por paso:

```ts
const schema = vv.object({
  email: vv.string().required().email().refine((v) => v.length > 0, 'Required', { ruleSet: 'step1' }),
  plan: vv.string().refine((v) => v.length > 0, 'Required', { ruleSet: 'step2' }),
});

const vvForm = useValiValid({ schema, initial: { email: '', plan: '' }, ruleSets: ['step1'] });
```

`ruleSets` se lee una sola vez, al construir — cambiar de paso implica crear una instancia nueva.
Walkthrough completo: [rulesets-wizards.md](docs/guides/es/rulesets-wizards.md).

### Warnings junto a los errors

Un `.refine()` etiquetado `{ severity: 'warning' }` nunca hace fallar la validación — aparece en
`warnings`, nunca en `errors`, y nunca pone `isValid` en `false`:

```ts
password: vv.string().required().minLength(8)
  .refine((v) => v.length >= 12, 'Consider a longer password', { severity: 'warning' })
```

```svelte
{#each ($warnings.password || []) as msg}<p style="color:orange">{msg}</p>{/each}
```

Detalle: [warnings.md](docs/guides/es/warnings.md).

### Validación async, de forma segura

`.refine(async (value) => ...)` corre checks del lado del servidor (disponibilidad de username,
etc.), con debounce vía `debounceMs` y protegido por un epoch interno para que una respuesta lenta
de un valor ya desactualizado nunca pise un resultado más nuevo. `isValidating` lo indica
automáticamente. Detalle: [async-validation.md](docs/guides/es/async-validation.md).

### Campos de array — validar un item antes de confirmarlo

`validateArrayItem()` (sync) / `validateArrayItemAsync()` (async) validan un valor candidato
contra el esquema de item de un campo array — útil para inputs de "agregar tag" — sin disparar los
checks propios del array (`.min()`/`.max()`):

```ts
let tagInput = '';
$: tagError = validateArrayItem('tags', tagInput);
```

Detalle: [array-fields.md](docs/guides/es/array-fields.md).

---

## Documentación

- **Guías** (conceptos, walkthroughs): [`docs/guides/en/`](docs/guides/en/) · [`docs/guides/es/`](docs/guides/es/)
- **Referencia de API** (cada opción, cada propiedad/método devuelto): [`docs/api/en/`](docs/api/en/) · [`docs/api/es/`](docs/api/es/)

| Guía | |
|---|---|
| [Inicio rápido](docs/guides/es/quickstart.md) | Instalación + primer formulario, ambos puntos de entrada |
| [Stores vs. runas](docs/guides/es/stores-vs-runes.md) | Cuándo usar cada uno y cómo difiere la lectura/escritura de estado |
| [Validación async](docs/guides/es/async-validation.md) | Debounce + guard de staleness |
| [RuleSets para wizards](docs/guides/es/rulesets-wizards.md) | Ejemplo completo de wizard multi-paso |
| [Warnings](docs/guides/es/warnings.md) | Severidad no bloqueante junto a los errores |
| [Campos de array](docs/guides/es/array-fields.md) | Validación en vivo de items de array |

| Referencia de API | |
|---|---|
| [createValiValid](docs/api/es/create-vali-valid.md) | API completa basada en stores |
| [useValiValid](docs/api/es/use-vali-valid-svelte.md) | API completa basada en runas |

---

## Contribuir

Issues y pull requests son bienvenidos en
[GitHub](https://github.com/UBF21/Vali-Valid-Svelte). Corré `npm test` antes de abrir un PR.

## Licencia

MIT

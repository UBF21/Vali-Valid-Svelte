# vali-valid-svelte — rewrite para vali-valid v4 (diseño)

**Fecha:** 2026-10-21
**Estado:** Aprobado por el usuario, listo para `writing-plans`.

## Contexto y objetivo

`vali-valid-svelte` expone dos adaptadores separados, ambos construidos hoy sobre el motor v3
de `vali-valid` (`new ValiValid(configs)`, removido del entry principal en v4):

- `createValiValid` (Svelte 4 stores) — `src/createValiValid.ts`, 421 líneas.
- `useValiValid` (Svelte 5 runes) — `src/useValiValid.svelte.ts`, 435 líneas, `@ts-nocheck` porque
  `tsc` plano no entiende sintaxis de runes; `tsconfig.json` **excluye este archivo del
  typecheck por completo** — gap de type-safety real, independiente del gap v3→v4, que se cierra
  como parte de este trabajo.

Ambos quedan rotos contra `vali-valid` v4 — mismo gap puramente de API mayor que ya se resolvió
en `vali-valid-react` (ahora `release/2.0.0` de ese repo, local). No hay bugs que arreglar, es un
rewrite de superficie pública.

Baseline: `node_modules` no instalado, 213 tests existentes (171 en `createValiValid.test.ts` +
42 en `useValiValid.svelte.test.ts`) contra la API v3 — a reescribir. Última versión publicada
real: `1.0.2`. Sin ramas `release/*` todavía.

## Decisiones cerradas

### 1. Arquitectura — núcleo compartido vía contrato de store

Un módulo interno agnóstico de reactividad, `src/internal/core.ts`, hace todo el trabajo real:
envuelve una instancia de `FormController` (de `vali-valid/form`), maneja debounce + staleness
por epoch (global y por campo — mismo diseño que `useValidationOrchestrator`/
`useAsyncFieldValidation` de `vali-valid-react`), submission lifecycle, y touched/dirty tracking.

El núcleo expone el **contrato de store nativo de Svelte** — `subscribe(run: (snapshot) => void):
Unsubscriber` sobre un único snapshot combinado (`{ form, errors, isValid, isValidating,
isSubmitted, isSubmitting, submitCount, touchedFields, dirtyFields }`), más los métodos de acción
(`handleChange`, `handleBlur`, `validate`, `reset`, `handleSubmit`, `setServerErrors`,
`setValues`, `trigger`, `clearErrors`, `getValues`, `destroy`).

Se prefirió sobre N callbacks separados (`onFormChange`/`onErrorsChange`/...) porque:
- Un solo canal de notificación — nada que olvidar cablear.
- Es el primitivo universal del ecosistema Svelte — a diferencia de React (sin un concepto nativo
  de "store"), Svelte sí lo tiene, y es la abstracción correcta para desacoplar el núcleo de la
  capa reactiva de cada adaptador.
- `createValiValid` casi no necesita capa propia — el núcleo ya habla el idioma nativo de Svelte;
  sus stores públicos se derivan directamente de `core.subscribe()`.
- `useValiValid` solo necesita un `$effect` que se suscribe una vez (`$effect(() => core.subscribe(snapshot => state = snapshot))`,
  retornando la función de unsubscribe como cleanup del efecto).

Evita duplicar la lógica de staleness/epoch dos veces — el punto donde más bugs reales aparecieron
durante el rewrite de React.

### 2. Archivos

- `src/internal/core.ts` — `createFormCore<S extends Shape>(options): FormCore<T>`. No importa
  nada de Svelte (sin stores, sin runes) — testeable de forma aislada sin montar ningún
  componente.
- `src/internal/types.ts` — `Shape`, `FormErrors<T>`, opciones/retorno compartidos entre ambos
  adaptadores públicos (sin duplicar definiciones entre `createValiValid.ts` y
  `useValiValid.svelte.ts`).
- `src/createValiValid.ts` (reescrito, mucho más corto) — crea el core, deriva `Writable`/
  `Readable` de Svelte 4 desde `core.subscribe()`, registra `onDestroy(core.destroy)` (mismo
  try/catch de "falla silenciosamente fuera de un componente" que ya existe hoy, para no romper
  tests/SSR/module-level).
- `src/useValiValid.svelte.ts` (reescrito) — crea el core, un `$state` interno sincronizado vía
  `$effect`, limpieza en el cleanup del efecto.
- `src/__tests__/internal/core.test.ts` (nuevo) — tests directos del núcleo, sin Svelte.
- `src/__tests__/createValiValid.test.ts` (reescrito) — mismo estilo que hoy (llamadas directas +
  `get(store)`), contra la API v4.
- `src/__tests__/TestForm.svelte` + `useValiValid.svelte.test.ts` (reescritos) — mismo mecanismo
  de montaje vía `@testing-library/svelte`, componente de prueba actualizado a la API v4.
- `src/__tests__/ghost-project/` (nuevo) — schema de estrés de 13 campos análogo al de
  `vali-valid-react` (reutilizado conceptualmente, no copiado 1:1 — adaptado a cómo se monta cada
  adaptador), ejercitado una vez contra `createValiValid` y una vez contra `useValiValid` vía
  `TestForm.svelte`.

### 3. API pública — breaking changes (mismo patrón que `vali-valid-react`)

- `initial` + `validations: FieldValidationConfig<T>[]` → `schema: ObjectSchema<S>` (`vv.object({...})`)
  + `initial`.
- Sin sanitización automática — `form`/`$state` guardan el valor raw tal cual se pasa a
  `handleChange`/`setValues`.
- `addFieldValidation`/`removeFieldValidation`/`setFieldValidations`/`clearFieldValidations` se
  **eliminan** de ambos adaptadores — usar `.when()` en el schema para campos condicionales
  (`ObjectSchema`'s shape es inmutable por instancia en v4).
- Se agregan `criteriaMode`/`locale` como opciones nuevas, forwardeadas a `FormController` (soporte
  ya existente desde v4.3.0 del core — sin cambios nuevos ahí).
- Resto de la superficie sin cambios de nombre/comportamiento: `handleChange`, `handleBlur`,
  `validate`, `reset`, `handleSubmit`, `setServerErrors`, `setValues`, `trigger`, `clearErrors`,
  `getValues`, `destroy`.

### 4. Testing y type-safety

- `svelte-check` se agrega como devDependency y se corre en el gate de typecheck — cierra el gap
  de que `useValiValid.svelte.ts` hoy no tiene chequeo de tipos real (`tsconfig.json` lo excluye,
  el archivo usa `@ts-nocheck`). El `tsconfig.json` deja de excluirlo.
- `createValiValid`: mismo estilo de test que ya existe (llamadas directas a las funciones
  devueltas + `get(store)` para leer stores).
- `useValiValid`: mismo mecanismo que ya existe — montar `TestForm.svelte` vía
  `@testing-library/svelte`, interactuar por `data-testid` (click/input), leer el DOM resultante.
- Suite de estrés "ghost project" nueva, análoga a la de `vali-valid-react` (13 campos tipo
  "Employee Onboarding", `.when()`, refine async, mass interactions) — una sola definición de
  schema reutilizada contra ambos adaptadores.
- Gate de cobertura: mismo que React — ≥95% líneas/funciones/statements, ≥90% branches.
- Revisión final con `typescript-reviewer` + `silent-failure-hunter` antes de mergear, mismo
  criterio que se aplicó en `vali-valid-react`.

### 5. Versionado y branching

- `1.0.2` → `2.0.0` (major bump real — breaking change de superficie pública, no sigue la línea
  de versión del core).
- Rama `release/2.0.0`, creada desde `main`. Todo el trabajo ahí.
- Merge local (`--ff-only`) a `main` al terminar. **Nada se pushea a `origin`.**
- `release/2.0.0` se conserva (no se borra) — reservada para el futuro PR de publicación, mismo
  criterio que `vali-valid-react`.
- `CHANGELOG.md` nuevo (no existe hoy), misma estructura Keep-a-Changelog que el de
  `vali-valid-react`.
- `peerDependencies.vali-valid`: `>=4.3.0` (era `>=3.1.0`).
- `devDependencies.vali-valid`: `file:../Vali-Valid` durante desarrollo local (swap a semver real
  antes de publicar — mismo checklist que `vali-valid-react`, se crea un `docs/RELEASE_CHECKLIST.md`
  análogo en este repo).

## Reglas de incorporación

- El núcleo (`internal/core.ts`) no importa nada de Svelte — debe ser testeable sin montar ningún
  componente.
- Ningún adaptador público reimplementa su propia lógica de debounce/epoch — todo vive una sola
  vez en el núcleo.
- Nada de esto requiere cambios en `vali-valid` (core) — `FormController` ya expone todo lo
  necesario desde v4.3.0.

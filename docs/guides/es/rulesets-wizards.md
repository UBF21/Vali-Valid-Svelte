# RuleSets para wizards multi-paso

Un formulario multi-paso normalmente necesita validar solo los campos del paso *actual*, dejando
en paz los requisitos de los pasos posteriores hasta que el usuario realmente llegue ahí.
`ruleSets` permite que un solo esquema cubra todos los pasos en vez de malabarear una instancia
de esquema distinta por paso.

## Etiquetar checks

Etiquetá cualquier llamada `.refine()`/`.superRefine()`/`.check()` con `{ ruleSet: '<nombre>' }`.
Los checks sin etiqueta (incluyendo built-ins como `.required()`, `.email()`, `.minLength()`)
siempre corren, sin importar `ruleSets` — solo los checks etiquetados se restringen.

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

## Ejemplo completo de wizard (`useValiValid`)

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

  // ruleSets solo se lee al construir — un paso nuevo significa una instancia nueva.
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

El mismo patrón funciona con `createValiValid` — reconstruí la instancia del store (por ejemplo
dentro de un bloque reactivo `$:` indexado por el paso, o una pequeña función wrapper) cada vez
que cambia el paso.

## La advertencia de construction-time-only

`ruleSets` se lee **una sola vez**, cuando se llama a `createValiValid()`/`useValiValid()` — no
es una opción reactiva que puedas mutar sobre una instancia existente después del hecho. Cambiar
qué rule set está activo para un paso posterior implica construir una instancia **nueva** con el
array `ruleSets` nuevo (como en el ejemplo con `$derived` de arriba), no llamar a algún método
`setRuleSets()` — no existe.

Si tu wizard necesita preservar los valores ya ingresados a través de esa reconstrucción,
pasalos de vuelta vía `initial` (o llamá a `setValues()` en la instancia nueva justo después de
construirla) — una instancia nueva arranca desde lo que sea que le pases en `initial`, no hereda
automáticamente el estado `form` de la instancia anterior.

## Leer la validez del paso actual

`isValid` refleja solo los checks que están actualmente permitidos (checks sin etiqueta + los
`ruleSets` activos) — un campo cuya única regla de validación pertenece al rule set de un paso
*posterior* se trata como válido hasta que ese rule set se incluya.

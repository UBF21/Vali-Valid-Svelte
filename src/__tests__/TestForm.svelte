<script lang="ts">
    import { useValiValid } from '../useValiValid.svelte.ts';
    import type { UseValiValidOptions } from '../useValiValid.svelte.ts';

    let { options, onSubmit = () => {} }: { options: UseValiValidOptions<any>, onSubmit?: (v: any) => void } = $props();

    const form = useValiValid(options);

    let nameInput: string = $state('');
    let emailInput: string = $state('');
    let triggerResult: any = $state(undefined);
    let arrayItemResult: any = $state(undefined);
    let arrayItemAsyncResult: any = $state(undefined);
</script>

<div>
    <span data-testid="isValid">{form.isValid}</span>
    <span data-testid="errors">{JSON.stringify(form.errors)}</span>
    <span data-testid="warnings">{JSON.stringify(form.warnings)}</span>
    <span data-testid="submitCount">{form.submitCount}</span>
    <span data-testid="isValidating">{form.isValidating}</span>
    <span data-testid="isSubmitted">{form.isSubmitted}</span>
    <span data-testid="isSubmitting">{form.isSubmitting}</span>
    <span data-testid="touchedFields">{JSON.stringify(Array.from(form.touchedFields))}</span>
    <span data-testid="dirtyFields">{JSON.stringify(Array.from(form.dirtyFields))}</span>
    <span data-testid="getValues">{JSON.stringify(form.getValues())}</span>
    <span data-testid="triggerResult">{JSON.stringify(triggerResult)}</span>
    <span data-testid="fieldMeta-email">{JSON.stringify(form.fieldMeta('email'))}</span>
    <span data-testid="arrayItemResult">{JSON.stringify(arrayItemResult)}</span>
    <span data-testid="arrayItemAsyncResult">{JSON.stringify(arrayItemAsyncResult)}</span>

    <button data-testid="validate" onclick={() => form.validate()}>validate</button>
    <button data-testid="reset" onclick={() => form.reset()}>reset</button>
    <button data-testid="submit" onclick={() => form.handleSubmit(onSubmit)()}>submit</button>

    <input data-testid="name-input" bind:value={nameInput} />
    <button data-testid="handleChange-name" onclick={() => form.handleChange('name', nameInput)}>handleChange name</button>

    <input data-testid="email-input" bind:value={emailInput} />
    <button data-testid="handleChange-email" onclick={() => form.handleChange('email', emailInput)}>handleChange email</button>

    <button data-testid="trigger-name" onclick={async () => { triggerResult = await form.trigger('name'); }}>trigger name</button>

    <button data-testid="clearErrors-all" onclick={() => form.clearErrors()}>clearErrors all</button>

    <button data-testid="blur-email" onclick={() => form.handleBlur('email')}>blur email</button>
    <button data-testid="setServerErrors" onclick={() => form.setServerErrors({ email: ['server error'] })}>setServerErrors</button>
    <button data-testid="setValues" onclick={() => form.setValues({ name: 'serverName' })}>setValues</button>
    <button data-testid="validateArrayItem-valid" onclick={() => { arrayItemResult = form.validateArrayItem('tags', 'ok'); }}>validateArrayItem valid</button>
    <button data-testid="validateArrayItem-invalid" onclick={() => { arrayItemResult = form.validateArrayItem('tags', 'x'); }}>validateArrayItem invalid</button>
    <button data-testid="validateArrayItem-nonArray" onclick={() => { try { form.validateArrayItem('name', 'x'); } catch (e) { arrayItemResult = (e as Error).message; } }}>validateArrayItem non-array</button>
    <button data-testid="validateArrayItemAsync" onclick={async () => { arrayItemAsyncResult = await form.validateArrayItemAsync('tags', 'banned'); }}>validateArrayItemAsync</button>
</div>

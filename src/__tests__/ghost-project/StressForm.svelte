<script lang="ts">
    import { useValiValid } from '../../useValiValid.svelte.ts';

    let { options, onSubmit = () => {} }: { options: any, onSubmit?: (v: any) => void } = $props();
    const form = useValiValid(options);
</script>

<div>
    <span data-testid="isValid">{form.isValid}</span>
    <button data-testid="submit" onclick={() => form.handleSubmit(onSubmit)()}>submit</button>
</div>

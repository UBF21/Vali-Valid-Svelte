import { describe, it, expect, vi } from 'vitest';
import { get } from 'svelte/store';
import { render, fireEvent } from '@testing-library/svelte';
import { createValiValid } from '../../createValiValid';
import { makeGhostSchema, makeGhostInitial } from './schema.ghost';
import StressForm from './StressForm.svelte';

describe('ghost project — createValiValid (stores)', () => {
    it('mass sequential field changes leave the right fields valid/invalid', async () => {
        const f = createValiValid({ schema: makeGhostSchema(), initial: makeGhostInitial() });
        f.handleChange('fullName', 'Jane Doe');
        f.handleChange('age', 17);
        f.handleChange('country', 'US');
        // Schema is async-tainted (email.refine is async), so EVERY field's validation —
        // including these three sync-only fields — routes through a setTimeout(0) scheduler
        // (see core-async.ts scheduleAsyncField/revalidateWatchers). Must yield a tick first.
        await new Promise((r) => setTimeout(r, 30));
        expect(get(f.errors).fullName).toBeNull();
        expect(get(f.errors).age).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(get(f.errors).state).toEqual(expect.arrayContaining([expect.any(String)]));
        f.destroy();
    });

    it('20 rapid same-field changes settle on the last value with no stale overwrite', async () => {
        const f = createValiValid({ schema: makeGhostSchema(['taken@test.com'], 5), initial: makeGhostInitial(), debounceMs: 10 });
        for (let i = 0; i < 20; i++) f.handleChange('email', `user${i}@test.com`);
        f.handleChange('email', 'final@test.com');
        await new Promise((r) => setTimeout(r, 150));
        expect(get(f.form).email).toBe('final@test.com');
        expect(get(f.errors).email).toBeNull();
        f.destroy();
    });

    it('reset during an in-flight async validation leaves no stale write after reset', async () => {
        const f = createValiValid({ schema: makeGhostSchema(['taken@test.com'], 30), initial: makeGhostInitial(), debounceMs: 0 });
        f.handleChange('email', 'taken@test.com');
        f.reset();
        await new Promise((r) => setTimeout(r, 150));
        expect(get(f.errors).email).toBeUndefined();
        f.destroy();
    });

    it('100 concurrent instances validate independently with no shared state leakage', async () => {
        const instances = Array.from({ length: 100 }, () =>
            createValiValid({ schema: makeGhostSchema(), initial: makeGhostInitial({ fullName: 'ok', age: 25, country: 'PE', department: 'sales', skills: ['a'] }) })
        );
        const results = await Promise.all(instances.map((f) => f.validate()));
        results.forEach((errors) => expect(errors.fullName).toBeNull());
        instances.forEach((f) => f.destroy());
    });
});

describe('ghost project — useValiValid (runes)', () => {
    it('happy-path signup: valid data submits successfully', async () => {
        const onSubmit = vi.fn();
        const { getByTestId } = render(StressForm, {
            options: {
                schema: makeGhostSchema(), initial: makeGhostInitial({
                    fullName: 'Jane Doe', age: 25, country: 'PE', department: 'sales', skills: ['a'],
                    emergencyContacts: { mom: '555-1234' }, email: 'jane@test.com',
                }),
            },
            onSubmit,
        });
        await fireEvent.click(getByTestId('submit'));
        await new Promise((r) => setTimeout(r, 50));
        expect(onSubmit).toHaveBeenCalled();
    });
});

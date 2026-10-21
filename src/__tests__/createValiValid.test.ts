import { describe, it, expect, vi } from 'vitest';
import { get } from 'svelte/store';
import { createValiValid } from '../createValiValid';
import { vv } from 'vali-valid';

const loginSchema = vv.object({
    email: vv.string().required().email(),
    name: vv.string().required().minLength(3),
});

describe('createValiValid', () => {
    it('initializes stores with the initial values and no errors', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        expect(get(f.form)).toEqual({ email: '', name: '' });
        expect(get(f.errors)).toEqual({});
        expect(get(f.isValid)).toBe(true);
        f.destroy();
    });

    it('handleChange updates the form store and validates', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        f.handleChange('email', 'bad');
        expect(get(f.form).email).toBe('bad');
        expect(get(f.errors).email).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(get(f.isValid)).toBe(false);
        f.destroy();
    });

    it('handleBlur marks a field touched', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        f.handleBlur('email');
        expect(get(f.touchedFields).has('email')).toBe(true);
        f.destroy();
    });

    it('validate() resolves full per-field errors and updates the errors store', async () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        const errors = await f.validate();
        expect(errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(get(f.errors).email).toEqual(expect.arrayContaining([expect.any(String)]));
        f.destroy();
    });

    it('reset() restores initial values and clears stores', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        f.handleChange('email', 'x@x.com');
        f.reset();
        expect(get(f.form)).toEqual({ email: '', name: '' });
        expect(get(f.errors)).toEqual({});
        f.destroy();
    });

    it('handleSubmit calls onSubmit only when the form is valid', async () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        const onSubmit = vi.fn();
        await f.handleSubmit(onSubmit)();
        expect(onSubmit).toHaveBeenCalledWith({ email: 'a@a.com', name: 'abc' });
        expect(get(f.isSubmitted)).toBe(true);
        expect(get(f.submitCount)).toBe(1);
        f.destroy();
    });

    it('setServerErrors merges into the errors store', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        f.setServerErrors({ email: ['taken'] });
        expect(get(f.errors).email).toEqual(['taken']);
        f.destroy();
    });

    it('setValues patches multiple fields and validates them', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        f.setValues({ email: 'x@x.com', name: 'abc' });
        expect(get(f.form)).toEqual({ email: 'x@x.com', name: 'abc' });
        expect(get(f.isValid)).toBe(true);
        f.destroy();
    });

    it('trigger(field) validates one field and returns the updated errors', async () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'bad', name: 'abc' } });
        const errors = await f.trigger('email');
        expect(errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        f.destroy();
    });

    it('clearErrors() clears the errors store', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'bad', name: 'abc' } });
        f.handleChange('email', 'bad');
        f.clearErrors();
        expect(get(f.errors)).toEqual({});
        f.destroy();
    });

    it('getValues() returns a deep clone of the current form', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        const values = f.getValues();
        values.email = 'mutated';
        expect(get(f.form).email).toBe('a@a.com');
        f.destroy();
    });

    it('destroy() can be called manually outside a component lifecycle without throwing', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        expect(() => f.destroy()).not.toThrow();
    });
});

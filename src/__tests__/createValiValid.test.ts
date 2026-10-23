import { describe, it, expect, vi } from 'vitest';
import { get } from 'svelte/store';
import { createValiValid } from '../createValiValid';
import { vv } from 'vali-valid';

const loginSchema = vv.object({
    email: vv.string().required().email(),
    name: vv.string().required().minLength(3),
});

const metaArraySchema = vv.object({
    email: vv.string().meta({ label: 'Email', widget: 'email' }),
    name: vv.string(),
    tags: vv.array(vv.string().minLength(2)).min(3, 'Need at least 3 tags'),
});

const asyncTagsSchema = vv.object({
    email: vv.string(),
    name: vv.string(),
    tags: vv.array(vv.string().refine(async (v: string) => v !== 'banned', 'Tag is banned')),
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

    it('fieldMeta() returns the data passed to .meta() on that field, undefined without it', () => {
        const f = createValiValid({ schema: metaArraySchema, initial: { email: '', name: '', tags: [] } });
        expect(f.fieldMeta('email')).toEqual({ label: 'Email', widget: 'email' });
        expect(f.fieldMeta('name')).toBeUndefined();
        f.destroy();
    });

    it('validateArrayItem() validates one item without triggering the array\'s own min()', () => {
        const f = createValiValid({ schema: metaArraySchema, initial: { email: '', name: '', tags: [] } });
        expect(f.validateArrayItem('tags', 'x')).toEqual(['The field must have at least 2 characters.']);
        expect(f.validateArrayItem('tags', 'ok')).toBeNull(); // valid item even though tags has 0 < 3 overall
        f.destroy();
    });

    it('validateArrayItem() throws for a field that is not a vv.array()', () => {
        const f = createValiValid({ schema: metaArraySchema, initial: { email: '', name: '', tags: [] } });
        expect(() => f.validateArrayItem('name', 'x')).toThrow(/not a vv.array\(\) field/);
        f.destroy();
    });

    it('validateArrayItemAsync() validates one item against an async item schema', async () => {
        const f = createValiValid({ schema: asyncTagsSchema, initial: { email: '', name: '', tags: [] } });
        expect(await f.validateArrayItemAsync('tags', 'banned')).toEqual(['Tag is banned']);
        expect(await f.validateArrayItemAsync('tags', 'ok')).toBeNull();
        f.destroy();
    });

    it('ruleSets restricts validation to only the tagged subset', async () => {
        const stepSchema = vv.object({
            email: vv.string().refine((v: string) => v.length > 0, 'Email required', { ruleSet: 'step1' }),
            name: vv.string().refine((v: string) => v.length > 0, 'Name required', { ruleSet: 'step2' }),
        });
        const f = createValiValid({ schema: stepSchema, initial: { email: '', name: '' }, ruleSets: ['step1'] });
        const errors = await f.validate();
        expect(errors.email).toEqual(['Email required']);
        expect(errors.name).toBeNull(); // untagged-for-step1 check skipped, not run
        f.destroy();
    });

    it('a warning-only issue shows up in warnings but not in errors', () => {
        const warnSchema = vv.object({
            password: vv.string().refine((v: string) => v.length >= 12, 'Password is weak', { severity: 'warning' }),
        });
        const f = createValiValid({ schema: warnSchema, initial: { password: 'short' } });
        f.handleChange('password', 'short');
        expect(get(f.errors).password).toBeNull();
        expect(get(f.warnings).password).toEqual(['Password is weak']);
        expect(get(f.isValid)).toBe(true);
        f.destroy();
    });

    it('a field with both an error and a warning splits them correctly', () => {
        const mixedSchema = vv.object({
            password: vv.string()
                .refine((v: string) => v.length >= 4, 'Password too short')
                .refine((v: string) => v.length >= 12, 'Password is weak', { severity: 'warning' }),
        });
        const f = createValiValid({ schema: mixedSchema, initial: { password: '' } });
        f.handleChange('password', 'ab');
        expect(get(f.errors).password).toEqual(['Password too short']);
        expect(get(f.warnings).password).toEqual(['Password is weak']);
        f.destroy();
    });
});

import { describe, it, expect, vi } from 'vitest';
import { vv } from 'vali-valid';
import { createFormCore } from '../../internal/core';

const loginSchema = vv.object({
    email: vv.string().required().email(),
    name: vv.string().required().minLength(3),
});

const crossFieldSchema = vv.object({
    country: vv.string().required(),
    state: vv.string().when('country', { is: 'US', then: vv.string().required() }),
});

function asyncEmailSchema(takenEmails: string[], delayMs = 5) {
    return vv.object({
        email: vv.string().required().email().refine(async (v) => {
            await new Promise((r) => setTimeout(r, delayMs));
            return !takenEmails.includes(v);
        }, 'Email already taken'),
    });
}

describe('createFormCore', () => {
    it('subscribe() calls run immediately with the current snapshot', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' } });
        const run = vi.fn();
        core.subscribe(run);
        expect(run).toHaveBeenCalledTimes(1);
        expect(run.mock.calls[0][0].form).toEqual({ email: '', name: '' });
        core.destroy();
    });

    it('handleChange updates the form and does not sanitize the raw value', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' } });
        core.handleChange('email', '  spaced@test.com  ');
        expect(core.getSnapshot().form.email).toBe('  spaced@test.com  ');
        core.destroy();
    });

    it('handleChange runs sync validation and updates isValid/errors', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' } });
        core.handleChange('email', 'not-an-email');
        expect(core.getSnapshot().errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(core.getSnapshot().isValid).toBe(false);
        core.handleChange('email', 'ok@test.com');
        expect(core.getSnapshot().errors.email).toBeNull();
        core.destroy();
    });

    it('isValid stays in sync automatically after any patch, not just validate()', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: 'abc' } });
        expect(core.getSnapshot().isValid).toBe(true); // untouched fields read as null, not failing
        core.handleChange('name', 'x'); // too short — minLength(3)
        expect(core.getSnapshot().isValid).toBe(false);
        core.destroy();
    });

    it('.when()-dependent watcher fields re-validate when the watched field changes', () => {
        const core = createFormCore({ schema: crossFieldSchema, initial: { country: '', state: '' } });
        core.handleChange('state', ''); // touch state while country is '' — not required yet
        expect(core.getSnapshot().errors.state).toBeNull();
        core.handleChange('country', 'US');
        expect(core.getSnapshot().errors.state).toEqual(expect.arrayContaining([expect.any(String)]));
        core.destroy();
    });

    it('debounced async validation sets isValidating and resolves to the async error', async () => {
        const core = createFormCore({
            schema: asyncEmailSchema(['taken@test.com'], 10), initial: { email: '' }, debounceMs: 5,
        });
        core.handleChange('email', 'taken@test.com');
        expect(core.getSnapshot().isValidating).toBe(true);
        await new Promise((r) => setTimeout(r, 40));
        expect(core.getSnapshot().errors.email).toEqual(['Email already taken']);
        expect(core.getSnapshot().isValidating).toBe(false);
        core.destroy();
    });

    it('editing field A does not invalidate field B\'s own in-flight async validation', async () => {
        // Widened margins (30ms/60ms vs. the brief's 20ms/40ms): each field's validateFieldAsync
        // call re-parses the WHOLE object schema (both `a` and `b`), so the two fields' 20ms
        // refines don't run fully in parallel — confirmed by instrumentation that both settle
        // correctly, just later than the brief's original margins allowed. Known timing-
        // sensitivity per the brief's own note, not a correctness bug.
        const schema = vv.object({
            a: vv.string().refine(async (v) => { await new Promise((r) => setTimeout(r, 30)); return v !== 'bad'; }, 'bad a'),
            b: vv.string().refine(async (v) => { await new Promise((r) => setTimeout(r, 30)); return v !== 'bad'; }, 'bad b'),
        });
        const core = createFormCore({ schema, initial: { a: '', b: '' }, debounceMs: 0 });
        core.handleChange('a', 'bad');
        await new Promise((r) => setTimeout(r, 5));
        core.handleChange('b', 'bad'); // must NOT cancel field a's in-flight work
        await new Promise((r) => setTimeout(r, 120));
        expect(core.getSnapshot().errors.a).toEqual(['bad a']);
        expect(core.getSnapshot().errors.b).toEqual(['bad b']);
        core.destroy();
    });

    it('validate() rejects on an invalid form and resolves to full per-field errors', async () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' } });
        const errors = await core.validate();
        expect(errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(errors.name).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(core.getSnapshot().isValid).toBe(false);
        core.destroy();
    });

    it('reset() restores initial values, clears errors, and invalidates in-flight async work', async () => {
        const core = createFormCore({
            schema: asyncEmailSchema(['taken@test.com'], 30), initial: { email: '' }, debounceMs: 0,
        });
        core.handleChange('email', 'taken@test.com');
        core.reset();
        await new Promise((r) => setTimeout(r, 50));
        expect(core.getSnapshot().form.email).toBe('');
        expect(core.getSnapshot().errors.email).toBeUndefined();
        expect(core.getSnapshot().isValidating).toBe(false);
        core.destroy();
    });

    it('reset(newInitial) merges over the original initial, not a previously mutated snapshot', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        core.handleChange('email', 'mutated@test.com');
        core.reset({ name: 'xyz' });
        expect(core.getSnapshot().form).toEqual({ email: 'a@a.com', name: 'xyz' });
        core.destroy();
    });

    it('handleSubmit validates first and only calls onSubmit when valid, with the pre-validate snapshot', async () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        const onSubmit = vi.fn();
        const submitHandler = core.handleSubmit(onSubmit);
        await submitHandler();
        expect(onSubmit).toHaveBeenCalledWith({ email: 'a@a.com', name: 'abc' });
        expect(core.getSnapshot().isSubmitted).toBe(true);
        expect(core.getSnapshot().submitCount).toBe(1);
        core.destroy();
    });

    it('handleSubmit does not call onSubmit for an invalid form', async () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' } });
        const onSubmit = vi.fn();
        await core.handleSubmit(onSubmit)();
        expect(onSubmit).not.toHaveBeenCalled();
        core.destroy();
    });

    it('trigger(field) leaves the existing error untouched when the async validator rejects', async () => {
        const schema = vv.object({
            email: vv.string().refine(async () => { throw new Error('db down'); }, 'unreachable'),
        });
        const core = createFormCore({ schema, initial: { email: 'x' } });
        core.getSnapshot().errors.email; // no prior error
        const result = await core.trigger('email');
        expect(result.email).toBeUndefined(); // unchanged, not set to a new error
        core.destroy();
    });

    it('clearErrors(field) nulls one field; clearErrors() clears all', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' } });
        core.handleChange('email', 'bad');
        core.handleChange('name', '');
        core.clearErrors('email');
        expect(core.getSnapshot().errors.email).toBeNull();
        expect(core.getSnapshot().errors.name).not.toBeNull();
        core.clearErrors();
        expect(core.getSnapshot().errors).toEqual({});
        core.destroy();
    });

    it('getValues() returns a deep clone, not a live reference', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        const values = core.getValues();
        values.email = 'mutated';
        expect(core.getSnapshot().form.email).toBe('a@a.com');
        core.destroy();
    });

    it('destroy() stops notifying subscribers', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' } });
        const run = vi.fn();
        core.subscribe(run);
        run.mockClear();
        core.destroy();
        core.handleChange('email', 'x@x.com');
        expect(run).not.toHaveBeenCalled();
    });

    it('validateOnMount runs validate() once, asynchronously', async () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' }, validateOnMount: true });
        expect(core.getSnapshot().errors).toEqual({}); // not yet — deferred to a microtask
        // Widened from the brief's 2 ticks: vali-valid's safeParseAsync() resolves over several
        // internal microtask hops even for a fully-sync schema (confirmed by instrumentation:
        // 4 ticks observed), not 1 — known timing-sensitivity, not a correctness bug.
        for (let i = 0; i < 8; i++) await Promise.resolve();
        expect(core.getSnapshot().errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        core.destroy();
    });
});

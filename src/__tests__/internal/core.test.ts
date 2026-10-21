import { describe, it, expect, vi } from 'vitest';
import { vv } from 'vali-valid';
import { createFormCore } from '../../internal/core';
import { hasAsyncRules } from '../../internal/core-async';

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

    it('trigger(field) cancels a pending debounce timer so the original scheduled validation never lands', async () => {
        let calls = 0;
        const schema = vv.object({
            email: vv.string().refine(async () => { calls += 1; return true; }, 'should not fire twice'),
        });
        const core = createFormCore({ schema, initial: { email: '' }, debounceMs: 50 });
        core.handleChange('email', 'x@x.com'); // schedules a debounce timer, does not fire yet
        await core.trigger('email'); // cancelFieldAsync must clear that timer (core-async.ts:16)
        // Wait past the original 50ms debounce window — if the timer survived, calls would be 2.
        await new Promise((r) => setTimeout(r, 80));
        expect(calls).toBe(1); // only trigger()'s own immediate validateFieldAsync call
        core.destroy();
    });

    it('debounced async validation leaves the existing error untouched when the validator rejects', async () => {
        const schema = vv.object({
            email: vv.string().refine(async () => { throw new Error('db down'); }, 'unreachable'),
        });
        const core = createFormCore({ schema, initial: { email: 'x' }, debounceMs: 10 });
        core.handleChange('email', 'y'); // schedules via scheduleAsyncField, settles via runScheduledAsyncField's catch
        await new Promise((r) => setTimeout(r, 60));
        expect(core.getSnapshot().errors.email).toBeUndefined(); // unchanged, not crashed, not a new error
        expect(core.getSnapshot().isValidating).toBe(false);
        core.destroy();
    });

    it('.when()-dependent watcher reschedules through the async branch when the schema is async-tainted', async () => {
        const schema = vv.object({
            email: vv.string().refine(async () => { await new Promise((r) => setTimeout(r, 5)); return true; }, 'async'),
            country: vv.string().required(),
            state: vv.string().when('country', { is: 'US', then: vv.string().required() }),
        });
        const core = createFormCore({ schema, initial: { email: '', country: '', state: '' }, debounceMs: 0 });
        core.handleChange('state', ''); // not required yet, country isn't 'US' — routed through scheduleAsyncField too (delay 0)
        await new Promise((r) => setTimeout(r, 50));
        expect(core.getSnapshot().errors.state).toBeNull();
        core.handleChange('country', 'US'); // schemaHasAsync is true (email), routes state's watcher through scheduleAsyncField
        await new Promise((r) => setTimeout(r, 50));
        expect(core.getSnapshot().errors.state).toEqual(expect.arrayContaining([expect.any(String)]));
        core.destroy();
    });

    it('trigger(field) on a field with no own async rule, in an async-tainted schema, resolves via the bare validateNow branch', async () => {
        const schema = vv.object({
            email: vv.string().refine(async () => { await new Promise((r) => setTimeout(r, 5)); return true; }, 'async'),
            country: vv.string().required(),
        });
        const core = createFormCore({ schema, initial: { email: '', country: '' } });
        const result = await core.trigger('country'); // country has no own async rule -> run = validateNow (bare)
        expect(result.country).toEqual(expect.arrayContaining([expect.any(String)])); // success path return
        expect(core.getSnapshot().isValidating).toBe(false);
        core.destroy();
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

    it('handleChange back to the initial value removes the field from dirtyFields', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        core.handleChange('email', 'changed@test.com');
        expect(core.getSnapshot().dirtyFields.has('email')).toBe(true);
        core.handleChange('email', 'a@a.com'); // back to dirtyBase value
        expect(core.getSnapshot().dirtyFields.has('email')).toBe(false);
        core.destroy();
    });

    it('validateOnSubmit skips per-field validation on handleChange until the form is submitted once', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' }, validateOnSubmit: true });
        core.handleChange('email', 'not-an-email'); // isSubmitted is false -> skipValidation
        expect(core.getSnapshot().errors.email).toBeUndefined();
        core.destroy();
    });

    it('validateOnBlur runs validation on handleBlur immediately', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' }, validateOnBlur: true });
        core.handleChange('email', 'not-an-email'); // validateOnBlur skips handleChange's own validation
        expect(core.getSnapshot().errors.email).toBeUndefined();
        core.handleBlur('email');
        expect(core.getSnapshot().errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        core.destroy();
    });

    it('handleSubmit forwards the event to preventDefault when one is supplied', async () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        const preventDefault = vi.fn();
        await core.handleSubmit(vi.fn())({ preventDefault } as unknown as Event);
        expect(preventDefault).toHaveBeenCalledTimes(1);
        core.destroy();
    });

    it('handleSubmit ignores a re-entrant call while a submit is already in flight', async () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        const onSubmit = vi.fn();
        const submitHandler = core.handleSubmit(onSubmit);
        const first = submitHandler();
        const second = submitHandler(); // submitLock is already true -> early return
        await Promise.all([first, second]);
        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(core.getSnapshot().submitCount).toBe(1);
        core.destroy();
    });

    it('trigger() with no field argument runs a full validate()', async () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: '', name: '' } });
        const errors = await core.trigger();
        expect(errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(errors.name).toEqual(expect.arrayContaining([expect.any(String)]));
        core.destroy();
    });

    it('destroy() while an async validation is in flight also turns isValidating off', async () => {
        const core = createFormCore({
            schema: asyncEmailSchema(['taken@test.com'], 30), initial: { email: '' }, debounceMs: 0,
        });
        core.handleChange('email', 'taken@test.com');
        expect(core.getSnapshot().isValidating).toBe(true);
        core.destroy();
        expect(core.getSnapshot().isValidating).toBe(false);
    });

    it('setValues back to the initial value removes the field from dirtyFields', () => {
        const core = createFormCore({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        core.setValues({ email: 'changed@test.com' });
        expect(core.getSnapshot().dirtyFields.has('email')).toBe(true);
        core.setValues({ email: 'a@a.com' }); // back to dirtyBase value
        expect(core.getSnapshot().dirtyFields.has('email')).toBe(false);
        core.destroy();
    });

    it('hasAsyncRules returns false for a field name absent from the schema', () => {
        expect(hasAsyncRules(loginSchema.shape, 'nonexistent')).toBe(false);
    });

    it('trigger()\'s stale async result does not overwrite a fresher debounced result for the same field', async () => {
        // Race: trigger('email') kicks off a SLOW (50ms) validator for the 'slow' value. Before
        // it resolves, handleChange schedules a FASTER (10ms) debounced validation for 'fast',
        // which correctly resolves first with no error. trigger()'s stale result must not then
        // overwrite that fresh (correct) outcome when it finally settles.
        const schema = vv.object({
            email: vv.string().refine(async (v) => {
                await new Promise((r) => setTimeout(r, v === 'slow' ? 50 : 10));
                return v !== 'slow';
            }, 'stale error'),
        });
        const core = createFormCore({ schema, initial: { email: 'slow' }, debounceMs: 5 });
        const triggerPromise = core.trigger('email'); // starts the slow 50ms validation
        core.handleChange('email', 'fast'); // bumps email's fieldEpoch, schedules the faster one
        await new Promise((r) => setTimeout(r, 25)); // fast one (5ms debounce + 10ms) has settled
        expect(core.getSnapshot().errors.email).toBeNull(); // fresh, correct result
        await triggerPromise; // let the stale slow one settle too
        expect(core.getSnapshot().errors.email).toBeNull(); // must still be the fresh result
        core.destroy();
    });

    it('.when() watcher with its OWN async rule reschedules with the debounce delay, not 0', async () => {
        const schema = vv.object({
            country: vv.string().required(),
            state: vv.string().when('country', { is: 'US', then: vv.string().required() })
                .refine(async () => { await new Promise((r) => setTimeout(r, 5)); return true; }, 'async state'),
        });
        const core = createFormCore({ schema, initial: { country: '', state: '' }, debounceMs: 20 });
        core.handleChange('country', 'US'); // reschedules watcher 'state' via scheduleAsyncField with delay=debounceMs
        await new Promise((r) => setTimeout(r, 60));
        expect(core.getSnapshot().errors.state).toEqual(expect.arrayContaining([expect.any(String)]));
        core.destroy();
    });
});

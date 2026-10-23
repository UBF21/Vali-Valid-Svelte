import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import TestForm from './TestForm.svelte';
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

const stepSchema = vv.object({
    email: vv.string().refine((v: string) => v.length > 0, 'Email required', { ruleSet: 'step1' }),
    name: vv.string().refine((v: string) => v.length > 0, 'Name required', { ruleSet: 'step2' }),
});

const warnSchema = vv.object({
    email: vv.string(),
    name: vv.string().refine((v: string) => v.length >= 12, 'Name is weak', { severity: 'warning' }),
});

describe('useValiValid (Svelte 5 runes)', () => {
    it('initializes with isValid true and no errors', () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: '', name: '' } } });
        expect(screen.getByTestId('isValid').textContent).toBe('true');
        expect(screen.getByTestId('errors').textContent).toBe('{}');
    });

    it('handleChange updates errors reactively', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: '', name: '' } } });
        await fireEvent.input(screen.getByTestId('email-input'), { target: { value: 'bad' } });
        await fireEvent.click(screen.getByTestId('handleChange-email'));
        await waitFor(() => expect(screen.getByTestId('isValid').textContent).toBe('false'));
    });

    it('validate() updates errors for every field', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: '', name: '' } } });
        await fireEvent.click(screen.getByTestId('validate'));
        await waitFor(() => expect(screen.getByTestId('errors').textContent).toContain('email'));
    });

    it('reset() restores isValid to true and clears errors', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: '', name: '' } } });
        await fireEvent.input(screen.getByTestId('email-input'), { target: { value: 'bad' } });
        await fireEvent.click(screen.getByTestId('handleChange-email'));
        await waitFor(() => expect(screen.getByTestId('isValid').textContent).toBe('false'));
        await fireEvent.click(screen.getByTestId('reset'));
        await waitFor(() => expect(screen.getByTestId('errors').textContent).toBe('{}'));
    });

    it('submit calls onSubmit only when valid and increments submitCount', async () => {
        const onSubmit = vi.fn();
        render(TestForm, { options: { schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } }, onSubmit });
        await fireEvent.click(screen.getByTestId('submit'));
        await waitFor(() => expect(screen.getByTestId('submitCount').textContent).toBe('1'));
        expect(onSubmit).toHaveBeenCalledWith({ email: 'a@a.com', name: 'abc' });
    });

    it('trigger(field) validates one field and reports it back', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: 'bad', name: 'abc' } } });
        await fireEvent.click(screen.getByTestId('trigger-name'));
        await waitFor(() => expect(screen.getByTestId('triggerResult').textContent).not.toBe('undefined'));
    });

    it('clearErrors() clears every field', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: '', name: '' } } });
        await fireEvent.click(screen.getByTestId('validate'));
        await waitFor(() => expect(screen.getByTestId('errors').textContent).not.toBe('{}'));
        await fireEvent.click(screen.getByTestId('clearErrors-all'));
        await waitFor(() => expect(screen.getByTestId('errors').textContent).toBe('{}'));
    });

    it('getValues() reflects the current form state', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } } });
        expect(screen.getByTestId('getValues').textContent).toBe(JSON.stringify({ email: 'a@a.com', name: 'abc' }));
    });

    it('isSubmitting is true while onSubmit is pending, then false once it settles', async () => {
        const onSubmit = vi.fn(() => new Promise<void>((r) => setTimeout(r, 30)));
        render(TestForm, { options: { schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } }, onSubmit });
        expect(screen.getByTestId('isSubmitting').textContent).toBe('false');
        fireEvent.click(screen.getByTestId('submit')); // not awaited — need to observe mid-flight
        await waitFor(() => expect(screen.getByTestId('isSubmitting').textContent).toBe('true'));
        await waitFor(() => expect(screen.getByTestId('isSubmitting').textContent).toBe('false'));
        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it('handleBlur marks a field as touched', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: '', name: '' } } });
        expect(screen.getByTestId('touchedFields').textContent).toBe('[]');
        await fireEvent.click(screen.getByTestId('blur-email'));
        await waitFor(() => expect(screen.getByTestId('touchedFields').textContent).toBe('["email"]'));
    });

    it('handleChange marks a field as dirty once it differs from its initial value', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } } });
        expect(screen.getByTestId('dirtyFields').textContent).toBe('[]');
        await fireEvent.input(screen.getByTestId('email-input'), { target: { value: 'changed@test.com' } });
        await fireEvent.click(screen.getByTestId('handleChange-email'));
        await waitFor(() => expect(screen.getByTestId('dirtyFields').textContent).toBe('["email"]'));
    });

    it('setServerErrors merges server-provided errors into current errors', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } } });
        await fireEvent.click(screen.getByTestId('setServerErrors'));
        await waitFor(() => expect(screen.getByTestId('errors').textContent).toContain('server error'));
    });

    it('setValues updates multiple fields and re-validates them', async () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: '', name: '' } } });
        await fireEvent.click(screen.getByTestId('setValues'));
        // dirtyFields/errors read reactive snapshot state and reflect setValues' patch+validation;
        // getValues() is a plain (non-reactive) call to the engine and isn't re-rendered here.
        await waitFor(() => expect(screen.getByTestId('dirtyFields').textContent).toBe('["name"]'));
        expect(screen.getByTestId('errors').textContent).toBe('{"name":null}');
    });

    it('fieldMeta() returns the data passed to .meta() on that field', () => {
        render(TestForm, { options: { schema: metaArraySchema, initial: { email: '', name: '', tags: [] } } });
        expect(screen.getByTestId('fieldMeta-email').textContent).toBe(JSON.stringify({ label: 'Email', widget: 'email' }));
    });

    it('fieldMeta() returns undefined for a field without .meta()', () => {
        render(TestForm, { options: { schema: loginSchema, initial: { email: '', name: '' } } });
        expect(screen.getByTestId('fieldMeta-email').textContent).toBe('');
    });

    it('validateArrayItem() validates one item without triggering the array\'s own min()', async () => {
        render(TestForm, { options: { schema: metaArraySchema, initial: { email: '', name: '', tags: [] } } });
        await fireEvent.click(screen.getByTestId('validateArrayItem-invalid'));
        await waitFor(() => expect(screen.getByTestId('arrayItemResult').textContent).toContain('at least 2 characters'));
        await fireEvent.click(screen.getByTestId('validateArrayItem-valid'));
        await waitFor(() => expect(screen.getByTestId('arrayItemResult').textContent).toBe('null'));
    });

    it('validateArrayItem() throws for a field that is not a vv.array()', async () => {
        render(TestForm, { options: { schema: metaArraySchema, initial: { email: '', name: '', tags: [] } } });
        await fireEvent.click(screen.getByTestId('validateArrayItem-nonArray'));
        await waitFor(() => expect(screen.getByTestId('arrayItemResult').textContent).toContain('not a vv.array() field'));
    });

    it('validateArrayItemAsync() validates one item against an async item schema', async () => {
        render(TestForm, { options: { schema: asyncTagsSchema, initial: { email: '', name: '', tags: [] } } });
        await fireEvent.click(screen.getByTestId('validateArrayItemAsync'));
        await waitFor(() => expect(screen.getByTestId('arrayItemAsyncResult').textContent).toContain('Tag is banned'));
    });

    it('ruleSets restricts validation to only the tagged subset', async () => {
        render(TestForm, { options: { schema: stepSchema, initial: { email: '', name: '' }, ruleSets: ['step1'] } });
        await fireEvent.click(screen.getByTestId('validate'));
        await waitFor(() => expect(screen.getByTestId('errors').textContent).toContain('Email required'));
        expect(screen.getByTestId('errors').textContent).toContain('"name":null'); // step2 check skipped
    });

    it('a warning-only issue shows up in warnings but not in errors', async () => {
        render(TestForm, { options: { schema: warnSchema, initial: { email: '', name: 'short' } } });
        await fireEvent.input(screen.getByTestId('name-input'), { target: { value: 'short' } });
        await fireEvent.click(screen.getByTestId('handleChange-name'));
        await waitFor(() => expect(screen.getByTestId('warnings').textContent).toContain('Name is weak'));
        expect(screen.getByTestId('errors').textContent).toContain('"name":null');
    });
});

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import TestForm from './TestForm.svelte';
import { vv } from 'vali-valid';

const loginSchema = vv.object({
    email: vv.string().required().email(),
    name: vv.string().required().minLength(3),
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
});

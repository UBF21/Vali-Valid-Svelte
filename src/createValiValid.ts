import { writable, type Readable, type Writable } from 'svelte/store';
import { onDestroy } from 'svelte';
import type { ObjectSchema } from 'vali-valid';
import { createFormCore } from './internal/core';
import type { FormErrors, FormCoreOptions, FormWarnings, Shape } from './internal/types';

export interface CreateValiValidOptions<S extends Shape> extends FormCoreOptions<S> {}

export interface CreateValiValidReturn<T extends Record<string, any>> {
    form: Readable<T>;
    errors: Readable<FormErrors<T>>;
    warnings: Readable<FormWarnings<T>>;
    isValid: Readable<boolean>;
    isValidating: Readable<boolean>;
    isSubmitted: Readable<boolean>;
    isSubmitting: Readable<boolean>;
    submitCount: Readable<number>;
    touchedFields: Readable<Set<keyof T>>;
    dirtyFields: Readable<Set<keyof T>>;
    handleChange<K extends keyof T>(field: K, value: T[K]): void;
    handleBlur(field: keyof T): void;
    validate(): Promise<FormErrors<T>>;
    reset(newInitial?: Partial<T>): void;
    handleSubmit(onSubmit: (form: T) => void | Promise<void>): (e?: Event) => Promise<void>;
    setServerErrors(serverErrors: Partial<FormErrors<T>>): void;
    setValues(values: Partial<T>): void;
    trigger(field?: keyof T): Promise<FormErrors<T>>;
    clearErrors(field?: keyof T): void;
    getValues(): T;
    fieldMeta(field: keyof T): Record<string, unknown> | undefined;
    validateArrayItem(field: keyof T, value: unknown): string[] | null;
    validateArrayItemAsync(field: keyof T, value: unknown): Promise<string[] | null>;
    destroy(): void;
}

export function createValiValid<S extends Shape>(
    options: CreateValiValidOptions<S>
): CreateValiValidReturn<ObjectSchema<S>['_output']> {
    type T = ObjectSchema<S>['_output'];
    const core = createFormCore<S, T>(options);
    const initialSnapshot = core.getSnapshot();

    const form: Writable<T> = writable(initialSnapshot.form);
    const errors: Writable<FormErrors<T>> = writable(initialSnapshot.errors);
    const warnings: Writable<FormWarnings<T>> = writable(initialSnapshot.warnings);
    const isValid: Writable<boolean> = writable(initialSnapshot.isValid);
    const isValidating: Writable<boolean> = writable(initialSnapshot.isValidating);
    const isSubmitted: Writable<boolean> = writable(initialSnapshot.isSubmitted);
    const isSubmitting: Writable<boolean> = writable(initialSnapshot.isSubmitting);
    const submitCount: Writable<number> = writable(initialSnapshot.submitCount);
    const touchedFields: Writable<Set<keyof T>> = writable(initialSnapshot.touchedFields);
    const dirtyFields: Writable<Set<keyof T>> = writable(initialSnapshot.dirtyFields);

    // First call happens synchronously inside subscribe() with the same values already seeded
    // above — harmless, keeps this one spot as the single source of truth for every later update.
    const unsubscribeCore = core.subscribe((snapshot) => {
        form.set(snapshot.form);
        errors.set(snapshot.errors);
        warnings.set(snapshot.warnings);
        isValid.set(snapshot.isValid);
        isValidating.set(snapshot.isValidating);
        isSubmitted.set(snapshot.isSubmitted);
        isSubmitting.set(snapshot.isSubmitting);
        submitCount.set(snapshot.submitCount);
        touchedFields.set(snapshot.touchedFields);
        dirtyFields.set(snapshot.dirtyFields);
    });

    function destroy(): void {
        unsubscribeCore();
        core.destroy();
    }

    // Auto-register cleanup when used inside a Svelte component lifecycle context. Falls back
    // silently when called outside one (module-level stores, tests, SSR) — caller must invoke
    // destroy() manually in that case.
    try {
        onDestroy(destroy);
    } catch {
        // Expected outside a component lifecycle.
    }

    return {
        form, errors, warnings, isValid, isValidating, isSubmitted, isSubmitting, submitCount, touchedFields, dirtyFields,
        handleChange: core.handleChange,
        handleBlur: core.handleBlur,
        validate: core.validate,
        reset: core.reset,
        handleSubmit: core.handleSubmit,
        setServerErrors: core.setServerErrors,
        setValues: core.setValues,
        trigger: core.trigger,
        clearErrors: core.clearErrors,
        getValues: core.getValues,
        fieldMeta: core.fieldMeta,
        validateArrayItem: core.validateArrayItem,
        validateArrayItemAsync: core.validateArrayItemAsync,
        destroy,
    };
}

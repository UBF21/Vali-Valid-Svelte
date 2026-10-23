// @ts-nocheck — this file uses Svelte 5 rune syntax ($state, $effect), which plain `tsc` cannot
// parse. Type-checked instead by `svelte-check` (see package.json's `check:svelte` script).
import type { ObjectSchema } from 'vali-valid';
import { createFormCore } from './internal/core';
import type { FormCoreOptions, FormErrors, FormWarnings, Shape } from './internal/types';

export interface UseValiValidOptions<S extends Shape> extends FormCoreOptions<S> {}

export interface UseValiValidReturn<T extends Record<string, any>> {
    readonly form: T;
    readonly errors: FormErrors<T>;
    readonly warnings: FormWarnings<T>;
    readonly isValid: boolean;
    readonly isValidating: boolean;
    readonly isSubmitted: boolean;
    readonly isSubmitting: boolean;
    readonly submitCount: number;
    readonly touchedFields: Set<keyof T>;
    readonly dirtyFields: Set<keyof T>;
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

export function useValiValid<S extends Shape>(
    options: UseValiValidOptions<S>
): UseValiValidReturn<ObjectSchema<S>['_output']> {
    type T = ObjectSchema<S>['_output'];
    const core = createFormCore<S, T>(options);

    // $state rune — Svelte 5 reactive proxy, seeded with the core's initial snapshot.
    let snapshot = $state(core.getSnapshot());

    // $effect's returned function is the cleanup, called on component destroy.
    $effect(() => {
        const unsubscribe = core.subscribe((s) => { snapshot = s; });
        return () => {
            unsubscribe();
            core.destroy();
        };
    });

    // CRITICAL: get accessors keep the returned object's properties reactive — assigning plain
    // values once at return time would freeze them at their initial snapshot forever.
    return {
        get form() { return snapshot.form; },
        get errors() { return snapshot.errors; },
        get warnings() { return snapshot.warnings; },
        get isValid() { return snapshot.isValid; },
        get isValidating() { return snapshot.isValidating; },
        get isSubmitted() { return snapshot.isSubmitted; },
        get isSubmitting() { return snapshot.isSubmitting; },
        get submitCount() { return snapshot.submitCount; },
        get touchedFields() { return snapshot.touchedFields; },
        get dirtyFields() { return snapshot.dirtyFields; },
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
        destroy: core.destroy,
    };
}

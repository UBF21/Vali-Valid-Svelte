import type { FormCore, FormCoreOptions, FormErrors, Shape } from './types';
import { computeIsValid, decrementInFlight, deepClone, incrementInFlight, isStaleEpoch, toFullErrors, toFullWarnings, withTimeout } from './helpers';
import {
    buildConfig, buildInitialState, patchState, subscribeState,
    type FormCoreConfig, type FormCoreState,
} from './core-state';
import {
    cancelAllAsync, cancelFieldAsync, checkIsValidating, hasAsyncRules, revalidateWatchers, runFieldValidation, setFieldResult,
} from './core-async';

function handleChangeImpl<S extends Shape, T extends Record<string, any>, K extends keyof T>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>, field: K, value: T[K]
): void {
    const nextForm = { ...state.snapshot.form, [field]: value };
    const nextDirty = new Set(state.snapshot.dirtyFields);
    // Reference equality, not deep equality — assigning a new-but-deep-equal object/array/Date
    // to a field marks it dirty even if its content matches the baseline. Known, accepted
    // limitation (same as the v3 engine and the sibling React/Vue rewrites).
    if (value !== state.dirtyBase[field]) nextDirty.add(field); else nextDirty.delete(field);
    patchState(state, { form: nextForm, dirtyFields: nextDirty });
    const skipValidation = config.validateOnBlur || (config.validateOnSubmit && !state.snapshot.isSubmitted);
    if (!skipValidation) runFieldValidation(state, config, String(field), value);
}

function handleBlurImpl<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>, field: keyof T
): void {
    const nextTouched = new Set(state.snapshot.touchedFields);
    nextTouched.add(field);
    patchState(state, { touchedFields: nextTouched });
    const shouldValidate = config.validateOnBlur || (config.validateOnSubmit && state.snapshot.isSubmitted);
    if (shouldValidate) runFieldValidation(state, config, String(field), state.snapshot.form[field]);
}

async function validateImpl<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>
): Promise<FormErrors<T>> {
    cancelAllAsync(state);
    state.epoch += 1;
    const myEpoch = state.epoch;
    patchState(state, { isValidating: true });
    try {
        const result = await config.fc.validateAllAsync(state.snapshot.form, config.parseOptions);
        const allErrors = toFullErrors<T>(config.fc, config.fieldNames, result);
        const allWarnings = toFullWarnings<T>(config.fc, config.fieldNames, result);
        if (state.epoch === myEpoch) patchState(state, { errors: allErrors, warnings: allWarnings });
        return allErrors;
    } finally {
        if (state.epoch === myEpoch) patchState(state, { isValidating: false });
    }
}

function resetImpl<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>, newInitial?: Partial<T>
): void {
    const next = (
        newInitial ? { ...deepClone(config.originalInitial), ...newInitial } : deepClone(config.originalInitial)
    ) as T;
    state.dirtyBase = next;
    cancelAllAsync(state);
    state.epoch += 1;
    patchState(state, {
        form: next, errors: {}, warnings: {}, isValidating: false, isSubmitted: false,
        isSubmitting: false, submitCount: 0, touchedFields: new Set(), dirtyFields: new Set(),
    });
}

function handleSubmitImpl<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>, onSubmit: (form: T) => void | Promise<void>
): (e?: Event) => Promise<void> {
    return async (e?: Event) => {
        e?.preventDefault?.();
        if (state.submitLock) return;
        state.submitLock = true;
        patchState(state, { isSubmitting: true, isSubmitted: true, submitCount: state.snapshot.submitCount + 1 });
        try {
            // Captured BEFORE validate()'s await — onSubmit must receive exactly what was
            // validated, not whatever the form holds by the time the await resolves.
            const formSnapshot = state.snapshot.form;
            const allErrors = await validateImpl(state, config);
            if (computeIsValid(allErrors)) await onSubmit(formSnapshot);
        } finally {
            state.submitLock = false;
            patchState(state, { isSubmitting: false });
        }
    };
}

function setServerErrorsImpl<T extends Record<string, any>>(
    state: FormCoreState<T>, serverErrors: Partial<FormErrors<T>>
): void {
    patchState(state, { errors: { ...state.snapshot.errors, ...serverErrors } });
}

function setValuesImpl<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>, values: Partial<T>
): void {
    const nextForm = { ...state.snapshot.form, ...values };
    const nextDirty = new Set(state.snapshot.dirtyFields);
    Object.keys(values).forEach((k) => {
        const key = k as keyof T;
        if (values[key] !== state.dirtyBase[key]) nextDirty.add(key); else nextDirty.delete(key);
    });
    patchState(state, { form: nextForm, dirtyFields: nextDirty });
    const skipValidation = config.validateOnBlur || (config.validateOnSubmit && !state.snapshot.isSubmitted);
    if (!skipValidation) {
        Object.keys(values).forEach((k) => runFieldValidation(state, config, k, values[k as keyof T]));
    }
}

/** Returns the field's current error unchanged (not cleared) when the async validator rejects
 * or times out — same "network hiccup keeps the last known-good error" contract the debounced
 * path has, so a manual `trigger()` call doesn't surface an unhandled rejection where every
 * other validation path here deliberately swallows the identical failure. */
async function triggerImpl<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>, field?: keyof T
): Promise<FormErrors<T>> {
    if (field === undefined) return validateImpl(state, config);
    const fieldKey = String(field);
    cancelFieldAsync(state, fieldKey);
    revalidateWatchers(state, config, fieldKey);
    const value = state.snapshot.form[field];
    if (!config.schemaHasAsync) {
        const result = config.fc.validateFieldWithWarnings(field as keyof S, value, state.snapshot.form, config.parseOptions);
        setFieldResult(state, fieldKey, result);
        return state.snapshot.errors;
    }
    const myFieldEpoch = state.fieldEpoch.get(fieldKey) ?? 0;
    const myEpoch = state.epoch;
    const validateNow = () => config.fc.validateFieldWithWarningsAsync(field as keyof S, value, state.snapshot.form, config.parseOptions);
    const run = hasAsyncRules(config.fieldSchemas, fieldKey)
        ? () => withTimeout(validateNow(), config.asyncTimeout)
        : validateNow;
    incrementInFlight(state.asyncInFlight, fieldKey);
    patchState(state, { isValidating: true });
    try {
        const result = await run();
        if (!isStaleEpoch({ current: state.epoch }, state.fieldEpoch, { field: fieldKey, epoch: myEpoch, fieldEpoch: myFieldEpoch })) {
            setFieldResult(state, fieldKey, result);
        }
        return state.snapshot.errors;
    } catch {
        return state.snapshot.errors;
    } finally {
        decrementInFlight(state.asyncInFlight, fieldKey);
        checkIsValidating(state);
    }
}

function clearErrorsImpl<T extends Record<string, any>>(state: FormCoreState<T>, field?: keyof T): void {
    if (field !== undefined) {
        const key = String(field);
        patchState(state, {
            errors: { ...state.snapshot.errors, [key]: null } as FormErrors<T>,
            warnings: { ...state.snapshot.warnings, [key]: [] },
        });
    } else {
        patchState(state, { errors: {}, warnings: {} });
    }
}

function getValuesImpl<T extends Record<string, any>>(state: FormCoreState<T>): T {
    return deepClone(state.snapshot.form);
}

function fieldMetaImpl<S extends Shape, T extends Record<string, any>>(
    config: FormCoreConfig<S, T>, field: keyof T
): Record<string, unknown> | undefined {
    return config.fc.fieldMeta(field as unknown as keyof S);
}

function validateArrayItemImpl<S extends Shape, T extends Record<string, any>>(
    config: FormCoreConfig<S, T>, field: keyof T, value: unknown
): string[] | null {
    return config.fc.validateArrayItem(field as unknown as keyof S, value, config.parseOptions);
}

function validateArrayItemAsyncImpl<S extends Shape, T extends Record<string, any>>(
    config: FormCoreConfig<S, T>, field: keyof T, value: unknown
): Promise<string[] | null> {
    return config.fc.validateArrayItemAsync(field as unknown as keyof S, value, config.parseOptions);
}

function destroyImpl<T extends Record<string, any>>(state: FormCoreState<T>): void {
    state.epoch += 1; // invalidate any in-flight async so it never writes to a destroyed core
    cancelAllAsync(state);
    if (state.snapshot.isValidating) patchState(state, { isValidating: false });
    state.listeners.clear();
}

/**
 * Framework-agnostic form-validation engine, built from `FormController` plus the debounce/
 * epoch-staleness/submission-lifecycle bookkeeping that neither `FormController` nor `vali-valid`
 * itself provides. The only export both the Svelte-4-stores adapter and the Svelte-5-runes
 * adapter depend on — imports nothing from `svelte`/`svelte/store`.
 */
export function createFormCore<S extends Shape, T extends Record<string, any>>(
    options: FormCoreOptions<S>
): FormCore<T> {
    const originalInitial = deepClone(options.initial) as T;
    const config = buildConfig<S, T>(options, originalInitial);
    const state = buildInitialState<T>(originalInitial);

    if (options.validateOnMount) {
        const mountEpoch = state.epoch;
        Promise.resolve().then(() => { if (state.epoch === mountEpoch) void validateImpl(state, config); });
    }

    return {
        getSnapshot: () => state.snapshot,
        subscribe: (run) => subscribeState(state, run),
        handleChange: (field, value) => handleChangeImpl(state, config, field, value),
        handleBlur: (field) => handleBlurImpl(state, config, field),
        validate: () => validateImpl(state, config),
        reset: (newInitial) => resetImpl(state, config, newInitial),
        handleSubmit: (onSubmit) => handleSubmitImpl(state, config, onSubmit),
        setServerErrors: (serverErrors) => setServerErrorsImpl(state, serverErrors),
        setValues: (values) => setValuesImpl(state, config, values),
        trigger: (field) => triggerImpl(state, config, field),
        clearErrors: (field) => clearErrorsImpl(state, field),
        getValues: () => getValuesImpl(state),
        fieldMeta: (field) => fieldMetaImpl(config, field),
        validateArrayItem: (field, value) => validateArrayItemImpl(config, field, value),
        validateArrayItemAsync: (field, value) => validateArrayItemAsyncImpl(config, field, value),
        destroy: () => destroyImpl(state),
    };
}

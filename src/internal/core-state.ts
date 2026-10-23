import { FormController } from 'vali-valid/form';
import type { ParseOptions } from 'vali-valid';
import type { FormCoreOptions, FormSnapshot, Shape, Unsubscribe } from './types';
import { computeIsValid, deepClone } from './helpers';

/**
 * Mutable engine state for one `createFormCore()` instance. Kept as a plain object (not closure
 * variables) so every operation in `core-async.ts`/`core.ts` can be a short, independently-
 * testable top-level function instead of one giant nested-closure factory — same design the
 * task brief specifies, restructured to pass state explicitly rather than capture it, with
 * identical semantics.
 */
export interface FormCoreState<T extends Record<string, any>> {
    snapshot: FormSnapshot<T>;
    listeners: Set<(s: FormSnapshot<T>) => void>;
    dirtyBase: T;
    epoch: number;
    fieldEpoch: Map<string, number>;
    debounceTimers: Map<string, ReturnType<typeof setTimeout>>;
    asyncInFlight: Map<string, number>;
    /** Guards re-entrant handleSubmit calls — distinct from `snapshot.isSubmitting`, which is the
     * value a UI renders; this one never triggers a notify. */
    submitLock: boolean;
}

/** Everything derived once from `FormCoreOptions` — read-only for the lifetime of the core. */
export interface FormCoreConfig<S extends Shape, T extends Record<string, any>> {
    fc: FormController<S>;
    parseOptions: ParseOptions;
    fieldNames: string[];
    fieldSchemas: S;
    schemaHasAsync: boolean;
    originalInitial: T;
    validateOnBlur: boolean;
    validateOnSubmit: boolean;
    debounceMs: number;
    asyncTimeout: number;
}

/** Every patch recomputes `isValid` from `errors` — there is no path that sets `isValid`
 * directly, so it can never drift out of sync the way a manually-maintained flag could. */
export function patchState<T extends Record<string, any>>(
    state: FormCoreState<T>, partial: Partial<Omit<FormSnapshot<T>, 'isValid'>>
): void {
    const merged: FormSnapshot<T> = { ...state.snapshot, ...partial, isValid: state.snapshot.isValid };
    merged.isValid = computeIsValid(merged.errors);
    state.snapshot = merged;
    state.listeners.forEach((run) => run(state.snapshot));
}

export function subscribeState<T extends Record<string, any>>(
    state: FormCoreState<T>, run: (s: FormSnapshot<T>) => void
): Unsubscribe {
    state.listeners.add(run);
    run(state.snapshot); // Svelte's store contract requires an immediate synchronous call
    return () => state.listeners.delete(run);
}

export function buildConfig<S extends Shape, T extends Record<string, any>>(
    options: FormCoreOptions<S>, originalInitial: T
): FormCoreConfig<S, T> {
    const {
        schema, validateOnBlur = false, validateOnSubmit = false, debounceMs = 0,
        criteriaMode = 'all', locale, asyncTimeout = 10_000, ruleSets,
    } = options;
    return {
        fc: new FormController(schema),
        parseOptions: { criteriaMode, locale, ruleSets },
        fieldNames: Object.keys(schema.shape),
        fieldSchemas: schema.shape,
        schemaHasAsync: schema._hasAsync,
        originalInitial,
        validateOnBlur, validateOnSubmit, debounceMs, asyncTimeout,
    };
}

export function buildInitialState<T extends Record<string, any>>(originalInitial: T): FormCoreState<T> {
    return {
        snapshot: {
            form: deepClone(originalInitial),
            errors: {},
            warnings: {},
            isValid: true,
            isValidating: false,
            isSubmitted: false,
            isSubmitting: false,
            submitCount: 0,
            touchedFields: new Set(),
            dirtyFields: new Set(),
        },
        listeners: new Set(),
        dirtyBase: deepClone(originalInitial),
        epoch: 0,
        fieldEpoch: new Map(),
        debounceTimers: new Map(),
        asyncInFlight: new Map(),
        submitLock: false,
    };
}

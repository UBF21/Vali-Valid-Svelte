import type { FormErrors, FormWarnings, Shape } from './types';
import { decrementInFlight, incrementInFlight, isStaleEpoch, withTimeout } from './helpers';
import { patchState, type FormCoreConfig, type FormCoreState } from './core-state';

// --- async field validation machinery: epoch/debounce, ported from this repo's own v3-era
// closure-based createValiValid.ts, retargeted at FormController ---

export function checkIsValidating<T extends Record<string, any>>(state: FormCoreState<T>): void {
    if (state.debounceTimers.size === 0 && state.asyncInFlight.size === 0 && state.snapshot.isValidating) {
        patchState(state, { isValidating: false });
    }
}

export function cancelFieldAsync<T extends Record<string, any>>(state: FormCoreState<T>, field: string): void {
    const existing = state.debounceTimers.get(field);
    if (existing) { clearTimeout(existing); state.debounceTimers.delete(field); }
    state.asyncInFlight.delete(field);
    state.fieldEpoch.set(field, (state.fieldEpoch.get(field) ?? 0) + 1);
    checkIsValidating(state);
}

export function cancelAllAsync<T extends Record<string, any>>(state: FormCoreState<T>): void {
    state.debounceTimers.forEach((t) => clearTimeout(t));
    state.debounceTimers.clear();
    state.asyncInFlight.clear();
}

export function hasAsyncRules<S extends Shape>(fieldSchemas: S, field: string): boolean {
    const fieldSchema = fieldSchemas[field];
    return fieldSchema ? fieldSchema._hasAsync : false;
}

/** Writes BOTH this field's errors and warnings from a single `validateFieldWithWarnings(Async)`
 * result in one `patchState()` call — one notify instead of two. */
export function setFieldResult<T extends Record<string, any>>(
    state: FormCoreState<T>, field: string, result: { errors: string[] | null; warnings: string[] }
): void {
    patchState(state, {
        errors: { ...state.snapshot.errors, [field]: result.errors } as FormErrors<T>,
        warnings: { ...state.snapshot.warnings, [field]: result.warnings } as FormWarnings<T>,
    });
}

/** The settled half of `scheduleAsyncField` — split out so the debounce `setTimeout` callback
 * isn't one more nesting level inside the scheduler itself. */
async function runScheduledAsyncField<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>,
    field: string, value: unknown, myEpoch: number, myFieldEpoch: number
): Promise<void> {
    state.debounceTimers.delete(field);
    incrementInFlight(state.asyncInFlight, field);
    try {
        // Reads state.snapshot.form at SETTLE time, not schedule time — a sibling field edited
        // during this field's debounce window must not validate against stale data.
        const result = await withTimeout(
            config.fc.validateFieldWithWarningsAsync(field as keyof S, value, state.snapshot.form, config.parseOptions),
            config.asyncTimeout
        );
        const stale = isStaleEpoch(
            { current: state.epoch }, state.fieldEpoch, { field, epoch: myEpoch, fieldEpoch: myFieldEpoch }
        );
        if (!stale) setFieldResult(state, field, result);
    } catch {
        // leave existing error — "network hiccup keeps the last known-good error" contract
    } finally {
        decrementInFlight(state.asyncInFlight, field);
        checkIsValidating(state);
    }
}

/** Bumps THIS field's own epoch on every call — not the global one — so a newer call for
 * field A supersedes an older in-flight call for field A without also invalidating any OTHER
 * field's unrelated in-flight work. The global epoch is reserved for whole-form invalidation
 * (`validate()`/`reset()`). */
export function scheduleAsyncField<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>, field: string, value: unknown, delayMs: number
): void {
    const existing = state.debounceTimers.get(field);
    if (existing) clearTimeout(existing);
    if (!state.snapshot.isValidating) patchState(state, { isValidating: true });
    const myFieldEpoch = (state.fieldEpoch.get(field) ?? 0) + 1;
    state.fieldEpoch.set(field, myFieldEpoch);
    const myEpoch = state.epoch;

    const timer = setTimeout(() => {
        void runScheduledAsyncField(state, config, field, value, myEpoch, myFieldEpoch);
    }, delayMs);

    state.debounceTimers.set(field, timer);
}

export function revalidateWatchers<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>, field: string
): void {
    config.fc.watchersOf(field).forEach((wf) => {
        const value = (state.snapshot.form as Record<string, unknown>)[wf];
        if (!config.schemaHasAsync) {
            const result = config.fc.validateFieldWithWarnings(wf as keyof S, value, state.snapshot.form, config.parseOptions);
            setFieldResult(state, wf, result);
        } else {
            const delay = hasAsyncRules(config.fieldSchemas, wf) ? config.debounceMs : 0;
            scheduleAsyncField(state, config, wf, value, delay);
        }
    });
}

/** `_hasAsync` on an `ObjectSchema` is schema-wide — true the moment ANY field has an async
 * rule. `schema.safeParse()` (what `FormController.validateField()` calls) throws once that
 * flag is set, regardless of which field is being checked — so once a schema is async-tainted,
 * every field's check routes through `scheduleAsyncField`, with `delayMs: 0` for fields with
 * no OWN async rule so they still resolve immediately (no artificial lag). */
export function runFieldValidation<S extends Shape, T extends Record<string, any>>(
    state: FormCoreState<T>, config: FormCoreConfig<S, T>, field: string, value: unknown
): void {
    if (!config.schemaHasAsync) {
        const result = config.fc.validateFieldWithWarnings(field as keyof S, value, state.snapshot.form, config.parseOptions);
        setFieldResult(state, field, result);
    } else {
        const delay = hasAsyncRules(config.fieldSchemas, field) ? config.debounceMs : 0;
        scheduleAsyncField(state, config, field, value, delay);
    }
    revalidateWatchers(state, config, field);
}

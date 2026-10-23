import type { ObjectSchema, ParseOptions, Schema } from 'vali-valid';

/** Local structural mirror of vali-valid's internal `Shape` type (not re-exported from the main
 * entry or `vali-valid/form`) — TS structural typing means this satisfies `FormController<S>`'s
 * real constraint without needing the actual type exported. */
export type Shape = Record<string, Schema<unknown, any>>;

/** Per-field error state: `undefined` = untouched/never validated, `null` = valid, `string[]` =
 * one or more error messages. */
export type FormErrors<T> = { [K in keyof T]?: string[] | null };

/** Per-field non-blocking (`'warning'`/`'info'`-severity) messages — `undefined` = untouched,
 * `string[]` (possibly empty) once validated at least once. Unlike `FormErrors`, `null` is never
 * used: a field with no warnings is `[]`, not `null`, so callers can unconditionally render it. */
export type FormWarnings<T> = { [K in keyof T]?: string[] };

export interface FormCoreOptions<S extends Shape> {
    /** The form's schema — built with `vv.object({...})`. */
    schema: ObjectSchema<S>;
    /** Initial form values (raw — stored and compared as-is, no automatic sanitization/coercion). */
    initial: ObjectSchema<S>['_output'];
    /** Validate each field when it loses focus. Default: false */
    validateOnBlur?: boolean;
    /** Only validate after the first submit attempt. Default: false */
    validateOnSubmit?: boolean;
    /** Debounce delay (ms) before running async validators on change. Default: 0 */
    debounceMs?: number;
    /** 'all' returns all errors per field; 'firstError' stops at the first. Default: 'all' */
    criteriaMode?: ParseOptions['criteriaMode'];
    /** Per-instance locale override (e.g. 'en', 'es', 'pt', 'fr', 'de'). Does not mutate the global locale. */
    locale?: string;
    /** Run full validation when the core is created. Default: false */
    validateOnMount?: boolean;
    /** Timeout (ms) for async validators. Validators that exceed this are rejected. Default: 10000 */
    asyncTimeout?: number;
    /** Restricts which `.refine()`/`.superRefine()`/`.check()` calls run, by `ruleSet` tag — see
     * `ParseOptions.ruleSets`. Untagged checks always run regardless of this option. */
    ruleSets?: string[];
}

/** Everything a consumer (a Svelte store layer or a runes layer) needs to render a form, bundled
 * into one value so the whole thing can travel through a single store-contract `subscribe()`. */
export interface FormSnapshot<T> {
    form: T;
    errors: FormErrors<T>;
    warnings: FormWarnings<T>;
    isValid: boolean;
    isValidating: boolean;
    isSubmitted: boolean;
    isSubmitting: boolean;
    submitCount: number;
    touchedFields: Set<keyof T>;
    dirtyFields: Set<keyof T>;
}

export type Unsubscribe = () => void;

/**
 * Framework-agnostic form-validation engine shared by `createValiValid` (Svelte 4 stores) and
 * `useValiValid` (Svelte 5 runes). Imports nothing from `svelte`/`svelte/store` — testable without
 * mounting any component. `subscribe()` follows Svelte's own store contract: calling it invokes
 * `run` immediately with the current snapshot, then again on every change, and returns an
 * unsubscribe function.
 */
export interface FormCore<T extends Record<string, any>> {
    getSnapshot(): FormSnapshot<T>;
    subscribe(run: (snapshot: FormSnapshot<T>) => void): Unsubscribe;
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

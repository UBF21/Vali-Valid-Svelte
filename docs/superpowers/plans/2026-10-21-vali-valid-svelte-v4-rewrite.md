# vali-valid-svelte v4 Rewrite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rewrite `vali-valid-svelte`'s two adapters (`createValiValid` for Svelte 4 stores,
`useValiValid` for Svelte 5 runes) to consume `vali-valid` v4's schema-first `FormController`
instead of the removed v3 `ValiValid` engine, sharing one framework-agnostic internal core.

**Architecture:** A plain-TypeScript core (`src/internal/core.ts`, no Svelte imports) wraps
`FormController` plus debounce/epoch-staleness/submission-lifecycle bookkeeping, exposing
Svelte's native store contract (`subscribe(run): Unsubscribe` over one combined snapshot). Each
public adapter is a thin layer: `createValiValid` derives `Writable`/`Readable` stores from
`core.subscribe()`; `useValiValid` syncs a `$state` variable via `$effect`.

**Tech Stack:** TypeScript 5.5, Svelte 4 stores + Svelte 5 runes, Vitest + `@testing-library/svelte`,
`vali-valid` v4.3.0 (`FormController` from `vali-valid/form`), `svelte-check`, tsup.

**Spec:** `docs/superpowers/specs/2026-10-21-vali-valid-svelte-v4-rewrite-design.md`

## Global Constraints

- `vali-valid` peer dependency: `>=4.3.0` (was `>=3.1.0`).
- No automatic value sanitization — `form`/`$state` hold the raw value passed to `handleChange`/`setValues`.
- `addFieldValidation`/`removeFieldValidation`/`setFieldValidations`/`clearFieldValidations` are
  removed from both adapters' public APIs — use `.when()` on the schema instead.
- `src/internal/core.ts` imports nothing from `svelte` or `svelte/store` — it must be testable
  without mounting any component.
- Version bumps `1.0.2` → `2.0.0` (major, breaking). All work on branch `release/2.0.0` (already
  created, design spec already committed there). Never push to `origin`.
- Coverage gate: ≥95% lines/functions/statements, ≥90% branches (vitest `coverage.thresholds`).

---

### Task 1: Environment setup — install deps, point at the local core, add svelte-check

**Files:**
- Modify: `package.json`
- Modify: `tsconfig.json`

**Interfaces:**
- Produces: a working `node_modules` with `vali-valid` resolving to the local core build
  (`C:\Users\fmontenegro\Documents\proyectos\Vali-Valid`), `svelte-check` available as a CLI,
  `tsconfig.json` no longer excluding `src/useValiValid.svelte.ts`.

- [ ] **Step 1: Point `vali-valid` at the local core and drop the v3 pin**

In `package.json`, change:
```diff
   "peerDependencies": {
     "svelte": ">=4.0.0",
-    "vali-valid": ">=3.1.0"
+    "vali-valid": ">=4.3.0"
   },
   "devDependencies": {
     "@sveltejs/vite-plugin-svelte": "^5.0.0",
     "@testing-library/svelte": "^5.3.1",
     "jsdom": "^25.0.0",
     "svelte": "^5.0.0",
     "tsup": "^8.0.0",
     "typescript": "^5.5.4",
-    "vali-valid": "^3.1.0",
+    "vali-valid": "file:../Vali-Valid",
+    "svelte-check": "^4.0.0",
     "vitest": "^2.1.9"
   }
```

- [ ] **Step 2: Stop excluding the runes file from typecheck**

In `tsconfig.json`, remove the `exclude` array entirely (it only existed to hide
`useValiValid.svelte.ts` from plain `tsc`, which `svelte-check` replaces for that file):
```diff
   "include": ["src/**/*.ts"],
-  "exclude": ["src/useValiValid.svelte.ts"]
+  "include": ["src/**/*.ts"]
```
(Net effect: the `include`/`exclude` block becomes just `"include": ["src/**/*.ts"]`.)

- [ ] **Step 3: Add a `svelte-check` script**

In `package.json`'s `"scripts"`:
```diff
   "scripts": {
     "build": "tsup",
     "typecheck": "tsc --noEmit",
+    "check:svelte": "svelte-check --tsconfig ./tsconfig.json",
     "test": "vitest run",
+    "test:coverage": "vitest run --coverage",
     "prepublishOnly": "npm run build"
   },
```

- [ ] **Step 4: Add the coverage package and configure thresholds**

Add `"@vitest/coverage-v8": "^2.1.9"` to `devDependencies`. In `vitest.config.mts`, add a
`coverage` block:
```ts
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';

export default defineConfig({
    plugins: [svelte({ hot: false }), svelteTesting()],
    test: {
        environment: 'jsdom',
        globals: true,
        coverage: {
            provider: 'v8',
            reporter: ['text'],
            thresholds: { lines: 95, functions: 95, branches: 90, statements: 95 },
            exclude: ['**/*.svelte', 'src/__tests__/**', 'src/index.ts', '**/*.config.*'],
        },
    },
});
```

- [ ] **Step 5: Install and verify the red state**

Run: `npm install`
Then: `npx tsc --noEmit`
Expected: FAILS — `src/createValiValid.ts` and `src/useValiValid.svelte.ts` still
`import { ValiValid } from 'vali-valid'`, which no longer exists on `vali-valid`'s main entry in
v4. This confirms the environment is wired to the real (local) v4 core and the old code is
correctly broken — the starting point for the rewrite.

- [ ] **Step 6: Commit**

```bash
git add package.json tsconfig.json vitest.config.mts
git commit -m "chore: point at vali-valid v4.3.0 (local), add svelte-check + coverage"
```

---

### Task 2: Shared types

**Files:**
- Create: `src/internal/types.ts`

**Interfaces:**
- Produces: `Shape`, `FormErrors<T>`, `FormCoreOptions<S>`, `FormSnapshot<T>`, `Unsubscribe`,
  `FormCore<T>` — every later task imports from this file.

- [ ] **Step 1: Write the file**

```ts
import type { ObjectSchema, ParseOptions, Schema } from 'vali-valid';

/** Local structural mirror of vali-valid's internal `Shape` type (not re-exported from the main
 * entry or `vali-valid/form`) — TS structural typing means this satisfies `FormController<S>`'s
 * real constraint without needing the actual type exported. */
export type Shape = Record<string, Schema<unknown, any>>;

/** Per-field error state: `undefined` = untouched/never validated, `null` = valid, `string[]` =
 * one or more error messages. */
export type FormErrors<T> = { [K in keyof T]?: string[] | null };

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
}

/** Everything a consumer (a Svelte store layer or a runes layer) needs to render a form, bundled
 * into one value so the whole thing can travel through a single store-contract `subscribe()`. */
export interface FormSnapshot<T> {
    form: T;
    errors: FormErrors<T>;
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
    destroy(): void;
}
```

- [ ] **Step 2: Verify it compiles in isolation**

Run: `npx tsc --noEmit src/internal/types.ts --strict --target esnext --module esnext --moduleResolution bundler --skipLibCheck`
Expected: PASS (no errors — this file has no runtime logic, just type declarations).

- [ ] **Step 3: Commit**

```bash
git add src/internal/types.ts
git commit -m "feat(internal): add shared Shape/FormErrors/FormCore types"
```

---

### Task 3: Pure helpers

**Files:**
- Create: `src/internal/helpers.ts`
- Test: `src/__tests__/internal/helpers.test.ts`

**Interfaces:**
- Consumes: `FormErrors<T>`, `Shape` from `./types` (Task 2).
- Produces: `deepClone`, `computeIsValid`, `toFullErrors`, `isStaleEpoch`, `incrementInFlight`,
  `decrementInFlight`, `withTimeout` — every one consumed by Task 4's `core.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, it, expect, vi } from 'vitest';
import {
    deepClone, computeIsValid, isStaleEpoch, incrementInFlight, decrementInFlight, withTimeout,
} from '../../internal/helpers';

describe('deepClone', () => {
    it('clones nested objects/arrays/dates without sharing references', () => {
        const original = { a: [1, { b: new Date('2026-01-01') }] };
        const clone = deepClone(original);
        expect(clone).toEqual(original);
        expect(clone).not.toBe(original);
        expect(clone.a).not.toBe(original.a);
        expect((clone.a[1] as any).b).not.toBe((original.a[1] as any).b);
    });

    it('returns primitives as-is', () => {
        expect(deepClone(5)).toBe(5);
        expect(deepClone(null)).toBe(null);
        expect(deepClone('x')).toBe('x');
    });
});

describe('computeIsValid', () => {
    it('is true for an empty errors object', () => {
        expect(computeIsValid({})).toBe(true);
    });

    it('is true when every field is null or undefined', () => {
        expect(computeIsValid({ a: null, b: undefined })).toBe(true);
    });

    it('is false when any field has a non-empty error array', () => {
        expect(computeIsValid({ a: null, b: ['required'] })).toBe(false);
    });

    it('is true when a field has an empty error array', () => {
        expect(computeIsValid({ a: [] })).toBe(true);
    });
});

describe('isStaleEpoch', () => {
    it('is false when both the global and per-field epoch still match', () => {
        const fieldEpoch = new Map([['email', 2]]);
        expect(isStaleEpoch({ current: 1 }, fieldEpoch, { field: 'email', epoch: 1, fieldEpoch: 2 })).toBe(false);
    });

    it('is true when the global epoch moved on', () => {
        const fieldEpoch = new Map([['email', 2]]);
        expect(isStaleEpoch({ current: 2 }, fieldEpoch, { field: 'email', epoch: 1, fieldEpoch: 2 })).toBe(true);
    });

    it('is true when the per-field epoch moved on without the global one changing', () => {
        const fieldEpoch = new Map([['email', 3]]);
        expect(isStaleEpoch({ current: 1 }, fieldEpoch, { field: 'email', epoch: 1, fieldEpoch: 2 })).toBe(true);
    });
});

describe('incrementInFlight / decrementInFlight', () => {
    it('increments from absent to 1, then again to 2', () => {
        const map = new Map<string, number>();
        incrementInFlight(map, 'a');
        expect(map.get('a')).toBe(1);
        incrementInFlight(map, 'a');
        expect(map.get('a')).toBe(2);
    });

    it('decrements and deletes the key once it reaches zero', () => {
        const map = new Map([['a', 1]]);
        decrementInFlight(map, 'a');
        expect(map.has('a')).toBe(false);
    });
});

describe('withTimeout', () => {
    it('resolves normally when the promise settles before the timeout', async () => {
        await expect(withTimeout(Promise.resolve('ok'), 50)).resolves.toBe('ok');
    });

    it('rejects once the timeout elapses before the promise settles', async () => {
        vi.useFakeTimers();
        const never = new Promise(() => {});
        const result = withTimeout(never, 10);
        const assertion = expect(result).rejects.toThrow('[ValiValid] Async timeout');
        await vi.advanceTimersByTimeAsync(10);
        await assertion;
        vi.useRealTimers();
    });

    it('returns the promise unchanged when ms <= 0', () => {
        const p = Promise.resolve('x');
        expect(withTimeout(p, 0)).toBe(p);
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/__tests__/internal/helpers.test.ts`
Expected: FAIL — `Cannot find module '../../internal/helpers'`.

- [ ] **Step 3: Write the implementation**

```ts
import type { FormController } from 'vali-valid/form';
import type { SafeParseResult } from 'vali-valid';
import type { FormErrors } from './types';

export function deepClone<V>(value: V): V {
    if (value === null || typeof value !== 'object') return value;
    if (value instanceof Date) return new Date((value as Date).getTime()) as unknown as V;
    if (Array.isArray(value)) return (value as unknown[]).map(deepClone) as unknown as V;
    const src = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    Object.keys(src).forEach((k) => { out[k] = deepClone(src[k]); });
    return out as V;
}

export function computeIsValid<T>(errs: FormErrors<T>): boolean {
    const vals = Object.values(errs as Record<string, unknown>);
    if (vals.length === 0) return true;
    return vals.every((e) => e === null || e === undefined || (Array.isArray(e) && e.length === 0));
}

/** Fills in every declared field with `null` (valid) — `FormController.flatten()` only reports
 * fields that actually failed, so a whole-form validation result needs this to produce the full
 * per-field map a form UI renders directly under each input. */
export function toFullErrors<T>(fc: FormController<any>, fieldNames: string[], result: SafeParseResult<unknown>): FormErrors<T> {
    const flat = fc.flatten(result);
    const out: FormErrors<T> = {};
    for (const name of fieldNames) {
        (out as Record<string, string[] | null>)[name] = flat[name] ?? null;
    }
    return out;
}

export interface EpochSnapshot {
    field: string;
    epoch: number;
    fieldEpoch: number;
}

/** True when a field-async result's epoch no longer matches the current one — a newer call on
 * the same field (or a form-wide reset/validate) has already superseded it. */
export function isStaleEpoch(epochRef: { current: number }, fieldEpochRef: Map<string, number>, snapshot: EpochSnapshot): boolean {
    return epochRef.current !== snapshot.epoch || (fieldEpochRef.get(snapshot.field) ?? 0) !== snapshot.fieldEpoch;
}

/** Increments `map`'s counter for `key` (creating it at 1 if absent). */
export function incrementInFlight(map: Map<string, number>, key: string): void {
    map.set(key, (map.get(key) ?? 0) + 1);
}

/** Decrements `map`'s counter for `key`, deleting the entry once it reaches zero. */
export function decrementInFlight(map: Map<string, number>, key: string): void {
    const remaining = (map.get(key) ?? 1) - 1;
    if (remaining <= 0) map.delete(key);
    else map.set(key, remaining);
}

export function withTimeout<R>(p: Promise<R>, ms: number): Promise<R> {
    if (ms <= 0) return p;
    let timerId: ReturnType<typeof setTimeout>;
    const timeout = new Promise<R>((_, reject) => {
        timerId = setTimeout(() => reject(new Error('[ValiValid] Async timeout')), ms);
    });
    return Promise.race([
        p.then((v) => { clearTimeout(timerId!); return v; }, (e) => { clearTimeout(timerId!); throw e; }),
        timeout,
    ]);
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/__tests__/internal/helpers.test.ts`
Expected: PASS (14 tests).

- [ ] **Step 5: Commit**

```bash
git add src/internal/helpers.ts src/__tests__/internal/helpers.test.ts
git commit -m "feat(internal): add pure helpers (deepClone, computeIsValid, epoch staleness, withTimeout)"
```

---

### Task 4: The framework-agnostic core

**Files:**
- Create: `src/internal/core.ts`
- Test: `src/__tests__/internal/core.test.ts`

**Interfaces:**
- Consumes: `FormCore`, `FormCoreOptions`, `FormSnapshot`, `Shape`, `Unsubscribe` (Task 2);
  `deepClone`, `computeIsValid`, `toFullErrors`, `isStaleEpoch`, `incrementInFlight`,
  `decrementInFlight`, `withTimeout` (Task 3).
- Produces: `createFormCore<S extends Shape, T extends Record<string, any>>(options: FormCoreOptions<S>): FormCore<T>`
  — the only export both public adapters (Tasks 5 and 6) depend on.

This is the single place all validation/debounce/epoch logic lives — ported from the "closure +
plain variables" style already used by this repo's OWN v3-era `createValiValid.ts` (no React/Vue
hooks involved anywhere in this codebase), retargeted at `FormController` instead of the removed
`ValiValid` engine, with the same epoch/fieldEpoch/debounceTimers/asyncInFlight design `vali-valid-react`'s
rewrite already validated against the same FormController.

- [ ] **Step 1: Write the failing tests**

```ts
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
        const schema = vv.object({
            a: vv.string().refine(async (v) => { await new Promise((r) => setTimeout(r, 20)); return v !== 'bad'; }, 'bad a'),
            b: vv.string().refine(async (v) => { await new Promise((r) => setTimeout(r, 20)); return v !== 'bad'; }, 'bad b'),
        });
        const core = createFormCore({ schema, initial: { a: '', b: '' }, debounceMs: 0 });
        core.handleChange('a', 'bad');
        await new Promise((r) => setTimeout(r, 5));
        core.handleChange('b', 'bad'); // must NOT cancel field a's in-flight work
        await new Promise((r) => setTimeout(r, 40));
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
        await Promise.resolve();
        await Promise.resolve();
        expect(core.getSnapshot().errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        core.destroy();
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/__tests__/internal/core.test.ts`
Expected: FAIL — `Cannot find module '../../internal/core'`.

- [ ] **Step 3: Write the implementation**

```ts
import { FormController } from 'vali-valid/form';
import type { ParseOptions } from 'vali-valid';
import type { FormCore, FormCoreOptions, FormErrors, FormSnapshot, Shape, Unsubscribe } from './types';
import {
    computeIsValid, decrementInFlight, deepClone, incrementInFlight, isStaleEpoch, toFullErrors, withTimeout,
} from './helpers';

export function createFormCore<S extends Shape, T extends Record<string, any>>(
    options: FormCoreOptions<S>
): FormCore<T> {
    const {
        schema, initial, validateOnBlur = false, validateOnSubmit = false, debounceMs = 0,
        criteriaMode = 'all', locale, validateOnMount = false, asyncTimeout = 10_000,
    } = options;

    const parseOptions: ParseOptions = { criteriaMode, locale };
    const fc = new FormController(schema);
    const fieldNames = Object.keys(schema.shape);
    const fieldSchemas = schema.shape;
    const schemaHasAsync = schema._hasAsync;

    const originalInitial = deepClone(initial) as T;
    let dirtyBase: T = deepClone(originalInitial);

    let snapshot: FormSnapshot<T> = {
        form: deepClone(originalInitial),
        errors: {},
        isValid: true,
        isValidating: false,
        isSubmitted: false,
        isSubmitting: false,
        submitCount: 0,
        touchedFields: new Set(),
        dirtyFields: new Set(),
    };

    const listeners = new Set<(s: FormSnapshot<T>) => void>();

    /** Every patch recomputes `isValid` from `errors` — there is no path that sets `isValid`
     * directly, so it can never drift out of sync the way a manually-maintained flag could. */
    function patch(partial: Partial<Omit<FormSnapshot<T>, 'isValid'>>): void {
        const merged: FormSnapshot<T> = { ...snapshot, ...partial, isValid: snapshot.isValid };
        merged.isValid = computeIsValid(merged.errors);
        snapshot = merged;
        listeners.forEach((run) => run(snapshot));
    }

    function subscribe(run: (s: FormSnapshot<T>) => void): Unsubscribe {
        listeners.add(run);
        run(snapshot); // Svelte's store contract requires an immediate synchronous call
        return () => listeners.delete(run);
    }

    function getSnapshot(): FormSnapshot<T> {
        return snapshot;
    }

    // --- async field validation machinery: epoch/debounce, ported from this repo's own v3-era
    // closure-based createValiValid.ts, retargeted at FormController ---
    let epoch = 0;
    const fieldEpoch = new Map<string, number>();
    const debounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const asyncInFlight = new Map<string, number>();

    function checkIsValidating(): void {
        if (debounceTimers.size === 0 && asyncInFlight.size === 0 && snapshot.isValidating) {
            patch({ isValidating: false });
        }
    }

    function cancelFieldAsync(field: string): void {
        const existing = debounceTimers.get(field);
        if (existing) { clearTimeout(existing); debounceTimers.delete(field); }
        asyncInFlight.delete(field);
        fieldEpoch.set(field, (fieldEpoch.get(field) ?? 0) + 1);
        checkIsValidating();
    }

    function cancelAllAsync(): void {
        debounceTimers.forEach((t) => clearTimeout(t));
        debounceTimers.clear();
        asyncInFlight.clear();
    }

    function hasAsyncRules(field: string): boolean {
        const fieldSchema = fieldSchemas[field];
        return fieldSchema ? fieldSchema._hasAsync : false;
    }

    function setFieldError(field: string, error: string[] | null): void {
        patch({ errors: { ...snapshot.errors, [field]: error } as FormErrors<T> });
    }

    /** Bumps THIS field's own epoch on every call — not the global one — so a newer call for
     * field A supersedes an older in-flight call for field A without also invalidating any OTHER
     * field's unrelated in-flight work. The global epoch is reserved for whole-form invalidation
     * (`validate()`/`reset()`). */
    function scheduleAsyncField(field: string, value: unknown, delayMs: number): void {
        const existing = debounceTimers.get(field);
        if (existing) clearTimeout(existing);
        if (!snapshot.isValidating) patch({ isValidating: true });
        const myFieldEpoch = (fieldEpoch.get(field) ?? 0) + 1;
        fieldEpoch.set(field, myFieldEpoch);
        const myEpoch = epoch;

        const timer = setTimeout(async () => {
            debounceTimers.delete(field);
            incrementInFlight(asyncInFlight, field);
            try {
                // Reads snapshot.form at SETTLE time, not schedule time — a sibling field edited
                // during this field's debounce window must not validate against stale data.
                const error = await withTimeout(
                    fc.validateFieldAsync(field as keyof S, value, snapshot.form, parseOptions),
                    asyncTimeout
                );
                if (!isStaleEpoch({ current: epoch }, fieldEpoch, { field, epoch: myEpoch, fieldEpoch: myFieldEpoch })) {
                    setFieldError(field, error);
                }
            } catch {
                // leave existing error — "network hiccup keeps the last known-good error" contract
            } finally {
                decrementInFlight(asyncInFlight, field);
                checkIsValidating();
            }
        }, delayMs);

        debounceTimers.set(field, timer);
    }

    function revalidateWatchers(field: string): void {
        fc.watchersOf(field).forEach((wf) => {
            const value = (snapshot.form as Record<string, unknown>)[wf];
            if (!schemaHasAsync) {
                setFieldError(wf, fc.validateField(wf as keyof S, value, snapshot.form, parseOptions));
            } else {
                scheduleAsyncField(wf, value, hasAsyncRules(wf) ? debounceMs : 0);
            }
        });
    }

    /** `_hasAsync` on an `ObjectSchema` is schema-wide — true the moment ANY field has an async
     * rule. `schema.safeParse()` (what `FormController.validateField()` calls) throws once that
     * flag is set, regardless of which field is being checked — so once a schema is async-tainted,
     * every field's check routes through `scheduleAsyncField`, with `delayMs: 0` for fields with
     * no OWN async rule so they still resolve immediately (no artificial lag). */
    function runFieldValidation(field: string, value: unknown): void {
        if (!schemaHasAsync) {
            setFieldError(field, fc.validateField(field as keyof S, value, snapshot.form, parseOptions));
        } else {
            scheduleAsyncField(field, value, hasAsyncRules(field) ? debounceMs : 0);
        }
        revalidateWatchers(field);
    }

    function handleChange<K extends keyof T>(field: K, value: T[K]): void {
        const nextForm = { ...snapshot.form, [field]: value };
        const nextDirty = new Set(snapshot.dirtyFields);
        if (value !== dirtyBase[field]) nextDirty.add(field); else nextDirty.delete(field);
        patch({ form: nextForm, dirtyFields: nextDirty });
        const skipValidation = validateOnBlur || (validateOnSubmit && !snapshot.isSubmitted);
        if (!skipValidation) runFieldValidation(String(field), value);
    }

    function handleBlur(field: keyof T): void {
        const nextTouched = new Set(snapshot.touchedFields);
        nextTouched.add(field);
        patch({ touchedFields: nextTouched });
        const shouldValidate = validateOnBlur || (validateOnSubmit && snapshot.isSubmitted);
        if (shouldValidate) runFieldValidation(String(field), snapshot.form[field]);
    }

    async function validate(): Promise<FormErrors<T>> {
        cancelAllAsync();
        epoch += 1;
        const myEpoch = epoch;
        patch({ isValidating: true });
        try {
            const result = await fc.validateAllAsync(snapshot.form, parseOptions);
            const allErrors = toFullErrors<T>(fc, fieldNames, result);
            if (epoch === myEpoch) patch({ errors: allErrors });
            return allErrors;
        } finally {
            if (epoch === myEpoch) patch({ isValidating: false });
        }
    }

    function reset(newInitial?: Partial<T>): void {
        const next = (newInitial ? { ...deepClone(originalInitial), ...newInitial } : deepClone(originalInitial)) as T;
        dirtyBase = next;
        cancelAllAsync();
        epoch += 1;
        patch({
            form: next, errors: {}, isValidating: false, isSubmitted: false,
            isSubmitting: false, submitCount: 0, touchedFields: new Set(), dirtyFields: new Set(),
        });
    }

    let isSubmittingFlag = false;
    function handleSubmit(onSubmit: (form: T) => void | Promise<void>): (e?: Event) => Promise<void> {
        return async (e?: Event) => {
            e?.preventDefault?.();
            if (isSubmittingFlag) return;
            isSubmittingFlag = true;
            patch({ isSubmitting: true, isSubmitted: true, submitCount: snapshot.submitCount + 1 });
            try {
                // Captured BEFORE validate()'s await — onSubmit must receive exactly what was
                // validated, not whatever the form holds by the time the await resolves.
                const formSnapshot = snapshot.form;
                const allErrors = await validate();
                if (computeIsValid(allErrors)) await onSubmit(formSnapshot);
            } finally {
                isSubmittingFlag = false;
                patch({ isSubmitting: false });
            }
        };
    }

    function setServerErrors(serverErrors: Partial<FormErrors<T>>): void {
        patch({ errors: { ...snapshot.errors, ...serverErrors } });
    }

    function setValues(values: Partial<T>): void {
        const nextForm = { ...snapshot.form, ...values };
        const nextDirty = new Set(snapshot.dirtyFields);
        Object.keys(values).forEach((k) => {
            const key = k as keyof T;
            if (values[key] !== dirtyBase[key]) nextDirty.add(key); else nextDirty.delete(key);
        });
        patch({ form: nextForm, dirtyFields: nextDirty });
        const skipValidation = validateOnBlur || (validateOnSubmit && !snapshot.isSubmitted);
        if (!skipValidation) {
            Object.keys(values).forEach((k) => runFieldValidation(k, values[k as keyof T]));
        }
    }

    /** Returns the field's current error unchanged (not cleared) when the async validator rejects
     * or times out — same "network hiccup keeps the last known-good error" contract the debounced
     * path has, so a manual `trigger()` call doesn't surface an unhandled rejection where every
     * other validation path here deliberately swallows the identical failure. */
    async function trigger(field?: keyof T): Promise<FormErrors<T>> {
        if (field === undefined) return validate();
        const fieldKey = String(field);
        cancelFieldAsync(fieldKey);
        revalidateWatchers(fieldKey);
        const value = snapshot.form[field];
        if (!schemaHasAsync) {
            setFieldError(fieldKey, fc.validateField(field as keyof S, value, snapshot.form, parseOptions));
            return snapshot.errors;
        }
        const validateNow = () => fc.validateFieldAsync(field as keyof S, value, snapshot.form, parseOptions);
        const run = hasAsyncRules(fieldKey) ? () => withTimeout(validateNow(), asyncTimeout) : validateNow;
        patch({ isValidating: true });
        try {
            setFieldError(fieldKey, await run());
            return snapshot.errors;
        } catch {
            return snapshot.errors;
        } finally {
            patch({ isValidating: false });
        }
    }

    function clearErrors(field?: keyof T): void {
        if (field !== undefined) setFieldError(String(field), null);
        else patch({ errors: {} });
    }

    function getValues(): T {
        return deepClone(snapshot.form);
    }

    function destroy(): void {
        epoch += 1; // invalidate any in-flight async so it never writes to a destroyed core
        cancelAllAsync();
        if (snapshot.isValidating) patch({ isValidating: false });
        listeners.clear();
    }

    if (validateOnMount) {
        const mountEpoch = epoch;
        Promise.resolve().then(() => { if (epoch === mountEpoch) validate(); });
    }

    return {
        getSnapshot, subscribe, handleChange, handleBlur, validate, reset, handleSubmit,
        setServerErrors, setValues, trigger, clearErrors, getValues, destroy,
    };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/__tests__/internal/core.test.ts`
Expected: PASS (18 tests). If the "editing field A does not invalidate field B" test is flaky,
increase its waits (e.g. 20ms→30ms, 40ms→60ms) — matches the margin `vali-valid-react` needed for
the equivalent test.

- [ ] **Step 5: Commit**

```bash
git add src/internal/core.ts src/__tests__/internal/core.test.ts
git commit -m "feat(internal): add createFormCore — FormController + debounce/epoch, Svelte-store-shaped"
```

---

### Task 5: `createValiValid` (Svelte 4 stores)

**Files:**
- Modify: `src/createValiValid.ts` (full rewrite)
- Modify: `src/__tests__/createValiValid.test.ts` (full rewrite)

**Interfaces:**
- Consumes: `createFormCore` (Task 4); `Shape`, `FormErrors` (Task 2).
- Produces: `createValiValid<S extends Shape>(options: CreateValiValidOptions<S>): CreateValiValidReturn<ObjectSchema<S>['_output']>`,
  exported from `src/createValiValid.ts` and re-exported from `src/index.ts` (Task 8).

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, it, expect, vi } from 'vitest';
import { get } from 'svelte/store';
import { createValiValid } from '../createValiValid';
import { vv } from 'vali-valid';

const loginSchema = vv.object({
    email: vv.string().required().email(),
    name: vv.string().required().minLength(3),
});

describe('createValiValid', () => {
    it('initializes stores with the initial values and no errors', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        expect(get(f.form)).toEqual({ email: '', name: '' });
        expect(get(f.errors)).toEqual({});
        expect(get(f.isValid)).toBe(true);
        f.destroy();
    });

    it('handleChange updates the form store and validates', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        f.handleChange('email', 'bad');
        expect(get(f.form).email).toBe('bad');
        expect(get(f.errors).email).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(get(f.isValid)).toBe(false);
        f.destroy();
    });

    it('handleBlur marks a field touched', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        f.handleBlur('email');
        expect(get(f.touchedFields).has('email')).toBe(true);
        f.destroy();
    });

    it('validate() resolves full per-field errors and updates the errors store', async () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        const errors = await f.validate();
        expect(errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(get(f.errors).email).toEqual(expect.arrayContaining([expect.any(String)]));
        f.destroy();
    });

    it('reset() restores initial values and clears stores', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        f.handleChange('email', 'x@x.com');
        f.reset();
        expect(get(f.form)).toEqual({ email: '', name: '' });
        expect(get(f.errors)).toEqual({});
        f.destroy();
    });

    it('handleSubmit calls onSubmit only when the form is valid', async () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        const onSubmit = vi.fn();
        await f.handleSubmit(onSubmit)();
        expect(onSubmit).toHaveBeenCalledWith({ email: 'a@a.com', name: 'abc' });
        expect(get(f.isSubmitted)).toBe(true);
        expect(get(f.submitCount)).toBe(1);
        f.destroy();
    });

    it('setServerErrors merges into the errors store', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        f.setServerErrors({ email: ['taken'] });
        expect(get(f.errors).email).toEqual(['taken']);
        f.destroy();
    });

    it('setValues patches multiple fields and validates them', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        f.setValues({ email: 'x@x.com', name: 'abc' });
        expect(get(f.form)).toEqual({ email: 'x@x.com', name: 'abc' });
        expect(get(f.isValid)).toBe(true);
        f.destroy();
    });

    it('trigger(field) validates one field and returns the updated errors', async () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'bad', name: 'abc' } });
        const errors = await f.trigger('email');
        expect(errors.email).toEqual(expect.arrayContaining([expect.any(String)]));
        f.destroy();
    });

    it('clearErrors() clears the errors store', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'bad', name: 'abc' } });
        f.handleChange('email', 'bad');
        f.clearErrors();
        expect(get(f.errors)).toEqual({});
        f.destroy();
    });

    it('getValues() returns a deep clone of the current form', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: 'a@a.com', name: 'abc' } });
        const values = f.getValues();
        values.email = 'mutated';
        expect(get(f.form).email).toBe('a@a.com');
        f.destroy();
    });

    it('destroy() can be called manually outside a component lifecycle without throwing', () => {
        const f = createValiValid({ schema: loginSchema, initial: { email: '', name: '' } });
        expect(() => f.destroy()).not.toThrow();
    });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/__tests__/createValiValid.test.ts`
Expected: FAIL — the current `createValiValid.ts` still imports the removed v3 `ValiValid` and
its `CreateValiValidOptions` shape (`validations: FieldValidationConfig<T>[]`) doesn't accept
`schema`.

- [ ] **Step 3: Write the implementation**

```ts
import { writable, type Readable, type Writable } from 'svelte/store';
import { onDestroy } from 'svelte';
import type { ObjectSchema } from 'vali-valid';
import { createFormCore } from './internal/core';
import type { FormErrors, FormCoreOptions, Shape } from './internal/types';

export interface CreateValiValidOptions<S extends Shape> extends FormCoreOptions<S> {}

export interface CreateValiValidReturn<T extends Record<string, any>> {
    form: Writable<T>;
    errors: Writable<FormErrors<T>>;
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
        form, errors, isValid, isValidating, isSubmitted, isSubmitting, submitCount, touchedFields, dirtyFields,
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
        destroy,
    };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/__tests__/createValiValid.test.ts`
Expected: PASS (12 tests).

- [ ] **Step 5: Commit**

```bash
git add src/createValiValid.ts src/__tests__/createValiValid.test.ts
git commit -m "feat: rewrite createValiValid for vali-valid v4 — schema-first, core-backed"
```

---

### Task 6: `useValiValid` (Svelte 5 runes)

**Files:**
- Modify: `src/useValiValid.svelte.ts` (full rewrite)
- Modify: `src/__tests__/TestForm.svelte` (full rewrite)
- Modify: `src/__tests__/useValiValid.svelte.test.ts` (full rewrite)

**Interfaces:**
- Consumes: `createFormCore` (Task 4); `Shape`, `FormErrors` (Task 2).
- Produces: `useValiValid<S extends Shape>(options: UseValiValidOptions<S>): UseValiValidReturn<ObjectSchema<S>['_output']>`,
  exported from `src/useValiValid.svelte.ts`, re-exported (types only) from `src/index.ts` (Task 8).

- [ ] **Step 1: Write the failing test component**

```svelte
<script lang="ts">
    import { useValiValid } from '../useValiValid.svelte.ts';
    import type { UseValiValidOptions } from '../useValiValid.svelte.ts';

    let { options, onSubmit = () => {} }: { options: UseValiValidOptions<any>, onSubmit?: (v: any) => void } = $props();

    const form = useValiValid(options);

    let nameInput: string = $state('');
    let emailInput: string = $state('');
    let triggerResult: any = $state(undefined);
</script>

<div>
    <span data-testid="isValid">{form.isValid}</span>
    <span data-testid="errors">{JSON.stringify(form.errors)}</span>
    <span data-testid="submitCount">{form.submitCount}</span>
    <span data-testid="isValidating">{form.isValidating}</span>
    <span data-testid="isSubmitted">{form.isSubmitted}</span>
    <span data-testid="getValues">{JSON.stringify(form.getValues())}</span>
    <span data-testid="triggerResult">{JSON.stringify(triggerResult)}</span>

    <button data-testid="validate" onclick={() => form.validate()}>validate</button>
    <button data-testid="reset" onclick={() => form.reset()}>reset</button>
    <button data-testid="submit" onclick={() => form.handleSubmit(onSubmit)()}>submit</button>

    <input data-testid="name-input" bind:value={nameInput} />
    <button data-testid="handleChange-name" onclick={() => form.handleChange('name', nameInput)}>handleChange name</button>

    <input data-testid="email-input" bind:value={emailInput} />
    <button data-testid="handleChange-email" onclick={() => form.handleChange('email', emailInput)}>handleChange email</button>

    <button data-testid="trigger-name" onclick={async () => { triggerResult = await form.trigger('name'); }}>trigger name</button>

    <button data-testid="clearErrors-all" onclick={() => form.clearErrors()}>clearErrors all</button>
</div>
```

```ts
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run src/__tests__/useValiValid.svelte.test.ts`
Expected: FAIL — the current `useValiValid.svelte.ts` imports the removed v3 `ValiValid`.

- [ ] **Step 3: Write the implementation**

```ts
// @ts-nocheck — this file uses Svelte 5 rune syntax ($state, $effect), which plain `tsc` cannot
// parse. Type-checked instead by `svelte-check` (see package.json's `check:svelte` script).
import type { ObjectSchema } from 'vali-valid';
import { createFormCore } from './internal/core';
import type { FormCoreOptions, FormErrors, Shape } from './internal/types';

export interface UseValiValidOptions<S extends Shape> extends FormCoreOptions<S> {}

export interface UseValiValidReturn<T extends Record<string, any>> {
    readonly form: T;
    readonly errors: FormErrors<T>;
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
        destroy: core.destroy,
    };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npx vitest run src/__tests__/useValiValid.svelte.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Verify `svelte-check` is clean on this file**

Run: `npx svelte-check --tsconfig ./tsconfig.json`
Expected: 0 errors on `src/useValiValid.svelte.ts` and `src/__tests__/TestForm.svelte` (this is
the first time either file has ever been type-checked — fix any real type error `svelte-check`
surfaces before moving on, since none existed before this task to compare against).

- [ ] **Step 6: Commit**

```bash
git add src/useValiValid.svelte.ts src/__tests__/TestForm.svelte src/__tests__/useValiValid.svelte.test.ts
git commit -m "feat: rewrite useValiValid (Svelte 5 runes) for vali-valid v4 — schema-first, core-backed

Also the first time this file is type-checked at all — svelte-check now covers it instead of
@ts-nocheck + a tsconfig.json exclusion."
```

---

### Task 7: Ghost-project stress suite

**Files:**
- Create: `src/__tests__/ghost-project/schema.ghost.ts`
- Create: `src/__tests__/ghost-project/ghost-project.test.ts`

**Interfaces:**
- Consumes: `createValiValid` (Task 5), `useValiValid` + a `TestForm`-style mount (Task 6).
- Produces: nothing consumed by later tasks — a standalone stress suite exercising both adapters
  against one realistic schema.

- [ ] **Step 1: Write the shared stress schema**

```ts
import { vv } from 'vali-valid';

export function makeGhostSchema(takenEmails: string[] = [], delayMs = 5) {
    return vv.object({
        fullName: vv.string().required().minLength(2),
        email: vv.string().required().email().refine(async (v) => {
            await new Promise((r) => setTimeout(r, delayMs));
            return !takenEmails.includes(v);
        }, 'Email already taken'),
        age: vv.number().int().greaterThanOrEqual(18),
        country: vv.string().required(),
        state: vv.string().when('country', { is: 'US', then: vv.string().required() }),
        department: vv.enum(['engineering', 'sales', 'hr'] as const),
        manager: vv.string().when('department', { is: 'engineering', then: vv.string().required() }),
        startDate: vv.date(),
        salary: vv.number().greaterThanOrEqual(0),
        isRemote: vv.boolean(),
        skills: vv.array(vv.string()).arrayMinLength(1),
        emergencyContacts: vv.record(vv.string(), vv.string()),
        notes: vv.string().optional(),
    });
}

export function makeGhostInitial(overrides: Record<string, unknown> = {}) {
    return {
        fullName: '', email: '', age: 18, country: '', state: '', department: 'engineering',
        manager: '', startDate: new Date('2026-01-01'), salary: 0, isRemote: false,
        skills: [], emergencyContacts: {}, notes: '',
        ...overrides,
    };
}
```

- [ ] **Step 2: Write the stress tests**

```ts
import { describe, it, expect } from 'vitest';
import { get } from 'svelte/store';
import { render, fireEvent } from '@testing-library/svelte';
import { createValiValid } from '../../createValiValid';
import { makeGhostSchema, makeGhostInitial } from './schema.ghost';
import StressForm from './StressForm.svelte';

describe('ghost project — createValiValid (stores)', () => {
    it('mass sequential field changes leave the right fields valid/invalid', () => {
        const f = createValiValid({ schema: makeGhostSchema(), initial: makeGhostInitial() });
        f.handleChange('fullName', 'Jane Doe');
        f.handleChange('age', 17);
        f.handleChange('country', 'US');
        expect(get(f.errors).fullName).toBeNull();
        expect(get(f.errors).age).toEqual(expect.arrayContaining([expect.any(String)]));
        expect(get(f.errors).state).toEqual(expect.arrayContaining([expect.any(String)]));
        f.destroy();
    });

    it('20 rapid same-field changes settle on the last value with no stale overwrite', async () => {
        const f = createValiValid({ schema: makeGhostSchema(['taken@test.com'], 5), initial: makeGhostInitial(), debounceMs: 10 });
        for (let i = 0; i < 20; i++) f.handleChange('email', `user${i}@test.com`);
        f.handleChange('email', 'final@test.com');
        await new Promise((r) => setTimeout(r, 60));
        expect(get(f.form).email).toBe('final@test.com');
        expect(get(f.errors).email).toBeNull();
        f.destroy();
    });

    it('reset during an in-flight async validation leaves no stale write after reset', async () => {
        const f = createValiValid({ schema: makeGhostSchema(['taken@test.com'], 30), initial: makeGhostInitial(), debounceMs: 0 });
        f.handleChange('email', 'taken@test.com');
        f.reset();
        await new Promise((r) => setTimeout(r, 60));
        expect(get(f.errors).email).toBeUndefined();
        f.destroy();
    });

    it('100 concurrent instances validate independently with no shared state leakage', async () => {
        const instances = Array.from({ length: 100 }, () =>
            createValiValid({ schema: makeGhostSchema(), initial: makeGhostInitial({ fullName: 'ok', age: 25, country: 'PE', department: 'sales', skills: ['a'] }) })
        );
        const results = await Promise.all(instances.map((f) => f.validate()));
        results.forEach((errors) => expect(errors.fullName).toBeNull());
        instances.forEach((f) => f.destroy());
    });
});

describe('ghost project — useValiValid (runes)', () => {
    it('happy-path signup: valid data submits successfully', async () => {
        const onSubmit = vi.fn();
        const { getByTestId } = render(StressForm, {
            options: {
                schema: makeGhostSchema(), initial: makeGhostInitial({
                    fullName: 'Jane Doe', age: 25, country: 'PE', department: 'sales', skills: ['a'],
                    emergencyContacts: { mom: '555-1234' },
                }),
            },
            onSubmit,
        });
        await fireEvent.click(getByTestId('submit'));
        await new Promise((r) => setTimeout(r, 10));
        expect(onSubmit).toHaveBeenCalled();
    });
});
```

- [ ] **Step 3: Write `StressForm.svelte`** (mirrors `TestForm.svelte` from Task 6, mounting
  `useValiValid` against the ghost schema)

```svelte
<script lang="ts">
    import { useValiValid } from '../../useValiValid.svelte.ts';

    let { options, onSubmit = () => {} }: { options: any, onSubmit?: (v: any) => void } = $props();
    const form = useValiValid(options);
</script>

<div>
    <span data-testid="isValid">{form.isValid}</span>
    <button data-testid="submit" onclick={() => form.handleSubmit(onSubmit)()}>submit</button>
</div>
```

- [ ] **Step 4: Run and verify all pass**

Run: `npx vitest run src/__tests__/ghost-project/ghost-project.test.ts`
Expected: PASS (6 tests). If the "20 rapid changes" or "reset during in-flight" tests are flaky,
widen their `setTimeout` margins first (same tuning note as Task 4).

- [ ] **Step 5: Commit**

```bash
git add src/__tests__/ghost-project/
git commit -m "test: ghost-project stress suite — 13-field schema against both adapters"
```

---

### Task 8: Package metadata — version, CHANGELOG, README, release checklist

**Files:**
- Modify: `package.json`
- Create: `CHANGELOG.md`
- Modify: `README.md` (full rewrite)
- Create: `docs/RELEASE_CHECKLIST.md`
- Modify: `src/index.ts`

**Interfaces:**
- Consumes: final public shapes from Tasks 5 and 6.
- Produces: nothing — this is the last content task before the final gate (Task 9).

- [ ] **Step 1: Bump the version**

In `package.json`:
```diff
-  "version": "1.0.2",
+  "version": "2.0.0",
```

- [ ] **Step 2: Update `src/index.ts` to re-export both adapters' final types**

```ts
export { createValiValid } from './createValiValid';
export type { CreateValiValidOptions, CreateValiValidReturn } from './createValiValid';

// Svelte 5 runes adapter — import from 'vali-valid-svelte/svelte5'
// Requires a Svelte-aware bundler (SvelteKit, Vite + @sveltejs/vite-plugin-svelte)
export type { UseValiValidOptions, UseValiValidReturn } from './useValiValid.svelte';
```
(No change needed here if the exported names already match Tasks 5/6 exactly — verify, don't
duplicate work if so.)

- [ ] **Step 3: Write `CHANGELOG.md`**

```markdown
# Changelog

All notable changes to vali-valid-svelte are documented here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)

## [2.0.0] — 2026-10-21

### Breaking
- `createValiValid` (Svelte 4 stores) and `useValiValid` (Svelte 5 runes) — full rewrite on top
  of `vali-valid` v4's schema-first `FormController`, replacing the removed v3 engine
  (`ValiValid`/`FieldValidationConfig`). Breaking change vs. the previous `1.0.2` release (which
  targeted `vali-valid@^3.1.0`):
  - `initial` + `validations: FieldValidationConfig<T>[]` → `schema: ObjectSchema<S>` + `initial`.
  - No automatic per-field value sanitization — `form`/`$state` always hold the raw value passed
    to `handleChange`/`setValues`.
  - Dynamic rule mutation (`addFieldValidation`/`removeFieldValidation`/`setFieldValidations`/
    `clearFieldValidations`) is gone — use `.when()` on the schema for conditional validation.
  - Adds `criteriaMode`/`locale` options, forwarded to `FormController` (v4.3.0+).
  - Adds `isSubmitting` to both adapters' return value (new, was not present in the v3-era API).

### Added
- Both adapters now share one framework-agnostic internal core (`src/internal/core.ts`) — no
  Svelte imports, wraps `FormController` plus debounce/epoch-staleness/submission-lifecycle, and
  exposes Svelte's own store contract (`subscribe(run)`) over a single combined snapshot.
- `useValiValid.svelte.ts` is now type-checked by `svelte-check` — previously excluded from
  `tsconfig.json` entirely and marked `@ts-nocheck`.

### Notes
- `peerDependencies.vali-valid` requires `>=4.3.0`.
- Not yet published — this release lives on `release/2.0.0`, merged locally to `main`, pending
  the publish PR.
```

- [ ] **Step 4: Rewrite `README.md`**

Read the current `README.md` in full first — it documents the removed v3 API end-to-end
(`validations: [...]`, dynamic rules, etc.) for both `createValiValid` and `useValiValid`.
Rewrite every example against the real v4 API demonstrated in Tasks 5/6 (schema-first, `.when()`
instead of dynamic rules, `isSubmitting` added), following the exact structure
`vali-valid-react`'s README used for the equivalent rewrite: Quick start → async validation →
`.when()` conditional validation → i18n → `criteriaMode` → server-side errors → options table →
return-value table, once per adapter (stores, then runes). Before committing, write a throwaway
`.svelte`/`.ts` file exercising every code example from the new README and run it through
`svelte-check`/`vitest` to confirm each one actually compiles and runs — same verification
discipline used for `vali-valid-react`'s README rewrite — then delete the throwaway file. Update
the `Requirements` table to `vali-valid: 4.3.0` (was `3.1.0`).

- [ ] **Step 5: Write `docs/RELEASE_CHECKLIST.md`**

```markdown
# Release checklist — vali-valid-svelte

Internal checklist for publishing this package. Not user-facing — see `README.md`/`CHANGELOG.md`
for that.

## Order matters: core first, then this adapter

`vali-valid-svelte` depends on `vali-valid` (peer dependency). Publish `vali-valid` to npm first,
then this package.

## Steps

- [ ] Confirm `vali-valid`'s own release checklist is done and the version is live on npm
      (check `npm view vali-valid version`).
- [ ] Swap the local dev pin for a real semver range:
      ```diff
      - "vali-valid": "file:../Vali-Valid",
      + "vali-valid": "^4.3.0",
      ```
      (`devDependencies` only — `peerDependencies.vali-valid` already uses a real range.)
- [ ] `npm install`.
- [ ] Re-run the full gate against the real package: `npm run typecheck && npm run check:svelte && npm run test:coverage && npm run build`.
- [ ] `npm publish`.
- [ ] Revert the `devDependencies` pin back to `file:../Vali-Valid` for local development, commit.
```

- [ ] **Step 6: Commit**

```bash
git add package.json src/index.ts CHANGELOG.md README.md docs/RELEASE_CHECKLIST.md
git commit -m "chore(release): v2.0.0 — CHANGELOG, README rewrite, release checklist"
```

---

### Task 9: Final gate, review, and local merge to `main`

**Files:** none (verification + review only)

**Interfaces:** none — this task consumes everything built in Tasks 1–8 and produces no new code.

- [ ] **Step 1: Full gate**

```bash
npm run typecheck
npm run check:svelte
npm run test:coverage
npm run build
```
Expected: all four PASS. Coverage ≥95%/95%/90%/95% (lines/functions/branches/statements).

- [ ] **Step 2: Dispatch `typescript-reviewer` and `silent-failure-hunter` in parallel**

Brief each on: `src/internal/core.ts` (the epoch/debounce/staleness logic — the exact area where
`vali-valid-react`'s equivalent rewrite found 6 real bugs during review), `src/createValiValid.ts`,
`src/useValiValid.svelte.ts`. Ask `silent-failure-hunter` specifically to check: does `trigger()`
leave the existing error untouched on rejection (same as the debounced path)? Does `handleSubmit`
submit the pre-validate snapshot, not whatever the form holds after the `await`? Does editing one
field ever invalidate a DIFFERENT field's own in-flight async work (the global-vs-per-field epoch
bug `vali-valid-react` had)? Does `isValid` ever go stale after a per-field (not whole-form)
validation?

- [ ] **Step 3: Apply every finding, re-test**

For each finding: fix it, add a regression test in the file closest to where the bug lives
(`core.test.ts` for core-logic findings, the adapter's own test file for adapter-specific
findings), re-run the full gate from Step 1 until green.

- [ ] **Step 4: Merge to `main` locally — no push**

```bash
git checkout main
git merge --ff-only release/2.0.0
```
If the merge isn't a fast-forward (shouldn't happen — `release/2.0.0` branched from `main` and
nothing else has moved `main` since), stop and investigate rather than force anything.

- [ ] **Step 5: Verify `release/2.0.0` still exists**

```bash
git branch
```
Confirm `release/2.0.0` is listed — it must NOT be deleted (reserved for the future publish PR,
same convention as `vali-valid-react`).

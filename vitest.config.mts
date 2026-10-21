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
            exclude: ['**/*.svelte', 'src/__tests__/**', 'src/index.ts', '**/*.config.*', 'src/internal/types.ts'],
        },
    },
});

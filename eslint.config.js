import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'dist-e2e/**',
      'dist-license/**',
      'release/**',
      'coverage/**',
      'compat/**',
      'examples/**',
      'node_modules/**',
      'tests/__snapshots__/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Use textContent / DOM construction.' },
        { property: 'outerHTML', message: 'Use DOM construction.' },
        { property: 'insertAdjacentHTML', message: 'Use DOM construction.' },
      ],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // The generator core is pure and deterministic: no host or UI code, no locale or clock.
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['../penpot/*', '../ui/*', '../penpot', '../ui'] },
      ],
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Use textContent / DOM construction.' },
        { property: 'outerHTML', message: 'Use DOM construction.' },
        { property: 'insertAdjacentHTML', message: 'Use DOM construction.' },
        { property: 'localeCompare', message: 'Locale-dependent; use cmp from contract.ts.' },
        { object: 'Math', property: 'random', message: 'Output must be deterministic.' },
        { object: 'Date', property: 'now', message: 'Output must be deterministic.' },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs', 'eslint.config.js', 'vitest.config.ts'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', URL: 'readonly', Buffer: 'readonly' },
    },
  },
  {
    // Opt-in real-Penpot acceptance script: runs in Node and evaluates code inside the browser page.
    files: ['scripts/penpot-e2e.mjs', 'scripts/example-app-check.mjs'],
    languageOptions: {
      globals: {
        fetch: 'readonly',
        setTimeout: 'readonly',
        document: 'readonly',
        navigator: 'readonly',
        window: 'readonly',
      },
    },
    rules: { 'preserve-caught-error': 'off' },
  },
  {
    // Test-only helper plugin executed inside the Penpot plugin sandbox.
    files: ['integration/penpot/helper-plugin/plugin.js'],
    languageOptions: { globals: { penpot: 'readonly' } },
  },
);
